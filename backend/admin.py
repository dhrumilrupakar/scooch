"""For the people who run the site, named in ADMIN_EMAILS. They see that rooms exist, who is in them, and can
step in; what happens inside travels between the guests and never reaches this server.

Everything that changes something is written to the log."""
import json
import os
import time
import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Cookie, Depends, HTTPException
from pydantic import BaseModel, Field, StringConstraints

from auth import (admins, began, enabled, find_user, forget, is_admin, nickname, same_site, sessions_of, signed_in_lately, still_blocked)
from db import Tx, database_url, db
from rules import Rules, read_rules, save, save_rules

ACTIVE = 60  # seconds since someone last checked in
PAGE = 50
LOG_KEPT = 2000


def admin_only(scooch_session: Annotated[str | None, Cookie()] = None) -> dict:
    user = None
    if enabled():
        with db.tx() as tx:
            user = find_user(tx, scooch_session)
    if not is_admin(user) or not signed_in_lately(user):
        raise HTTPException(404, "Not Found")  # the same answer as for an address that doesn't exist
    return user


Admin = Annotated[dict, Depends(admin_only)]
router = APIRouter(prefix="/api/admin", dependencies=[Depends(admin_only), Depends(same_site)])

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class Block(BaseModel):
    blocked: bool
    hours: int | None = Field(default=None, ge=1, le=24 * 365)  # None: until someone unblocks them
    reason: str = Field(default="", max_length=200)


class Lock(BaseModel):
    locked: bool


class Remove(BaseModel):
    id: str = Field(max_length=64)


class Message(BaseModel):
    text: Text


class CloseMany(BaseModel):
    which: Literal["empty", "all"]


class View(BaseModel):
    view: dict


def record(tx: Tx, me: dict, action: str, target: str = "", detail: str = "") -> None:
    tx.run("INSERT INTO wp_log (id, at, admin, action, target, detail) VALUES (?, ?, ?, ?, ?, ?)",
           uuid.uuid4().hex, time.time(), me["email"], action, target, detail[:500])
    tx.run("DELETE FROM wp_log WHERE at < (SELECT MIN(at) FROM (SELECT at FROM wp_log ORDER BY at DESC LIMIT ?) AS kept)", LOG_KEPT)


# ---------- what is going on ----------

@router.get("/overview")
def overview():
    now = time.time()
    with db.tx() as tx:
        rooms = tx.all("""SELECT r.code, r.name, r.kind, r.locked, r.created_at, r.max_viewers, r.peak, r.password_hash, h.name AS host, h.last_seen, h.user_id, u.email,
                            (SELECT COUNT(*) FROM wp_people p WHERE p.room_code = r.code AND p.last_seen > ?) AS people
                          FROM wp_rooms r JOIN wp_people h ON h.id = r.host_id LEFT JOIN wp_users u ON u.id = h.user_id
                          WHERE r.expires_at > ? ORDER BY r.created_at DESC LIMIT 200""", now - ACTIVE, now)
        users = tx.one("SELECT COUNT(*) AS n FROM wp_users")["n"]
        rules = read_rules(tx)
    return {"now": now, "users": users, "rules": rules.model_dump(), "rooms": [
        {**{k: r[k] for k in ("code", "name", "kind", "host", "email", "people", "created_at", "max_viewers", "peak")},
         "locked": bool(r["locked"]), "private": bool(r["password_hash"]), "live": r["people"] > 0,
         "host_here": now - r["last_seen"] < ACTIVE} for r in rooms]}


@router.get("/stats")
def stats(days: int = 30):
    since = time.strftime("%Y-%m-%dT%H", time.gmtime(time.time() - max(1, min(days, 800)) * 86400))
    with db.tx() as tx:
        return {"rows": tx.all("SELECT hour, event, kind, n FROM wp_stats WHERE hour >= ? ORDER BY hour", since),
                "since": {r["event"]: r["first"] for r in tx.all("SELECT event, MIN(hour) AS first FROM wp_stats GROUP BY event")}}


@router.get("/health")
def health():
    tables = ("rooms", "people", "signals", "users", "sessions", "stats", "log")
    with db.tx() as tx:
        begun = time.perf_counter()
        tx.one("SELECT 1 AS ok")
        speed = (time.perf_counter() - begun) * 1000
        size = tx.one("SELECT pg_database_size(current_database()) AS n")["n"] if database_url() else None
        rows = {t: tx.one(f"SELECT COUNT(*) AS n FROM wp_{t}")["n"] for t in tables}
    relay = bool((os.getenv("CLOUDFLARE_TURN_KEY_ID") and os.getenv("CLOUDFLARE_TURN_API_TOKEN")) or os.getenv("TURN_URLS"))
    return {"database_ms": round(speed, 1), "database_bytes": size, "rows": rows, "login": enabled(), "relay": relay,
            "youtube": bool(os.getenv("YOUTUBE_CLIENT_ID")), "admins": sorted(admins()),
            "version": os.getenv("VERCEL_GIT_COMMIT_SHA", "")[:7] or None, "change": os.getenv("VERCEL_GIT_COMMIT_MESSAGE", "")[:200] or None,
            "region": os.getenv("VERCEL_REGION") or None}


@router.get("/log")
def read_log(before: float = 1e12):
    with db.tx() as tx:
        return {"now": time.time(), "log": tx.all("SELECT id, at, admin, action, target, detail FROM wp_log WHERE at < ? ORDER BY at DESC LIMIT ?", before, PAGE)}


# ---------- people ----------

FILTERS = {"all": "", "here": "AND u.last_seen > :day", "new": "AND u.created_at > :week",
           "blocked": "AND u.blocked = 1 AND (u.blocked_until IS NULL OR u.blocked_until > :now)"}
ORDERS = {"login": "u.last_login DESC", "new": "u.created_at DESC", "seen": "COALESCE(u.last_seen, 0) DESC", "name": "LOWER(u.name)"}


@router.get("/users")
def users(search: str = "", show: str = "all", order: str = "login", skip: int = 0):
    now = time.time()
    like = "%" + search.strip().lower()[:100].replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
    where, more = FILTERS.get(show, ""), []
    for name, value in ((":day", now - 86400), (":week", now - 7 * 86400), (":now", now)):
        if name in where:
            where = where.replace(name, "?"); more.append(value)
    matching = f"FROM wp_users u WHERE (u.email LIKE ? ESCAPE '\\' OR LOWER(u.name) LIKE ? ESCAPE '\\') {where}"
    with db.tx() as tx:
        total = tx.one(f"SELECT COUNT(*) AS n {matching}", like, like, *more)["n"]
        found = tx.all(f"""SELECT u.id, u.name, u.email, u.provider, u.created_at, u.last_login, u.last_seen, u.blocked, u.blocked_until, u.block_reason,
                            (SELECT COUNT(*) FROM wp_sessions s WHERE s.user_id = u.id AND s.expires_at > ?) AS devices
                          {matching} ORDER BY {ORDERS.get(order, ORDERS['login'])}, u.id LIMIT ? OFFSET ?""",
                       now, like, like, *more, PAGE, max(0, skip))
    chosen = admins()
    return {"now": now, "total": total, "users": [{**u, "blocked": still_blocked(u), "admin": u["email"] in chosen} for u in found]}


def account(tx: Tx, user_id: str) -> dict:
    user = tx.one("SELECT * FROM wp_users WHERE id = ?", user_id)
    if not user:
        raise HTTPException(404, "That account no longer exists.")
    return user


@router.get("/users/{user_id}")
def one_user(user_id: str):
    now = time.time()
    with db.tx() as tx:
        user = account(tx, user_id)
        devices = sessions_of(tx, user_id)
        rooms = tx.all("""SELECT r.code, r.name, r.kind, p.role FROM wp_people p JOIN wp_rooms r ON r.code = p.room_code
                          WHERE p.user_id = ? AND p.last_seen > ?""", user_id, now - ACTIVE)
        history = tx.all("SELECT at, admin, action, detail FROM wp_log WHERE target = ? ORDER BY at DESC LIMIT 10", user["email"])
    return {"now": now, **{k: user[k] for k in ("id", "name", "email", "provider", "created_at", "last_login", "last_seen", "blocked_until", "block_reason")},
            "blocked": still_blocked(user), "admin": user["email"] in admins(), "rooms": rooms, "history": history,
            "devices": [{"id": nickname(s["token_hash"]), "device": s["device"] or "Unknown device", "signed_in": began(s), "last_used": s["last_seen"] or began(s)} for s in devices]}


@router.post("/users/{user_id}/block")
def block(user_id: str, body: Block, me: Admin):
    if user_id == me["id"]:
        raise HTTPException(400, "You can't block yourself.")
    with db.tx() as tx:
        user = account(tx, user_id)
        reason = " ".join(body.reason.split())
        until = time.time() + body.hours * 3600 if body.blocked and body.hours else None
        tx.run("UPDATE wp_users SET blocked = ?, blocked_until = ?, block_reason = ? WHERE id = ?",
               int(body.blocked), until, reason if body.blocked else None, user_id)
        if body.blocked:  # out of every room as well, and closing any they opened
            tx.run("DELETE FROM wp_sessions WHERE user_id = ?", user_id)
            leave_rooms(tx, user_id)
        length = f"for {body.hours} hours" if body.hours else "until unblocked"
        record(tx, me, "blocked" if body.blocked else "unblocked", user["email"], f"{length}{': ' if reason else ''}{reason}" if body.blocked else "")
    return {"ok": True}


def leave_rooms(tx: Tx, user_id: str) -> None:
    from main import delete_room, remove_person
    for person in tx.all("SELECT id, room_code, role FROM wp_people WHERE user_id = ?", user_id):
        if person["role"] == "host":
            delete_room(tx, person["room_code"])
        else:
            remove_person(tx, person["room_code"], person["id"])


@router.post("/users/{user_id}/signout")
def sign_out(user_id: str, me: Admin):
    """Every device of theirs. An admin doing this to themselves keeps the device they're on."""
    with db.tx() as tx:
        user = account(tx, user_id)
        tx.run("DELETE FROM wp_sessions WHERE user_id = ? AND token_hash <> ?", user_id, me["token_hash"])
        record(tx, me, "signed out", user["email"])
    return {"ok": True}


@router.post("/users/{user_id}/delete")
def delete_user(user_id: str, me: Admin):
    if user_id == me["id"]:
        raise HTTPException(400, "Delete your own account from your account page.")
    with db.tx() as tx:
        user = account(tx, user_id)
        leave_rooms(tx, user_id)
        forget(tx, user_id, user["email"])
        record(tx, me, "deleted", "an account")
    return {"ok": True}


# ---------- rooms ----------

def room_of(tx: Tx, code: str) -> dict:
    room = tx.one("SELECT * FROM wp_rooms WHERE code = ?", code.lower())
    if not room:
        raise HTTPException(404, "That room has already closed.")
    return room


@router.get("/rooms/{code}")
def one_room(code: str):
    now = time.time()
    with db.tx() as tx:
        room = room_of(tx, code)
        people = tx.all("""SELECT p.id, p.name, p.role, p.joined_at, p.last_seen, u.email, u.id AS user_id FROM wp_people p LEFT JOIN wp_users u ON u.id = p.user_id
                           WHERE p.room_code = ? ORDER BY p.joined_at""", room["code"])
    return {"now": now, **{k: room[k] for k in ("code", "name", "kind", "max_viewers", "peak", "created_at", "expires_at")}, "locked": bool(room["locked"]),
            "private": bool(room["password_hash"]), "people": [{**p, "here": now - p["last_seen"] < ACTIVE} for p in people]}


@router.post("/rooms/{code}/lock")
def lock_room(code: str, body: Lock, me: Admin):
    with db.tx() as tx:
        room = room_of(tx, code)
        tx.run("UPDATE wp_rooms SET locked = ? WHERE code = ?", int(body.locked), room["code"])
        record(tx, me, "locked" if body.locked else "unlocked", f"room “{room['name']}”")
    return {"ok": True}


@router.post("/rooms/{code}/remove")
def remove(code: str, body: Remove, me: Admin):
    from main import remove_person
    with db.tx() as tx:
        room = room_of(tx, code)
        if body.id == room["host_id"]:
            raise HTTPException(400, "The host can't be removed. Close the room instead.")
        person = tx.one("""SELECT p.name, u.email FROM wp_people p LEFT JOIN wp_users u ON u.id = p.user_id
                           WHERE p.id = ? AND p.room_code = ?""", body.id, room["code"])
        if person:
            remove_person(tx, room["code"], body.id)
            record(tx, me, "removed from a room", person["email"] or person["name"], f"room “{room['name']}”")
    return {"ok": True}


def tell(tx: Tx, code: str, text: str) -> None:
    tx.run("UPDATE wp_rooms SET message = ? WHERE code = ?", json.dumps({"id": uuid.uuid4().hex, "text": text, "at": time.time()}), code)


@router.post("/rooms/{code}/message")
def message_room(code: str, body: Message, me: Admin):
    with db.tx() as tx:
        room = room_of(tx, code)
        tell(tx, room["code"], body.text)
        record(tx, me, "wrote to", f"room “{room['name']}”", body.text)
    return {"ok": True}


@router.post("/message")
def message_everyone(body: Message, me: Admin):
    with db.tx() as tx:
        rooms = tx.all("SELECT code FROM wp_rooms WHERE expires_at > ?", time.time())
        for room in rooms:
            tell(tx, room["code"], body.text)
        record(tx, me, "wrote to", "every open room", body.text)
    return {"rooms": len(rooms)}


@router.post("/rooms/{code}/close")
def close(code: str, me: Admin):
    from main import delete_room
    with db.tx() as tx:
        room = tx.one("SELECT code, name FROM wp_rooms WHERE code = ?", code.lower())
        if room:
            delete_room(tx, room["code"])
            record(tx, me, "closed", f"room “{room['name']}”")
    return {"ok": True}


@router.post("/close")
def close_many(body: CloseMany, me: Admin):
    from main import delete_room
    with db.tx() as tx:
        empty = "WHERE NOT EXISTS (SELECT 1 FROM wp_people p WHERE p.room_code = r.code AND p.last_seen > ?)" if body.which == "empty" else ""
        rooms = tx.all(f"SELECT r.code FROM wp_rooms r {empty}", *([time.time() - ACTIVE] if empty else []))
        for room in rooms:
            delete_room(tx, room["code"])
        record(tx, me, "closed", "every empty room" if empty else "every room", f"{len(rooms)} closed")
    return {"rooms": len(rooms)}


# ---------- settings ----------

@router.post("/site")
def change_site(body: Rules, me: Admin):
    with db.tx() as tx:
        before, after = read_rules(tx).model_dump(), body.model_dump()
        save_rules(tx, body)
        changed = [k for k in after if before[k] != after[k]]
        short = lambda v: f"{len(v)} entries" if isinstance(v, list) else {True: "on", False: "off", None: "none"}.get(v, v) if isinstance(v, (bool, type(None))) else str(v) or "empty"
        if changed:
            record(tx, me, "changed", "the site’s settings", ", ".join(f"{k.replace('_', ' ')}: {short(after[k])}" for k in changed))
        return read_rules(tx).model_dump()


@router.get("/view")
def read_view(me: Admin):
    """How this admin likes their dashboard."""
    with db.tx() as tx:
        saved = tx.one("SELECT value FROM wp_site WHERE key = ?", f"view:{me['id']}")
    return {"view": json.loads(saved["value"]) if saved else None}


@router.post("/view")
def save_view(body: View, me: Admin):
    text = json.dumps(body.view)
    if len(text) > 8000:
        raise HTTPException(422, "That's too much to remember.")
    with db.tx() as tx:
        save(tx, f"view:{me['id']}", text)
    return {"ok": True}
