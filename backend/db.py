"""Tiny storage layer: Postgres in production, a local SQLite file for development.

SQL is written with `?` placeholders and kept to the subset both databases share.
"""
import os
import sqlite3
import threading
import time
from collections import deque
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

SCHEMA = [
    """CREATE TABLE IF NOT EXISTS wp_rooms (
        code TEXT PRIMARY KEY, name TEXT NOT NULL, password_hash TEXT,
        max_viewers INTEGER NOT NULL, locked INTEGER NOT NULL DEFAULT 0,
        host_id TEXT NOT NULL, created_at DOUBLE PRECISION NOT NULL,
        expires_at DOUBLE PRECISION NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS wp_people (
        id TEXT PRIMARY KEY, room_code TEXT NOT NULL, name TEXT NOT NULL,
        role TEXT NOT NULL, token_hash TEXT NOT NULL,
        joined_at DOUBLE PRECISION NOT NULL, last_seen DOUBLE PRECISION NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS wp_people_room ON wp_people (room_code)",
    """CREATE TABLE IF NOT EXISTS wp_signals (
        id TEXT PRIMARY KEY, room_code TEXT NOT NULL, to_id TEXT NOT NULL,
        from_id TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL,
        created_at DOUBLE PRECISION NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS wp_signals_to ON wp_signals (to_id)",
    """CREATE TABLE IF NOT EXISTS wp_limits (
        key TEXT PRIMARY KEY, window_start DOUBLE PRECISION NOT NULL, hits INTEGER NOT NULL)""",
]
TABLES = ["wp_rooms", "wp_people", "wp_signals", "wp_limits"]

# Changes made after the first release. Each only adds, so older versions of the site keep working.
UPDATES = [
    ["ALTER TABLE wp_rooms ADD COLUMN kind TEXT NOT NULL DEFAULT 'movie'"],
    ["""CREATE TABLE wp_users (
        id TEXT PRIMARY KEY, provider TEXT NOT NULL, subject TEXT NOT NULL, email TEXT NOT NULL,
        name TEXT NOT NULL, created_at DOUBLE PRECISION NOT NULL, last_login DOUBLE PRECISION NOT NULL,
        UNIQUE (provider, subject))""",
     """CREATE TABLE wp_sessions (
        token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at DOUBLE PRECISION NOT NULL)""",
     "CREATE INDEX wp_sessions_user ON wp_sessions (user_id)"],
    ["ALTER TABLE wp_users ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0",
     "ALTER TABLE wp_people ADD COLUMN user_id TEXT",
     # Totals by the hour. Nothing here says who did what.
     """CREATE TABLE wp_stats (
        hour TEXT NOT NULL, event TEXT NOT NULL, kind TEXT NOT NULL, n DOUBLE PRECISION NOT NULL,
        PRIMARY KEY (hour, event, kind))""",
     "CREATE TABLE wp_site (key TEXT PRIMARY KEY, value TEXT NOT NULL)"],
    ["ALTER TABLE wp_sessions ADD COLUMN created_at DOUBLE PRECISION",
     "ALTER TABLE wp_sessions ADD COLUMN last_seen DOUBLE PRECISION",
     "ALTER TABLE wp_sessions ADD COLUMN device TEXT"],
    ["ALTER TABLE wp_users ADD COLUMN last_seen DOUBLE PRECISION",
     "ALTER TABLE wp_users ADD COLUMN blocked_until DOUBLE PRECISION",
     "ALTER TABLE wp_users ADD COLUMN block_reason TEXT",
     "ALTER TABLE wp_rooms ADD COLUMN peak INTEGER NOT NULL DEFAULT 1",
     "ALTER TABLE wp_rooms ADD COLUMN message TEXT",
     # What admins did, so several of them can work together and nothing happens unseen.
     """CREATE TABLE wp_log (
        id TEXT PRIMARY KEY, at DOUBLE PRECISION NOT NULL, admin TEXT NOT NULL,
        action TEXT NOT NULL, target TEXT NOT NULL, detail TEXT NOT NULL)""",
     "CREATE INDEX wp_log_at ON wp_log (at)"],
]
NEW_TABLES = {1: ["wp_users", "wp_sessions"], 2: ["wp_stats", "wp_site"], 4: ["wp_log"]}


class NotConfigured(Exception):
    pass


def database_url() -> str:
    return (os.getenv("DATABASE_URL") or os.getenv("POSTGRES_URL") or "").strip()


def _clean_url(url: str) -> str:
    """Hosting integrations append parameters libpq rejects (for example `supa` or `pgbouncer`)."""
    allowed = {"sslmode", "sslrootcert", "connect_timeout", "options", "application_name", "channel_binding"}
    parts = urlsplit(url)
    query = [(k, v) for k, v in parse_qsl(parts.query) if k in allowed]
    return urlunsplit(parts._replace(query=urlencode(query)))


class Tx:
    def __init__(self, conn, postgres: bool):
        self.conn, self.postgres = conn, postgres

    def run(self, sql: str, *params) -> int:
        return self.conn.execute(self._sql(sql), params).rowcount

    def all(self, sql: str, *params) -> list[dict]:
        return [dict(r) for r in self.conn.execute(self._sql(sql), params).fetchall()]

    def one(self, sql: str, *params) -> dict | None:
        row = self.conn.execute(self._sql(sql), params).fetchone()
        return dict(row) if row else None

    def lock_room(self, code: str) -> dict | None:
        suffix = " FOR UPDATE" if self.postgres else ""
        return self.one("SELECT * FROM wp_rooms WHERE code = ?" + suffix, code)

    def count(self, event: str, kind: str = "", n: float = 1) -> None:
        self.run("""INSERT INTO wp_stats (hour, event, kind, n) VALUES (?, ?, ?, ?)
                    ON CONFLICT (hour, event, kind) DO UPDATE SET n = wp_stats.n + excluded.n""",
                 time.strftime("%Y-%m-%dT%H", time.gmtime()), event, kind, n)

    def peak(self, event: str, n: float) -> None:
        """Keeps the highest of the hour instead of a total."""
        self.run("""INSERT INTO wp_stats (hour, event, kind, n) VALUES (?, ?, '', ?)
                    ON CONFLICT (hour, event, kind) DO UPDATE SET n = CASE WHEN excluded.n > wp_stats.n THEN excluded.n ELSE wp_stats.n END""",
                 time.strftime("%Y-%m-%dT%H", time.gmtime()), event, n)

    def _sql(self, sql: str) -> str:
        return sql.replace("?", "%s") if self.postgres else sql


class Database:
    def __init__(self):
        self._ready = False
        self._setup = threading.Lock()
        self._idle: deque = deque()  # (connection, time returned)

    def _connect(self):
        url = database_url()
        if url:
            import psycopg
            from psycopg.rows import dict_row

            # prepare_threshold=None keeps this compatible with transaction poolers.
            return psycopg.connect(_clean_url(url), row_factory=dict_row,
                                   prepare_threshold=None, connect_timeout=8)
        if os.getenv("VERCEL"):
            raise NotConfigured()
        path = Path(os.getenv("SQLITE_PATH") or Path(__file__).parent / ".data" / "scooch.db")
        path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(path, timeout=10, isolation_level=None, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL")
        return conn

    def _take(self):
        while self._idle:
            try:
                conn, since = self._idle.pop()
            except IndexError:
                break
            if time.monotonic() - since < 30:
                try:
                    # Serverless instances can be paused, which silently kills sockets.
                    conn.execute("SELECT 1")
                    if database_url():
                        conn.rollback()
                    return conn
                except Exception:
                    pass
            _close(conn)
        return self._connect()

    def _prepare(self, conn, postgres: bool):
        with self._setup:
            if self._ready:
                return
            if postgres:
                # Only one instance creates the tables; RLS hides them from Supabase's public API.
                conn.execute("SELECT pg_advisory_xact_lock(724031)")
                found = conn.execute("SELECT to_regclass('wp_limits') AS t").fetchone()["t"]
                if not found:
                    for statement in SCHEMA:
                        conn.execute(statement)
                    for table in TABLES:
                        conn.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
            else:
                for statement in SCHEMA:
                    conn.execute(statement)
                conn.execute("BEGIN IMMEDIATE")
            self._update(conn, postgres)
            conn.commit() if postgres else conn.execute("COMMIT")
            self._ready = True

    def _update(self, conn, postgres: bool):
        """Applies whatever this database has not had yet, in the same transaction as the note of it."""
        fresh = postgres and not conn.execute("SELECT to_regclass('wp_version') AS t").fetchone()["t"]
        if fresh or not postgres:
            conn.execute("CREATE TABLE IF NOT EXISTS wp_version (n INTEGER PRIMARY KEY)")
        if fresh:
            conn.execute("ALTER TABLE wp_version ENABLE ROW LEVEL SECURITY")
        done = conn.execute("SELECT COUNT(*) AS n FROM wp_version").fetchone()["n"]
        for number in range(done, len(UPDATES)):
            for statement in UPDATES[number]:
                conn.execute(statement)
            if postgres:
                for table in NEW_TABLES.get(number, []):
                    conn.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
            conn.execute(f"INSERT INTO wp_version VALUES ({number})")

    @contextmanager
    def tx(self):
        postgres = bool(database_url())
        conn = self._take()
        try:
            if not self._ready:
                self._prepare(conn, postgres)
            if not postgres:
                conn.execute("BEGIN IMMEDIATE")
            yield Tx(conn, postgres)
            conn.commit() if postgres else conn.execute("COMMIT")
        except BaseException:
            try:
                conn.rollback()
            except Exception:
                _close(conn)
                raise
            self._give(conn)
            raise
        self._give(conn)

    def _give(self, conn):
        if len(self._idle) < 5:
            self._idle.append((conn, time.monotonic()))
        else:
            _close(conn)


def _close(conn):
    try:
        conn.close()
    except Exception:
        pass


db = Database()


def note(event: str, kind: str = "") -> None:
    """Counts something on its own, for when the request itself is about to fail. Never the reason one does."""
    try:
        with db.tx() as tx:
            tx.count(event, kind)
    except Exception:
        pass
