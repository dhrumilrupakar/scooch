"""Run from the repository root:  pytest tests/test_api.py"""
import os
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

os.environ.setdefault("SQLITE_PATH", tempfile.mktemp(suffix=".db"))
sys.path.insert(0, str(Path(__file__).parents[1] / "backend"))

import pytest
from fastapi.testclient import TestClient

import main

api = TestClient(main.app)
auth = lambda p: {"Authorization": f"Bearer {p['token']}"}


@pytest.fixture(autouse=True)
def reset_limits():
    with main.db.tx() as tx:
        tx.run("DELETE FROM wp_limits")


def create(**kw):
    r = api.post("/api/rooms", json={"name": "Movie night", "display_name": "Host", **kw})
    assert r.status_code == 201, r.text
    return r.json()


def join(code, **kw):
    return api.post(f"/api/rooms/{code}/join", json={"display_name": "Viewer", **kw})


def call(p, action, **body):
    return api.post(f"/api/rooms/{p['code']}/{action}", json=body, headers=auth(p))


def test_health_and_info_leak_nothing():
    assert api.get("/api/health").json()["ok"]
    info = api.get(f"/api/rooms/{create(password='x')['code']}").json()
    assert info["has_password"] and "password_hash" not in info and "token" not in str(info)


def test_signals_are_redelivered_until_acknowledged():
    host = create(); viewer = join(host["code"]).json()
    assert call(viewer, "signal", kind="ready", data="{}", to="ignored").status_code == 202
    first = call(host, "poll").json()["signals"]
    assert first == call(host, "poll").json()["signals"] and first[0]["from_id"] == viewer["id"]
    assert call(host, "poll", ack=[first[0]["id"]]).json()["signals"] == []


def test_ready_replaces_older_attempts():
    host = create(); viewer = join(host["code"]).json()
    for n in range(3):
        call(viewer, "signal", kind="ready", data=str(n))
    assert [s["data"] for s in call(host, "poll").json()["signals"]] == ["2"]


def test_password_lock_and_capacity():
    host = create(password="secret", max_viewers=1)
    assert join(host["code"]).status_code == 403
    assert join(host["code"], password="nope").status_code == 403
    assert join(host["code"], password="secret").status_code == 201
    assert join(host["code"], password="secret").status_code == 409
    other = create()
    call(other, "settings", locked=True)
    assert join(other["code"]).status_code == 403


def test_simultaneous_joins_respect_capacity():
    host = create(max_viewers=2)
    with ThreadPoolExecutor(8) as pool:
        codes = list(pool.map(lambda _: join(host["code"]).status_code, range(8)))
    assert sorted(codes) == [201] * 2 + [409] * 6


def test_permissions():
    host, outsider = create(), create()
    viewer = join(host["code"]).json()
    assert call(viewer, "settings", locked=True).status_code == 403
    assert call(viewer, "kick", id=host["id"]).status_code == 403
    assert api.delete(f"/api/rooms/{host['code']}", headers=auth(viewer)).status_code == 403
    intruder = {**outsider, "code": host["code"]}
    assert call(intruder, "poll").status_code == 401
    assert api.post(f"/api/rooms/{host['code']}/poll", json={}).status_code == 401
    # a host cannot remove or message people in someone else's room
    call(outsider, "kick", id=viewer["id"])
    assert call(viewer, "poll").status_code == 200
    assert call(outsider, "signal", to=viewer["id"], kind="offer", data="x").status_code == 404


def test_kick_leave_and_close():
    host = create(); a, b = join(host["code"]).json(), join(host["code"]).json()
    call(host, "kick", id=a["id"])
    assert call(a, "poll").status_code == 401
    call(b, "leave")
    assert len(call(host, "poll").json()["people"]) == 1
    api.delete(f"/api/rooms/{host['code']}", headers=auth(host))
    assert api.get(f"/api/rooms/{host['code']}").status_code == 404


def test_validation_and_rate_limit():
    assert api.post("/api/rooms", json={"name": " ", "display_name": "x"}).status_code == 422
    host = create()
    assert api.post("/api/rooms", json={"name": "x", "display_name": "x", "max_viewers": 9}).status_code == 422
    assert call(host, "signal", to="x", kind="offer", data="x" * 64_001).status_code == 422
    codes = [join(host["code"], password="x").status_code for _ in range(45)]
    assert codes[-1] == 429


def test_vercel_without_database_explains_itself(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setattr(main, "db", type(main.db)())
    r = api.get("/api/health")
    assert r.status_code == 503 and "DATABASE_URL" in r.json()["detail"]


def test_integration_url_parameters_are_removed():
    from db import _clean_url
    assert _clean_url("postgres://u:p%40@h:6543/db?sslmode=require&supa=x&pgbouncer=true") == \
        "postgres://u:p%40@h:6543/db?sslmode=require"


def test_cloudflare_turn_credentials(monkeypatch):
    import io, json
    monkeypatch.setenv("CLOUDFLARE_TURN_KEY_ID", "k")
    monkeypatch.setenv("CLOUDFLARE_TURN_API_TOKEN", "t")
    issued = {"iceServers": [{"urls": ["turn:turn.cloudflare.com:53?transport=udp", "turns:turn.cloudflare.com:443?transport=tcp"],
                              "username": "u", "credential": "c"}]}
    monkeypatch.setattr(main.urllib.request, "urlopen", lambda *a, **k: io.BytesIO(json.dumps(issued).encode()))
    assert main.get_ice_servers()[1]["urls"] == ["turns:turn.cloudflare.com:443?transport=tcp"]
    def down(*a, **k): raise OSError("unreachable")
    monkeypatch.setattr(main.urllib.request, "urlopen", down)
    assert len(main.get_ice_servers()) == 1  # still usable without the relay


def test_music_rooms_say_so():
    assert create()["kind"] == "movie"
    host = create(kind="music")
    assert join(host["code"]).json()["kind"] == api.get(f"/api/rooms/{host['code']}").json()["kind"] == "music"
    assert api.post("/api/rooms", json={"name": "x", "display_name": "x", "kind": "other"}).status_code == 422


def test_youtube_lookup(monkeypatch):
    import io, json, urllib.error
    host = create(kind="music")
    ask = lambda v, who=host: api.get(f"/api/rooms/{host['code']}/youtube/{v}", headers=auth(who))
    monkeypatch.setattr(main.urllib.request, "urlopen", lambda *a, **k: io.BytesIO(json.dumps({"title": "Song", "author_name": "Band"}).encode()))
    assert ask("dQw4w9WgXcQ").json() == {"title": "Song", "artist": "Band", "tall": False}
    assert ask("nope").status_code == 422 and ask("dQw4w9WgXcQ", create()).status_code == 401
    def refuse(*a, **k): raise urllib.error.HTTPError("", 401, "", {}, None)
    monkeypatch.setattr(main.urllib.request, "urlopen", refuse)
    assert ask("dQw4w9WgXcQ").status_code == 409
