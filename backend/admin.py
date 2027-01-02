"""For the people who run the site, named in ADMIN_EMAILS. They see that rooms exist and can close
them; what happens inside travels between the guests and never reaches this server."""
import time
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, HTTPException
from pydantic import BaseModel, Field

from auth import enabled, find_user, is_admin, read_site, same_site, signed_in_lately
from db import db

ACTIVE = 60  # seconds since someone last checked in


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


class Site(BaseModel):
    movie: bool
    music: bool
    notice: str = Field(default="", max_length=200)


class Block(BaseModel):
    blocked: bool


@router.get("/overview")
def overview():
    now = time.time()
    with db.tx() as tx:
        rooms = tx.all("""SELECT r.code, r.name, r.kind, r.locked, r.created_at, h.name AS host, h.last_seen, h.user_id, u.email,
                            (SELECT COUNT(*) FROM wp_people p WHERE p.room_code = r.code AND p.last_seen > ?) AS people
                          FROM wp_rooms r JOIN wp_people h ON h.id = r.host_id LEFT JOIN wp_users u ON u.id = h.user_id
                          WHERE r.expires_at > ? ORDER BY r.created_at DESC LIMIT 200""", now - ACTIVE, now)
        users = tx.one("SELECT COUNT(*) AS n FROM wp_users")["n"]
        site = read_site(tx)
    return {"now": now, "users": users, "site": site, "rooms": [
        {**{k: r[k] for k in ("code", "name", "kind", "host", "email", "people", "created_at")},
         "locked": bool(r["locked"]), "live": r["people"] > 0} for r in rooms]}


@router.get("/stats")
def stats(days: int = 30):
    since = time.strftime("%Y-%m-%dT%H", time.gmtime(time.time() - max(1, min(days, 400)) * 86400))
    with db.tx() as tx:
        return {"rows": tx.all("SELECT hour, event, kind, n FROM wp_stats WHERE hour >= ? ORDER BY hour", since)}


@router.get("/users")
def users(search: str = ""):
    like = "%" + search.strip().lower()[:100].replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
    with db.tx() as tx:
        found = tx.all("""SELECT id, name, email, provider, created_at, last_login, blocked,
                            (SELECT COUNT(*) FROM wp_sessions s WHERE s.user_id = wp_users.id AND s.expires_at > ?) AS devices FROM wp_users
                          WHERE email LIKE ? ESCAPE '\\' OR LOWER(name) LIKE ? ESCAPE '\\'
                          ORDER BY last_login DESC LIMIT 100""", time.time(), like, like)
    return {"users": [{**u, "blocked": bool(u["blocked"])} for u in found]}


@router.post("/users/{user_id}/block")
def block(user_id: str, body: Block, me: Admin):
    from main import delete_room, remove_person
    if user_id == me["id"]:
        raise HTTPException(400, "You can't block yourself.")
    with db.tx() as tx:
        if not tx.run("UPDATE wp_users SET blocked = ? WHERE id = ?", int(body.blocked), user_id):
            raise HTTPException(404, "That account no longer exists.")
        if body.blocked:  # out of every room as well, and closing any they opened
            tx.run("DELETE FROM wp_sessions WHERE user_id = ?", user_id)
            for person in tx.all("SELECT id, room_code, role FROM wp_people WHERE user_id = ?", user_id):
                if person["role"] == "host":
                    delete_room(tx, person["room_code"])
                else:
                    remove_person(tx, person["room_code"], person["id"])
    return {"ok": True}


@router.post("/users/{user_id}/signout")
def sign_out(user_id: str, me: Admin):
    """Every device of theirs. An admin doing this to themselves keeps the device they're on."""
    with db.tx() as tx:
        tx.run("DELETE FROM wp_sessions WHERE user_id = ? AND token_hash <> ?", user_id, me["token_hash"])
    return {"ok": True}


@router.post("/rooms/{code}/close")
def close(code: str):
    from main import delete_room
    with db.tx() as tx:
        delete_room(tx, code.lower())
    return {"ok": True}


@router.post("/site")
def change_site(body: Site):
    with db.tx() as tx:
        for key, value in (("movie", "on" if body.movie else "off"), ("music", "on" if body.music else "off"),
                           ("notice", " ".join(body.notice.split()))):
            tx.run("""INSERT INTO wp_site (key, value) VALUES (?, ?)
                      ON CONFLICT (key) DO UPDATE SET value = excluded.value""", key, value)
        return read_site(tx)
