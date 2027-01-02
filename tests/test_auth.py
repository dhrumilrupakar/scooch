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

CLAIMS = {"sub": "1", "email": "Maya@gmail.com", "email_verified": True, "given_name": "Maya"}


@pytest.fixture
def web(monkeypatch):
    for p in ("GOOGLE", "YAHOO"):
        monkeypatch.setenv(f"{p}_CLIENT_ID", f"id-{p.lower()}"); monkeypatch.setenv(f"{p}_CLIENT_SECRET", "s")
    with main.db.tx() as tx:
        for t in ("wp_limits", "wp_users", "wp_sessions", "wp_stats", "wp_site"):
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
    assert web.get("/api/auth/me").json() == {"required": False, "providers": [], "user": None, "youtube": None, "site": {"movie": True, "music": True, "notice": ""}}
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
    paths = [("GET", "overview"), ("GET", "stats"), ("GET", "users"), ("POST", "site"), ("POST", "rooms/x/close"), ("POST", "users/x/block")]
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
    assert ben.get("/api/auth/me").json()["site"] == {"movie": True, "music": False, "notice": "Back at 9"}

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
        tx.run("UPDATE wp_sessions SET expires_at = expires_at - ?", (auth.ADMIN_HOURS + 1) * 3600)
    me = web.get("/api/auth/me").json()["user"]
    assert me["admin"] and not me["lately"] and web.get("/api/admin/overview").status_code == 404
    assert web.post("/api/rooms", json={"name": "R", "display_name": "Maya"}).status_code == 201  # only the admin side asks again


def test_strangers_cannot_tell_admin_addresses_from_made_up_ones():
    stranger = TestClient(main.app)
    real, made_up = stranger.get("/api/admin/overview"), stranger.get("/api/nonsense")
    assert (real.status_code, real.json()) == (made_up.status_code, made_up.json())
