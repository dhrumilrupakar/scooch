"""Scooch API: rooms, access control and a mailbox for WebRTC handshakes.

No endpoint here accepts or serves media. Films and songs go browser to browser.
"""
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, StringConstraints

import admin
import auth
from auth import SignedIn, is_admin
from db import NotConfigured, Tx, database_url, db, note
from rules import read_rules

log = logging.getLogger("scooch")
# The list of every address is handy while developing and nobody's business on the live site.
SHOW_DOCS = not os.getenv("VERCEL")
app = FastAPI(title="Scooch API", docs_url="/api/docs" if SHOW_DOCS else None, redoc_url=None,
              openapi_url="/api/openapi.json" if SHOW_DOCS else None)
app.include_router(auth.router)
app.include_router(admin.router)

CODE_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz"  # no 0/o, 1/i/l
CODE_LENGTH = 8
VIEWER_ACTIVE = 60          # seconds since last check-in to count as present
HOST_ACTIVE = 15
SIGNAL_TTL = 120
MAX_PENDING_SIGNALS = 300

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=32)]
RoomName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]


class CreateRoom(BaseModel):
    name: RoomName
    display_name: Name
    password: str | None = Field(default=None, max_length=128)
    max_viewers: int = Field(default=8, ge=1, le=8)
    kind: Literal["movie", "music"] = "movie"


class JoinRoom(BaseModel):
    display_name: Name
    password: str | None = Field(default=None, max_length=128)


class Signal(BaseModel):
    to: str | None = Field(default=None, max_length=64)  # viewers may only write to the host
    kind: Literal["ready", "offer", "answer", "ice"]
    data: str = Field(max_length=64_000)


class Poll(BaseModel):
    ack: list[Annotated[str, StringConstraints(max_length=64)]] = Field(default=[], max_length=500)


class Settings(BaseModel):
    locked: bool


class Report(BaseModel):
    """Something that happened, for the totals. Browsers send the kind of thing and nothing about what or who."""
    event: Literal["connected-fast", "connected-okay", "connected-slow", "connected-never", "dropped", "camera", "mic",
                   "film", "film-format", "subtitles", "song-file", "song-youtube", "song-failed"]


class Refused(HTTPException):
    """A join that was turned away, counted by reason once the transaction is over."""
    def __init__(self, status: int, text: str, why: str):
        super().__init__(status, text)
        self.why = why


class Kick(BaseModel):
    id: str = Field(max_length=64)


# ---------- helpers ----------

def sha(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
    return f"{salt.hex()}${digest.hex()}"


def check_password(password: str, stored: str) -> bool:
    salt, digest = stored.split("$")
    actual = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1)
    return hmac.compare_digest(actual.hex(), digest)


def client_ip(request: Request) -> str:
    if os.getenv("VERCEL"):  # set by Vercel's proxy, not by the visitor
        forwarded = request.headers.get("x-vercel-forwarded-for") or request.headers.get("x-real-ip")
        if forwarded:
            return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def limit(key: str, hits: int, seconds: int) -> None:
    """Counts in its own transaction so that rejected requests are still counted."""
    now = time.time()
    with db.tx() as tx:
        row = tx.one(
            """INSERT INTO wp_limits (key, window_start, hits) VALUES (?, ?, 1)
               ON CONFLICT (key) DO UPDATE SET
                 hits = CASE WHEN wp_limits.window_start < ? THEN 1 ELSE wp_limits.hits + 1 END,
                 window_start = CASE WHEN wp_limits.window_start < ? THEN ? ELSE wp_limits.window_start END
               RETURNING hits""",
            sha(key), now, now - seconds, now - seconds, now)
    if row["hits"] > hits:
        raise HTTPException(429, "Too many attempts. Wait a few minutes and try again.")


def live_room(tx: Tx, code: str, lock: bool = False) -> dict:
    code = code.lower()
    room = tx.lock_room(code) if lock else tx.one("SELECT * FROM wp_rooms WHERE code = ?", code)
    if not room or room["expires_at"] < time.time():
        raise HTTPException(404, "This room doesn't exist or has closed.")
    return room


def add_person(tx: Tx, code: str, name: str, role: str, user: dict | None) -> tuple[str, str]:
    person_id, token, now = uuid.uuid4().hex, secrets.token_urlsafe(32), time.time()
    tx.run("""INSERT INTO wp_people (id, room_code, name, role, token_hash, joined_at, last_seen, user_id)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)""", person_id, code, name, role, sha(token), now, now, user and user["id"])
    return person_id, token


def delete_room(tx: Tx, code: str) -> None:
    room = tx.one("""SELECT r.kind, r.created_at, r.peak, p.last_seen FROM wp_rooms r JOIN wp_people p ON p.id = r.host_id
                     WHERE r.code = ?""", code)
    if room:
        minutes = max(0, room["last_seen"] - room["created_at"]) / 60
        tx.count("minutes", room["kind"], minutes)
        tx.count("length", next(f"{room['kind']}:{name}" for most, name in ((10, "0"), (30, "10"), (90, "30"), (9e9, "90")) if minutes < most))
        tx.count("size", next(f"{room['kind']}:{name}" for most, name in ((1, "1"), (2, "2"), (4, "3"), (99, "5")) if room["peak"] <= most))
    for table in ("wp_signals", "wp_people"):
        tx.run(f"DELETE FROM {table} WHERE room_code = ?", code)
    tx.run("DELETE FROM wp_rooms WHERE code = ?", code)


def bearer(authorization: Annotated[str | None, Header()] = None) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Missing room token.")
    return authorization[7:]


Token = Annotated[str, Depends(bearer)]


def member(tx: Tx, code: str, token: str, host_only: bool = False) -> tuple[dict, dict]:
    room = live_room(tx, code)
    me = tx.one("SELECT * FROM wp_people WHERE room_code = ? AND token_hash = ?", room["code"], sha(token))
    if not me:
        raise HTTPException(401, "You're no longer in this room.")
    if host_only and me["role"] != "host":
        raise HTTPException(403, "Only the host can do that.")
    return room, me


# ---------- errors ----------

@app.exception_handler(NotConfigured)
def not_configured(_: Request, __: NotConfigured):
    return JSONResponse({"detail": "No database is connected. Set DATABASE_URL in the project settings."}, 503)


@app.exception_handler(Exception)
def unexpected(_: Request, exc: Exception):
    log.error("Unhandled error", exc_info=exc)
    note("error", getattr(_.scope.get("route"), "path", "elsewhere")[:80])
    return JSONResponse({"detail": "The server had a problem. Try again in a moment."}, 500)


@app.middleware("http")
async def no_store(request: Request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


# ---------- routes ----------

@app.get("/api/health")
def health():
    with db.tx() as tx:
        tx.one("SELECT 1 AS ok")
    turn = bool((os.getenv("CLOUDFLARE_TURN_KEY_ID") and os.getenv("CLOUDFLARE_TURN_API_TOKEN"))
                or os.getenv("TURN_URLS"))
    return {"ok": True, "database": "postgres" if database_url() else "sqlite", "turn": turn, "login": auth.enabled()}


@app.post("/api/rooms", status_code=201)
def create_room(body: CreateRoom, request: Request, user: SignedIn):
    limit(f"create:{client_ip(request)}", 20, 600)
    if user:
        limit(f"create-user:{user['id']}", 20, 3600)
    now = time.time()
    password = hash_password(body.password) if body.password else None
    with db.tx() as tx:
        rules = read_rules(tx)
        if not getattr(rules, body.kind):
            raise HTTPException(503, f"{'Scooch' if body.kind == 'movie' else 'OpenGarage'} is switched off for now. Try again later.")
        if user and not is_admin(user):
            if rules.hosts == "admins":
                raise HTTPException(403, "Only the people who run the site can open rooms right now. You can still join one.")
            mine = tx.one("""SELECT COUNT(*) AS n FROM wp_rooms r JOIN wp_people h ON h.id = r.host_id
                             WHERE h.user_id = ? AND h.last_seen > ?""", user["id"], now - VIEWER_ACTIVE)["n"]
            if mine >= rules.rooms_each:
                raise HTTPException(409, f"You already have {mine} {'room' if mine == 1 else 'rooms'} open. Close one first.")
        for old in tx.all("SELECT code FROM wp_rooms WHERE expires_at < ? LIMIT 50", now):
            delete_room(tx, old["code"])
        tx.run("DELETE FROM wp_limits WHERE window_start < ?", now - 3600)
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
        host_id, token = add_person(tx, code, body.display_name, "host", user)
        tx.run("""INSERT INTO wp_rooms (code, name, password_hash, max_viewers, locked, host_id, created_at, expires_at, kind)
                  VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)""",
               code, body.name, password, min(body.max_viewers, rules.seats), host_id, now, now + rules.hours * 3600, body.kind)
        tx.count("room", body.kind)
        count_crowd(tx, now)
    return {"code": code, "id": host_id, "token": token, "role": "host", "name": body.display_name, "kind": body.kind}


def count_crowd(tx: Tx, now: float) -> None:
    tx.peak("peak", tx.one("SELECT COUNT(*) AS n FROM wp_people WHERE last_seen > ?", now - VIEWER_ACTIVE)["n"])


@app.get("/api/rooms/{code}")
def room_info(code: str):
    with db.tx() as tx:
        room = live_room(tx, code)
        host = tx.one("SELECT name, last_seen FROM wp_people WHERE id = ?", room["host_id"])
    return {"code": room["code"], "name": room["name"], "kind": room["kind"], "host_name": host["name"],
            "has_password": bool(room["password_hash"]), "locked": bool(room["locked"]),
            "host_online": time.time() - host["last_seen"] < HOST_ACTIVE}


@app.post("/api/rooms/{code}/join", status_code=201)
def join_room(code: str, body: JoinRoom, request: Request, user: SignedIn):
    limit(f"join:{client_ip(request)}", 40, 600)
    try:
        return enter_room(code, body, user)
    except Refused as refusal:
        note("refused", refusal.why)
        raise


def enter_room(code: str, body: JoinRoom, user: dict | None) -> dict:
    with db.tx() as tx:
        room = live_room(tx, code)
    if room["password_hash"] and not check_password(body.password or "", room["password_hash"]):
        raise Refused(403, "That password isn't right.", "password")
    with db.tx() as tx:
        room = live_room(tx, code, lock=True)
        if room["locked"]:
            raise Refused(403, "The host has locked this room.", "locked")
        active = tx.one("""SELECT COUNT(*) AS n FROM wp_people
                           WHERE room_code = ? AND role = 'viewer' AND last_seen > ?""",
                        room["code"], time.time() - VIEWER_ACTIVE)["n"]
        if active >= room["max_viewers"]:
            raise Refused(409, "This room is full.", "full")
        person_id, token = add_person(tx, room["code"], body.display_name, "viewer", user)
        tx.count("join", room["kind"])
        if active == 0 and room["peak"] == 1:
            tx.count("shared", room["kind"])  # the first guest this room has had
        if active + 2 > room["peak"]:
            tx.run("UPDATE wp_rooms SET peak = ? WHERE code = ?", active + 2, room["code"])
        count_crowd(tx, time.time())
    return {"code": room["code"], "id": person_id, "token": token, "role": "viewer", "name": body.display_name,
            "kind": room["kind"]}


@app.get("/api/rooms/{code}/youtube/{video}")
def youtube_info(code: str, video: str, token: Token):
    """A video's title, and whether YouTube lets it play on other sites."""
    with db.tx() as tx:
        _, me = member(tx, code, token)
    if not re.fullmatch(r"[A-Za-z0-9_-]{11}", video):
        raise HTTPException(422, "That doesn't look like a YouTube link.")
    limit(f"youtube:{me['id']}", 400, 600)
    query = urllib.parse.urlencode({"format": "json", "url": f"https://www.youtube.com/watch?v={video}"})
    try:
        with urllib.request.urlopen(f"https://www.youtube.com/oembed?{query}", timeout=6) as response:
            found = json.load(response)
        return {"title": str(found["title"])[:200], "artist": str(found["author_name"])[:100], "tall": int(found.get("height") or 0) > int(found.get("width") or 0)}
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            raise HTTPException(409, "This video's owner doesn't allow it on other websites. Try another upload of the song.")
        if exc.code in (400, 404):
            raise HTTPException(404, "YouTube can't find that video. It may be private or deleted.")
        raise HTTPException(502, "YouTube didn't answer. Try again in a moment.")
    except Exception:
        raise HTTPException(502, "YouTube didn't answer. Try again in a moment.")


@app.get("/api/rooms/{code}/ice")
def ice_servers(code: str, token: Token):
    with db.tx() as tx:
        member(tx, code, token)
    return {"iceServers": get_ice_servers()}


def get_ice_servers() -> list[dict]:
    servers: list[dict] = [{"urls": ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"]}]
    if os.getenv("TURN_URLS"):
        servers.append({"urls": [u.strip() for u in os.environ["TURN_URLS"].split(",") if u.strip()],
                        "username": os.getenv("TURN_USERNAME", ""),
                        "credential": os.getenv("TURN_CREDENTIAL", "")})
    key, api_token = os.getenv("CLOUDFLARE_TURN_KEY_ID"), os.getenv("CLOUDFLARE_TURN_API_TOKEN")
    if key and api_token:
        request = urllib.request.Request(
            f"https://rtc.live.cloudflare.com/v1/turn/keys/{key}/credentials/generate-ice-servers",
            data=json.dumps({"ttl": 86400}).encode(), method="POST",
            headers={"Authorization": f"Bearer {api_token}", "Content-Type": "application/json",
                     "User-Agent": "scooch"})
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                issued = json.load(response)["iceServers"]
            for server in issued if isinstance(issued, list) else [issued]:
                urls = server["urls"] if isinstance(server["urls"], list) else [server["urls"]]
                # Browsers block port 53 and waste time on it.
                server["urls"] = [u for u in urls if not u.split("?")[0].endswith(":53")]
                if server["urls"]:
                    servers.append(server)
        except Exception as exc:  # a direct connection may still work, so carry on without the relay
            log.error("Could not get TURN credentials: %s", exc)
    return servers


@app.post("/api/rooms/{code}/signal", status_code=202)
def send_signal(code: str, body: Signal, token: Token):
    now = time.time()
    with db.tx() as tx:
        room, me = member(tx, code, token)
        to = body.to if me["role"] == "host" else room["host_id"]
        target = tx.one("SELECT id FROM wp_people WHERE id = ? AND room_code = ?", to or "", room["code"])
        if not target:
            raise HTTPException(404, "That person has left.")
        if body.kind == "ready":  # a fresh attempt replaces anything this viewer sent before
            tx.run("DELETE FROM wp_signals WHERE to_id = ? AND from_id = ?", to, me["id"])
        pending = tx.one("SELECT COUNT(*) AS n FROM wp_signals WHERE to_id = ? AND from_id = ?", to, me["id"])["n"]
        if pending >= MAX_PENDING_SIGNALS:
            raise HTTPException(429, "Too many connection messages waiting.")
        tx.run("INSERT INTO wp_signals VALUES (?, ?, ?, ?, ?, ?, ?)",
               uuid.uuid4().hex, room["code"], to, me["id"], body.kind, body.data, now)
    return {"ok": True}


@app.post("/api/rooms/{code}/poll")
def poll(code: str, body: Poll, token: Token):
    """Check in, confirm handled messages, and collect new ones.

    Messages stay until acknowledged, so a dropped response never loses a handshake.
    """
    now = time.time()
    with db.tx() as tx:
        room, me = member(tx, code, token)
        tx.run("UPDATE wp_people SET last_seen = ? WHERE id = ?", now, me["id"])
        rules = read_rules(tx)
        lasts = now + rules.hours * 3600
        if me["role"] == "host" and abs(room["expires_at"] - lasts) > 600:
            tx.run("UPDATE wp_rooms SET expires_at = ? WHERE code = ?", lasts, room["code"])
        for signal_id in body.ack:
            tx.run("DELETE FROM wp_signals WHERE id = ? AND to_id = ?", signal_id, me["id"])
        tx.run("DELETE FROM wp_signals WHERE to_id = ? AND created_at < ?", me["id"], now - SIGNAL_TTL)
        signals = tx.all("""SELECT id, from_id, kind, data FROM wp_signals
                            WHERE to_id = ? ORDER BY created_at, id""", me["id"])
        people = tx.all("""SELECT id, name, role, last_seen FROM wp_people
                           WHERE room_code = ? ORDER BY joined_at""", room["code"])
    host = next(p for p in people if p["role"] == "host")
    return {
        "room": {"name": room["name"], "locked": bool(room["locked"]), "max_viewers": room["max_viewers"]},
        "host_online": now - host["last_seen"] < HOST_ACTIVE,
        "people": [{k: p[k] for k in ("id", "name", "role")} for p in people
                   if p["role"] == "host" or now - p["last_seen"] < VIEWER_ACTIVE],
        "signals": signals,
        "can": {"cameras": rules.cameras, "youtube": rules.youtube},
        "message": json.loads(room["message"]) if room["message"] else None,  # from the people who run the site
        **({"ids": [p["id"] for p in people]} if me["role"] == "host" else {}),  # anyone missing has been removed
    }


@app.post("/api/rooms/{code}/report", status_code=202)
def report(code: str, body: Report, token: Token):
    with db.tx() as tx:
        room, me = member(tx, code, token)
    limit(f"report:{me['id']}", 60, 600)
    with db.tx() as tx:
        tx.count("report", f"{room['kind']}:{body.event}")
    return {"ok": True}


@app.post("/api/rooms/{code}/settings")
def update_settings(code: str, body: Settings, token: Token):
    with db.tx() as tx:
        room, _ = member(tx, code, token, host_only=True)
        tx.run("UPDATE wp_rooms SET locked = ? WHERE code = ?", int(body.locked), room["code"])
    return {"locked": body.locked}


@app.post("/api/rooms/{code}/kick")
def kick(code: str, body: Kick, token: Token):
    with db.tx() as tx:
        room, me = member(tx, code, token, host_only=True)
        if body.id == me["id"]:
            raise HTTPException(400, "You can't remove yourself.")
        remove_person(tx, room["code"], body.id)
    return {"ok": True}


@app.post("/api/rooms/{code}/leave")
def leave(code: str, token: Token):
    with db.tx() as tx:
        room, me = member(tx, code, token)
        if me["role"] == "host":
            raise HTTPException(400, "Close the room instead.")
        remove_person(tx, room["code"], me["id"])
    return {"ok": True}


def remove_person(tx: Tx, code: str, person_id: str) -> None:
    if tx.run("DELETE FROM wp_people WHERE id = ? AND room_code = ?", person_id, code):
        tx.run("DELETE FROM wp_signals WHERE to_id = ? OR from_id = ?", person_id, person_id)


@app.delete("/api/rooms/{code}")
def close_room(code: str, token: Token):
    with db.tx() as tx:
        room, _ = member(tx, code, token, host_only=True)
        delete_room(tx, room["code"])
    return {"ok": True}
