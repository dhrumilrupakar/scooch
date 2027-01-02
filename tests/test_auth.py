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
        for t in ("wp_limits", "wp_users", "wp_sessions"):
            tx.run(f"DELETE FROM {t}")
    return TestClient(main.app, follow_redirects=False, base_url="http://localhost:3000")


def sign_in(web, monkeypatch, provider="google", next="/music", tamper=None, **claims):
    begin = web.get(f"/api/auth/{provider}/start", params={"next": next})
    asked = {k: v[0] for k, v in parse_qs(urlsplit(begin.headers["location"]).query).items()}
    issuer = {"google": "https://accounts.google.com", "yahoo": "https://api.login.yahoo.com"}[provider]
    body = {**CLAIMS, "iss": issuer, "aud": f"id-{provider}", "exp": time.time() + 60, "nonce": asked["nonce"], **claims}
    monkeypatch.setattr(auth, "exchange", lambda *a: "x." + base64.urlsafe_b64encode(json.dumps(body).encode()).decode().rstrip("=") + ".x")
    return web.get(f"/api/auth/{provider}/callback", params={"code": "c", "state": tamper or asked["state"]})


def test_site_is_open_until_keys_are_set():
    web = TestClient(main.app)
    assert web.get("/api/auth/me").json() == {"required": False, "providers": [], "user": None}
    assert web.get("/api/auth/google/start").status_code == 404


def test_rooms_need_an_account(web, monkeypatch):
    room = {"name": "x", "display_name": "x"}
    assert web.post("/api/rooms", json=room).status_code == 401
    answer = sign_in(web, monkeypatch)
    assert answer.headers["location"] == "http://localhost:3000/music"
    cookie = next(c for c in answer.headers.get_list("set-cookie") if c.startswith("scooch_session"))
    assert "HttpOnly" in cookie and "SameSite=lax" in cookie
    assert web.get("/api/auth/me").json()["user"] == {"name": "Maya", "email": "maya@gmail.com", "provider": "google"}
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
    monkeypatch.setenv("SQLITE_PATH", str(path))
    for _ in range(2):  # a second start must not repeat the changes
        with db.Database().tx() as tx:
            assert tx.one("SELECT kind FROM wp_rooms")["kind"] == "movie"
            assert tx.one("SELECT COUNT(*) AS n FROM wp_version")["n"] == len(db.UPDATES)
