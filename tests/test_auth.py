"""Login rules, with Google and Yahoo played by this file:  pytest tests/test_auth.py"""
import base64
import json
import os
import sqlite3
import sys
import tempfile
import time
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

os.environ.setdefault("SQLITE_PATH", tempfile.mktemp(suffix=".db"))
sys.path.insert(0, str(Path(__file__).parents[1] / "backend"))

import pytest
from fastapi.testclient import TestClient

import auth
import main

SITE = {"movie": True, "music": True, "notice": "", "tone": "news", "seats": 8, "hosts": "everyone", "cameras": True, "youtube": True}
CLAIMS = {"sub": "1", "email": "Maya@gmail.com", "email_verified": True, "given_name": "Maya"}


@pytest.fixture
def web(monkeypatch):
    for p in ("GOOGLE", "YAHOO"):
        monkeypatch.setenv(f"{p}_CLIENT_ID", f"id-{p.lower()}"); monkeypatch.setenv(f"{p}_CLIENT_SECRET", "s")
    with main.db.tx() as tx:
        for t in ("wp_limits", "wp_users", "wp_sessions", "wp_stats", "wp_site", "wp_log"):
            tx.run(f"DELETE FROM {t}")
    yield TestClient(main.app, follow_redirects=False, base_url="http://localhost:3000")
    with main.db.tx() as tx:
        tx.run("DELETE FROM wp_site")


def sign_in(web, monkeypatch, provider="google", next="/music", tamper=None, **claims):
    begin = web.get(f"/api/auth/{provider}/start", params={"next": next})
    asked = {k: v[0] for k, v in parse_qs(urlsplit(begin.headers["location"]).query).items()}
    issuer = {"google": "https://accounts.google.com", "yahoo": "https://api.login.yahoo.com"}[provider]
    body = {**CLAIMS, "iss": issuer, "aud": f"id-{provider}", "exp": time.time() + 60, "nonce": asked["nonce"], **claims}
    monkeypatch.setattr(auth, "exchange", lambda *a: "x." + base64.urlsafe_b64encode(json.dumps(body).encode()).decode().rstrip("=") + ".x")
    return web.get(f"/api/auth/{provider}/callback", params={"code": "c", "state": tamper or asked["state"]})


def test_site_is_open_until_keys_are_set():
    web = TestClient(main.app)
    assert web.get("/api/auth/me").json() == {"required": False, "providers": [], "user": None, "youtube": None, "site": SITE}
    assert web.get("/api/auth/google/start").status_code == 404


def test_rooms_need_an_account(web, monkeypatch):
    room = {"name": "x", "display_name": "x"}
    assert web.post("/api/rooms", json=room).status_code == 401
    answer = sign_in(web, monkeypatch)
    assert answer.headers["location"] == "http://localhost:3000/music"
    cookie = next(c for c in answer.headers.get_list("set-cookie") if c.startswith("scooch_session"))
    assert "HttpOnly" in cookie and "SameSite=lax" in cookie
    assert web.get("/api/auth/me").json()["user"] == {"name": "Maya", "email": "maya@gmail.com", "provider": "google", "admin": False}
    made = web.post("/api/rooms", json=room)
    assert made.status_code == 201
    stranger = TestClient(main.app)
    assert stranger.post(f"/api/rooms/{made.json()['code']}/join", json={"display_name": "y"}).status_code == 401
    web.post("/api/auth/logout")
    assert web.post("/api/rooms", json=room).status_code == 401


@pytest.mark.parametrize("provider,email,extra,ok", [
    ("google", "a@gmail.com", {}, True),
    ("google", "a@school.ca", {"hd": "school.ca"}, True),
    ("google", "a@mailinator.com", {}, False),          # a Google account built on a throwaway address
    ("google", "a@gmail.com", {"email_verified": False}, False),
    ("google", "a@notgmail.com", {}, False),
    ("yahoo", "a@yahoo.com", {}, True), ("yahoo", "a@yahoo.co.in", {}, True), ("yahoo", "a@ymail.com", {}, True),
    ("yahoo", "a@yahoo.com.evil.net", {}, False), ("yahoo", "a@tempmail.io", {}, False),
])
def test_only_real_addresses(web, monkeypatch, provider, email, extra, ok):
    answer = sign_in(web, monkeypatch, provider, email=email, **extra)
    assert answer.headers["location"].endswith("/music" if ok else "/music?signin=email")
    assert bool(web.get("/api/auth/me").json()["user"]) == ok


@pytest.mark.parametrize("bad", [{"aud": "someone-else"}, {"iss": "https://evil"}, {"exp": 1}, {"nonce": "old"}])
def test_forged_tokens_are_refused(web, monkeypatch, bad):
    assert sign_in(web, monkeypatch, **bad).headers["location"].endswith("signin=failed")
    assert web.get("/api/auth/me").json()["user"] is None


def test_state_and_redirects_cannot_be_abused(web, monkeypatch):
    assert sign_in(web, monkeypatch, tamper="guess").headers["location"].endswith("signin=expired")
    for path in ("//evil.com", "https://evil.com", "/\\evil.com", "/a//b", "/x?y=1", "/@evil.com", ""):
        assert auth.safe_path(path) == "/", path
    assert auth.safe_path("/r/abcd2345") == "/r/abcd2345"
    assert web.post("/api/auth/logout", headers={"Sec-Fetch-Site": "cross-site"}).status_code == 403


def test_deleting_an_account_removes_everything(web, monkeypatch):
    sign_in(web, monkeypatch)
    assert web.delete("/api/auth/me").status_code == 200
    with main.db.tx() as tx:
        assert tx.one("SELECT COUNT(*) AS n FROM wp_users")["n"] == tx.one("SELECT COUNT(*) AS n FROM wp_sessions")["n"] == 0


def test_databases_from_before_are_updated_once(tmp_path, monkeypatch):
    import db
    path = tmp_path / "old.db"
    old = sqlite3.connect(path)
    for statement in db.SCHEMA:
        old.execute(statement)
    old.execute("INSERT INTO wp_rooms VALUES ('abcd2345','Old',NULL,8,0,'h',1,9e12)"); old.commit(); old.close()
    monkeypatch.setenv("SQLITE_PATH", str(path)); monkeypatch.delenv("DATABASE_URL", raising=False)
    for _ in range(2):  # a second start must not repeat the changes
        with db.Database().tx() as tx:
            assert tx.one("SELECT kind FROM wp_rooms")["kind"] == "movie"
            assert tx.one("SELECT COUNT(*) AS n FROM wp_version")["n"] == len(db.UPDATES)


def another(monkeypatch, **claims):
    web = TestClient(main.app, follow_redirects=False, base_url="http://localhost:3000")
    sign_in(web, monkeypatch, **claims)
    return web


def test_admin_pages_are_only_for_admins(web, monkeypatch):
    monkeypatch.setenv("ADMIN_EMAILS", "maya@gmail.com, other@gmail.com")
    paths = [("GET", "overview"), ("GET", "stats"), ("GET", "users"), ("POST", "site"), ("POST", "rooms/x/close"), ("POST", "users/x/block"), ("POST", "users/x/signout"), ("GET", "health"), ("GET", "log"), ("GET", "users/x"), ("GET", "rooms/x"), ("POST", "users/x/delete"), ("POST", "rooms/x/lock"), ("POST", "rooms/x/remove"), ("POST", "rooms/x/message"), ("POST", "message"), ("POST", "close"), ("GET", "view"), ("POST", "view")]
    ben = another(monkeypatch, sub="2", email="ben@gmail.com")
    for method, path in paths:
        assert ben.request(method, f"/api/admin/{path}", json={"movie": False, "music": False, "blocked": True}).status_code == 404, path
        assert TestClient(main.app).request(method, f"/api/admin/{path}").status_code == 404, path
    assert not ben.get("/api/auth/me").json()["user"]["admin"]
    monkeypatch.setattr(auth, "enabled", lambda: [])  # with login off nobody is anybody
    assert TestClient(main.app).get("/api/admin/overview").status_code == 404


def test_what_an_admin_can_do(web, monkeypatch):
    monkeypatch.setenv("ADMIN_EMAILS", "maya@gmail.com")
    sign_in(web, monkeypatch)
    ben = another(monkeypatch, sub="2", email="ben@gmail.com", given_name="Ben")
    room = lambda who, kind: who.post("/api/rooms", json={"name": "Secret", "display_name": "x", "kind": kind, "password": "pw"})
    one, two = room(ben, "music").json(), room(web, "movie").json()
    assert ben.post(f"/api/rooms/{two['code']}/join", json={"display_name": "b", "password": "pw"}).status_code == 201
    seen = web.get("/api/admin/overview").json()
    assert seen["users"] == 2 and "password" not in str(seen) and "token" not in str(seen)
    assert {(r["kind"], r["email"], r["people"]) for r in seen["rooms"] if r["code"] in (one["code"], two["code"])} == {("music", "ben@gmail.com", 1), ("movie", "maya@gmail.com", 2)}

    web.post("/api/admin/site", json={"movie": True, "music": False, "notice": " Back  at 9 "})
    assert room(ben, "music").status_code == 503 and room(ben, "movie").status_code == 201
    assert ben.get("/api/auth/me").json()["site"] == {**SITE, "music": False, "notice": "Back at 9"}

    found = web.get("/api/admin/users", params={"search": "BEN@"}).json()["users"]
    assert [u["name"] for u in found] == ["Ben"] and web.get("/api/admin/users", params={"search": "%"}).json()["users"] == []
    web.post(f"/api/admin/users/{found[0]['id']}/block", json={"blocked": True})
    assert web.get(f"/api/rooms/{one['code']}").status_code == 404  # the room they opened is closed
    assert len(web.post(f"/api/rooms/{two['code']}/poll", json={}, headers={"Authorization": f"Bearer {two['token']}"}).json()["people"]) == 1
    assert room(ben, "movie").status_code == 401
    assert sign_in(ben, monkeypatch, sub="2", email="ben@gmail.com").headers["location"].endswith("signin=blocked")
    web.post(f"/api/admin/users/{found[0]['id']}/block", json={"blocked": False})
    assert sign_in(ben, monkeypatch, sub="2", email="ben@gmail.com").headers["location"].endswith("/music")
    me = web.get("/api/admin/users", params={"search": "maya@"}).json()["users"][0]
    assert web.post(f"/api/admin/users/{me['id']}/block", json={"blocked": True}).status_code == 400
    assert web.post("/api/admin/site", json={"movie": False, "music": False}, headers={"Sec-Fetch-Site": "cross-site"}).status_code == 403

    web.post(f"/api/admin/rooms/{two['code']}/close")
    totals = {}
    for r in web.get("/api/admin/stats").json()["rows"]:
        totals[r["event"], r["kind"]] = totals.get((r["event"], r["kind"]), 0) + r["n"]
    assert totals["signup", ""] == 2 and totals["room", "movie"] == 2 and totals["room", "music"] == 1 and totals["join", "movie"] == 1


def test_admins_prove_who_they_are_again_after_a_while(web, monkeypatch):
    monkeypatch.setenv("ADMIN_EMAILS", "maya@gmail.com")
    sign_in(web, monkeypatch)
    assert web.get("/api/auth/me").json()["user"]["lately"] and web.get("/api/admin/overview").status_code == 200
    with main.db.tx() as tx:
        tx.run("UPDATE wp_sessions SET created_at = created_at - ?", (auth.ADMIN_HOURS + 1) * 3600)
    me = web.get("/api/auth/me").json()["user"]
    assert me["admin"] and not me["lately"] and web.get("/api/admin/overview").status_code == 404
    assert web.post("/api/rooms", json={"name": "R", "display_name": "Maya"}).status_code == 201  # only the admin side asks again


def test_strangers_cannot_tell_admin_addresses_from_made_up_ones():
    stranger = TestClient(main.app)
    real, made_up = stranger.get("/api/admin/overview"), stranger.get("/api/nonsense")
    assert (real.status_code, real.json()) == (made_up.status_code, made_up.json())


MAC, PHONE = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/143.0 Safari/537.36", "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Version/19.0 Mobile Safari/604.1"


def on(agent, monkeypatch, **claims):
    web = TestClient(main.app, follow_redirects=False, base_url="http://localhost:3000", headers={"User-Agent": agent})
    sign_in(web, monkeypatch, **claims)
    return web


def test_seeing_and_ending_your_own_sessions(web, monkeypatch):
    mac, phone, ben = on(MAC, monkeypatch), on(PHONE, monkeypatch), on(MAC, monkeypatch, sub="2", email="ben@gmail.com")
    seen = mac.get("/api/auth/sessions").json()["sessions"]
    assert {(s["device"], s["this"]) for s in seen} == {("Chrome on Mac", True), ("Safari on iPhone", False)}
    other = next(s["id"] for s in seen if not s["this"])
    ben.delete(f"/api/auth/sessions/{other}")  # somebody else's
    assert phone.get("/api/auth/me").json()["user"]
    assert mac.delete(f"/api/auth/sessions/{other}", headers={"Sec-Fetch-Site": "cross-site"}).status_code == 403
    mac.delete(f"/api/auth/sessions/{other}")
    assert phone.get("/api/auth/me").json()["user"] is None and phone.get("/api/auth/sessions").status_code == 401
    sign_in(phone, monkeypatch)
    mac.delete("/api/auth/sessions")
    assert phone.get("/api/auth/me").json()["user"] is None
    assert mac.get("/api/auth/me").json()["user"] and ben.get("/api/auth/me").json()["user"]


def test_signing_in_again_replaces_the_old_key(web, monkeypatch):
    sign_in(web, monkeypatch); old = web.cookies["scooch_session"]
    sign_in(web, monkeypatch)
    assert web.cookies["scooch_session"] != old and len(web.get("/api/auth/sessions").json()["sessions"]) == 1
    thief = TestClient(main.app, cookies={"scooch_session": old})
    assert thief.get("/api/auth/me").json()["user"] is None


def test_sessions_last_while_used_but_not_forever(web, monkeypatch):
    sign_in(web, monkeypatch)
    def age(days, idle):
        with main.db.tx() as tx:
            now = time.time()
            tx.run("UPDATE wp_sessions SET created_at = ?, last_seen = ?, expires_at = ?", now - days * 86400, now - idle * 86400, now + (30 - idle) * 86400)
        user = web.get("/api/auth/me").json()["user"]
        with main.db.tx() as tx:
            return user, tx.one("SELECT expires_at FROM wp_sessions")["expires_at"] - time.time()
    user, left = age(20, 10)
    assert user and abs(left - 30 * 86400) < 60       # used again, so the month starts over
    user, left = age(85, 1)
    assert user and abs(left - 5 * 86400) < 60        # but never past 90 days from signing in
    assert age(40, 31)[0] is None                     # left alone for a month


def test_ten_devices_at_most(web, monkeypatch):
    first = on(MAC, monkeypatch)
    for _ in range(auth.SESSION_LIMIT):
        last = on(PHONE, monkeypatch)
    assert len(last.get("/api/auth/sessions").json()["sessions"]) == auth.SESSION_LIMIT
    assert first.get("/api/auth/me").json()["user"] is None


def test_admins_can_sign_someone_out(web, monkeypatch):
    monkeypatch.setenv("ADMIN_EMAILS", "maya@gmail.com")
    sign_in(web, monkeypatch); again = another(monkeypatch); ben = another(monkeypatch, sub="2", email="ben@gmail.com")
    people = {u["email"]: u for u in web.get("/api/admin/users").json()["users"]}
    assert people["maya@gmail.com"]["devices"] == 2 and people["ben@gmail.com"]["devices"] == 1
    for email in people:
        assert web.post(f"/api/admin/users/{people[email]['id']}/signout").status_code == 200
    assert not ben.get("/api/auth/me").json()["user"] and not again.get("/api/auth/me").json()["user"]
    assert web.get("/api/admin/overview").status_code == 200  # the admin stays where they are
    assert sign_in(ben, monkeypatch, sub="2", email="ben@gmail.com").headers["location"].endswith("/music")  # signed out, not blocked


def totals(web, event):
    found = {}
    for r in web.get("/api/admin/stats").json()["rows"]:
        if r["event"] == event: found[r["kind"]] = found.get(r["kind"], 0) + r["n"]
    return found


@pytest.fixture
def boss(web, monkeypatch):
    monkeypatch.setenv("ADMIN_EMAILS", "maya@gmail.com")
    with main.db.tx() as tx:
        for t in ("wp_rooms", "wp_people"): tx.run(f"DELETE FROM {t}")
    sign_in(web, monkeypatch)
    return web


def rules(boss, **change):
    now = boss.get("/api/admin/overview").json()["rules"]
    return boss.post("/api/admin/site", json={**now, **change})


def open_room(who, **kw):
    return who.post("/api/rooms", json={"name": "R", "display_name": "x", **kw})


def test_who_may_sign_up(boss, monkeypatch):
    ben = another(monkeypatch, sub="2", email="ben@gmail.com")
    rules(boss, signups="closed")
    new = TestClient(main.app, follow_redirects=False, base_url="http://localhost:3000")
    assert sign_in(new, monkeypatch, sub="3", email="cy@gmail.com").headers["location"].endswith("signin=closed")
    assert sign_in(ben, monkeypatch, sub="2", email="ben@gmail.com").headers["location"].endswith("/music")  # has an account already
    rules(boss, signups="list", guests=["CY@gmail.com ", "@school.ca"])
    assert sign_in(new, monkeypatch, sub="3", email="cy@gmail.com").headers["location"].endswith("/music")
    assert sign_in(new, monkeypatch, sub="4", email="di@school.ca", hd="school.ca").headers["location"].endswith("/music")
    assert sign_in(new, monkeypatch, sub="5", email="ed@gmail.com").headers["location"].endswith("signin=closed")
    rules(boss, signups="open", refused=["gmail.com"])
    assert sign_in(ben, monkeypatch, sub="2", email="ben@gmail.com").headers["location"].endswith("signin=blocked")
    assert sign_in(boss, monkeypatch).headers["location"].endswith("/music")  # admins can't shut themselves out
    assert rules(boss, guests=["not an address"]).status_code == 422
    assert totals(boss, "refused") == {"signin-closed": 2, "signin-blocked": 1}


def test_limits_on_rooms(boss, monkeypatch):
    ben, cy = another(monkeypatch, sub="2", email="ben@gmail.com"), another(monkeypatch, sub="3", email="cy@gmail.com")
    rules(boss, seats=1, rooms_each=1, hours=2)
    room = open_room(ben, max_viewers=8).json()
    assert open_room(ben).status_code == 409 and open_room(boss).status_code == 201
    assert cy.post(f"/api/rooms/{room['code']}/join", json={"display_name": "c"}).status_code == 201
    assert boss.post(f"/api/rooms/{room['code']}/join", json={"display_name": "m"}).status_code == 409
    with main.db.tx() as tx:
        assert abs(tx.one("SELECT expires_at FROM wp_rooms WHERE code = ?", room["code"])["expires_at"] - time.time() - 7200) < 60
    rules(boss, hosts="admins", cameras=False)
    assert open_room(cy).status_code == 403
    seen = ben.post(f"/api/rooms/{room['code']}/poll", json={}, headers={"Authorization": f"Bearer {room['token']}"}).json()
    assert seen["can"] == {"cameras": False, "youtube": True} and len(seen["ids"]) == 2
    assert totals(boss, "refused") == {"full": 1} and totals(boss, "shared") == {"movie": 1}


def test_stepping_into_a_room(boss, monkeypatch):
    ben, cy = another(monkeypatch, sub="2", email="ben@gmail.com"), another(monkeypatch, sub="3", email="cy@gmail.com")
    host = open_room(ben, name="Loud", password="pw").json(); path = f"/api/admin/rooms/{host['code']}"
    guest = cy.post(f"/api/rooms/{host['code']}/join", json={"display_name": "Cy", "password": "pw"}).json()
    seen = boss.get(path).json()
    assert [(p["name"], p["email"], p["role"]) for p in seen["people"]] == [("x", "ben@gmail.com", "host"), ("Cy", "cy@gmail.com", "viewer")]
    assert "password" not in str(seen) and "token" not in str(seen)
    poll = lambda who, seat: who.post(f"/api/rooms/{host['code']}/poll", json={}, headers={"Authorization": f"Bearer {seat['token']}"})
    boss.post(f"{path}/message", json={"text": " Please turn it down "})
    assert poll(cy, guest).json()["message"]["text"] == "Please turn it down" and "ids" not in poll(cy, guest).json()
    boss.post(f"{path}/lock", json={"locked": True})
    assert poll(ben, host).json()["room"]["locked"]
    assert boss.post(f"{path}/remove", json={"id": host["id"]}).status_code == 400
    boss.post(f"{path}/remove", json={"id": guest["id"]})
    assert poll(cy, guest).status_code == 401 and poll(ben, host).json()["ids"] == [host["id"]]
    assert boss.post("/api/admin/close", json={"which": "empty"}).json() == {"rooms": 0}
    assert boss.post("/api/admin/close", json={"which": "all"}).json() == {"rooms": 1}
    log = boss.get("/api/admin/log").json()["log"]
    assert [(r["action"], r["target"]) for r in log] == [("closed", "every room"), ("closed", "every empty room"), ("removed from a room", "cy@gmail.com"), ("locked", "room “Loud”"), ("wrote to", "room “Loud”")]
    assert totals(boss, "size") == {"movie:2": 1} and totals(boss, "length") == {"movie:0": 1}


def test_blocks_can_end_by_themselves(boss, monkeypatch):
    ben = another(monkeypatch, sub="2", email="ben@gmail.com")
    user = boss.get("/api/admin/users", params={"search": "ben"}).json()["users"][0]
    boss.post(f"/api/admin/users/{user['id']}/block", json={"blocked": True, "hours": 24, "reason": "Shouting"})
    found = boss.get("/api/admin/users", params={"show": "blocked"}).json()
    assert found["total"] == 1 and found["users"][0]["block_reason"] == "Shouting"
    assert sign_in(ben, monkeypatch, sub="2", email="ben@gmail.com").headers["location"].endswith("signin=blocked")
    with main.db.tx() as tx:
        tx.run("UPDATE wp_users SET blocked_until = ? WHERE id = ?", time.time() - 1, user["id"])
    assert sign_in(ben, monkeypatch, sub="2", email="ben@gmail.com").headers["location"].endswith("/music")
    assert open_room(ben).status_code == 201 and boss.get("/api/admin/users", params={"show": "blocked"}).json()["total"] == 0
    seen = boss.get(f"/api/admin/users/{user['id']}").json()
    assert len(seen["devices"]) == 1 and seen["rooms"][0]["role"] == "host" and seen["history"][0]["detail"] == "for 24 hours: Shouting"
    boss.post(f"/api/admin/users/{user['id']}/delete")
    assert boss.get(f"/api/admin/users/{user['id']}").status_code == 404 and ben.get("/api/auth/me").json()["user"] is None
    assert "ben@gmail.com" not in str(boss.get("/api/admin/log").json())


def test_visitors_are_counted_once_a_day_and_once_a_week(boss, monkeypatch):
    assert totals(boss, "active") == {"new": 1} and list(totals(boss, "kept").values()) == [1]
    sign_in(boss, monkeypatch)
    assert totals(boss, "active") == {"new": 1}
    with main.db.tx() as tx:  # signed up two weeks ago, and was last here a week ago
        tx.run("UPDATE wp_users SET created_at = ?, last_seen = ?", time.time() - 14 * 86400, time.time() - 7 * 86400)
    sign_in(boss, monkeypatch)
    kept = totals(boss, "kept")
    assert totals(boss, "active") == {"new": 1, "back": 1} and sorted(k.split("+")[1] for k in kept) == ["0", "2"]
    assert all(time.strptime(k.split("+")[0], "%Y-%m-%d").tm_wday == 0 for k in kept)  # Mondays


def test_reports_and_the_rest(boss, monkeypatch):
    seat = open_room(boss).json(); headers = {"Authorization": f"Bearer {seat['token']}"}
    tell = lambda event: boss.post(f"/api/rooms/{seat['code']}/report", json={"event": event}, headers=headers).status_code
    assert tell("connected-fast") == 202 and tell("made-up") == 422
    assert boss.post(f"/api/rooms/{seat['code']}/report", json={"event": "film"}).status_code == 401
    assert totals(boss, "report") == {"movie:connected-fast": 1} and totals(boss, "peak") == {"": 1}
    health = boss.get("/api/admin/health").json()
    assert health["rows"]["rooms"] == 1 and health["admins"] == ["maya@gmail.com"] and "s" != health.get("secret")
    assert boss.get("/api/admin/view").json() == {"view": None}
    boss.post("/api/admin/view", json={"view": {"cards": ["a"]}})
    assert boss.get("/api/admin/view").json() == {"view": {"cards": ["a"]}}
    assert boss.post("/api/admin/view", json={"view": {"x": "y" * 9000}}).status_code == 422
