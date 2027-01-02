"""Sign in with Google or Yahoo. There is no password and no email box: people prove who they
are on Google's or Yahoo's own page, and only addresses those companies host are let in.

Login switches itself on as soon as one provider has its two keys in the environment.
"""
import base64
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
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Request
from fastapi.responses import JSONResponse, RedirectResponse

from db import Tx, db, note
from rules import listed, read_rules, shown

log = logging.getLogger("scooch")
router = APIRouter(prefix="/api/auth")

SESSION_DAYS = 30   # a device that isn't used for this long is signed out
SESSION_MAX_DAYS = 90  # and every device signs in afresh after this, however often it is used
SESSION_LIMIT = 10  # devices at once for one account; the one left alone the longest makes room
TOUCH_MINUTES = 10  # how often "last used" is written down
ADMIN_HOURS = 12  # admins prove who they are again after this long, so an old cookie is worth little
ATTEMPT_MINUTES = 10

# Anyone can open a Google account on top of an address from somewhere else, a throwaway one
# included. So the address itself must be Google's or Yahoo's, or a Google Workspace one.
GOOGLE_MAIL = re.compile(r"@(gmail|googlemail)\.com$")
YAHOO_MAIL = re.compile(r"@(yahoo(\.[a-z]{2,3}){1,2}|ymail\.com|rocketmail\.com|myyahoo\.com)$")

PROVIDERS = {
    "google": {
        "label": "Google", "env": "GOOGLE",
        "authorize": "https://accounts.google.com/o/oauth2/v2/auth",
        "token": "https://oauth2.googleapis.com/token",
        "issuers": {"https://accounts.google.com", "accounts.google.com"},
        "accepts": lambda claims: bool(GOOGLE_MAIL.search(claims["email"]) or claims.get("hd")),
    },
    "yahoo": {
        "label": "Yahoo", "env": "YAHOO",
        "authorize": "https://api.login.yahoo.com/oauth2/request_auth",
        "token": "https://api.login.yahoo.com/oauth2/get_token",
        "issuers": {"https://api.login.yahoo.com"},
        "accepts": lambda claims: bool(YAHOO_MAIL.search(claims["email"])),
    },
}


def keys(provider: str) -> tuple[str, str] | None:
    env = PROVIDERS[provider]["env"]
    pair = os.getenv(f"{env}_CLIENT_ID", "").strip(), os.getenv(f"{env}_CLIENT_SECRET", "").strip()
    return pair if all(pair) else None


def enabled() -> list[str]:
    return [p for p in PROVIDERS if keys(p)]


def site_url() -> str:
    """Never taken from the request, so nobody can steer a login to another address."""
    url = os.getenv("SITE_URL") or os.getenv("VERCEL_PROJECT_PRODUCTION_URL") or "http://localhost:3000"
    return (url if "://" in url else f"https://{url}").rstrip("/")


def secure() -> bool:
    return site_url().startswith("https://")


def sha(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


# ---------- who is asking ----------

def find_user(tx: Tx, token: str | None) -> dict | None:
    if not token:
        return None
    now = time.time()
    user = tx.one("""SELECT u.id, u.name, u.email, u.provider, u.blocked, u.blocked_until,
                            u.created_at AS joined, u.last_seen AS seen, s.token_hash, s.expires_at, s.created_at, s.last_seen
                     FROM wp_sessions s JOIN wp_users u ON u.id = s.user_id
                     WHERE s.token_hash = ? AND s.expires_at > ?""", sha(token), now)
    if user:
        user["blocked"] = still_blocked(user)
    if user and now - (user["last_seen"] or 0) > TOUCH_MINUTES * 60:
        count_visit(tx, user["id"], user["joined"], user["seen"])
        tx.run("UPDATE wp_sessions SET last_seen = ?, expires_at = ? WHERE token_hash = ?", now,
               min(now + SESSION_DAYS * 86400, began(user) + SESSION_MAX_DAYS * 86400), user["token_hash"])
    return user


def still_blocked(user: dict) -> bool:
    return bool(user["blocked"]) and not (user["blocked_until"] and user["blocked_until"] < time.time())


def count_visit(tx: Tx, user_id: str, joined: float, seen: float | None) -> None:
    """Adds one to today's visitors and to how many of a week's newcomers are still around, each at most once.
    Only the totals are kept: the account itself just remembers when it was last here."""
    now = time.time()
    day, week = (lambda t: int(t // 86400)), (lambda t: int((t // 86400 + 3) // 7))  # days since 1970; weeks start on Monday
    if seen is None or day(seen) != day(now):
        tx.count("active", "new" if day(joined) == day(now) else "back")
    if (seen is None or week(seen) != week(now)) and week(now) - week(joined) <= 8:
        tx.count("kept", f"{time.strftime('%Y-%m-%d', time.gmtime((week(joined) * 7 - 3) * 86400))}+{week(now) - week(joined)}")
    tx.run("UPDATE wp_users SET last_seen = ? WHERE id = ?", now, user_id)


def began(session: dict) -> float:
    """When this device signed in. Sessions from before that was written down lasted exactly SESSION_DAYS."""
    return session["created_at"] or session["expires_at"] - SESSION_DAYS * 86400


def device(agent: str | None) -> str:
    """"Chrome on Windows": enough to recognise your own laptop by, and all we keep about it."""
    first = lambda names: next((name for mark, name in names if mark in (agent or "")), None)
    browser = first([("Edg", "Edge"), ("OPR/", "Opera"), ("SamsungBrowser", "Samsung Internet"), ("Firefox", "Firefox"), ("FxiOS", "Firefox"),
                     ("CriOS", "Chrome"), ("Chrome", "Chrome"), ("Safari", "Safari")])
    system = first([("iPhone", "iPhone"), ("iPad", "iPad"), ("Android", "Android"), ("Windows", "Windows"), ("CrOS", "Chromebook"), ("Macintosh", "Mac"), ("Linux", "Linux")])
    return f"{browser} on {system}" if browser and system else browser or system or "Unknown device"


def signed_in(scooch_session: Annotated[str | None, Cookie()] = None) -> dict | None:
    """The person's account, or None while login is switched off."""
    if not enabled():
        return None
    with db.tx() as tx:
        user = find_user(tx, scooch_session)
    if not user:
        raise HTTPException(401, "Sign in to continue.")
    if user["blocked"]:
        raise HTTPException(403, "This account has been blocked.")
    return user


def admins() -> set[str]:
    return {e.strip().lower() for e in os.getenv("ADMIN_EMAILS", "").split(",") if e.strip()}


def is_admin(user: dict | None) -> bool:
    """Admins are named in the site's own settings. Both providers vouch for the address they sign in."""
    return bool(user) and not user["blocked"] and user["email"] in admins()


def entry_problem(rules, email: str, known: dict | None) -> str | None:
    if (known and still_blocked(known)) or listed(email, rules.refused):
        return "blocked"
    if not known and (rules.signups == "closed" or rules.signups == "list" and not listed(email, rules.guests)):
        return "closed"
    return None


def signed_in_lately(user: dict) -> bool:
    return began(user) > time.time() - ADMIN_HOURS * 3600


SignedIn = Annotated[dict | None, Depends(signed_in)]


def same_site(sec_fetch_site: Annotated[str | None, Header()] = None):
    if sec_fetch_site not in (None, "same-origin", "none"):
        raise HTTPException(403, "That request came from another website.")


# ---------- routes ----------

@router.get("/me")
def me(scooch_session: Annotated[str | None, Cookie()] = None):
    providers = [{"id": p, "label": PROVIDERS[p]["label"]} for p in enabled()]
    with db.tx() as tx:
        user = find_user(tx, scooch_session) if providers else None
        site = shown(read_rules(tx))
    return {"required": bool(providers), "providers": providers, "site": site,
            "youtube": os.getenv("YOUTUBE_CLIENT_ID", "").strip() or None,  # public by design; there is no secret to it
            "user": user and {**{k: user[k] for k in ("name", "email", "provider")}, "admin": is_admin(user),
                              **({"lately": signed_in_lately(user)} if is_admin(user) else {})}}


@router.get("/{provider}/start")
def start(provider: str, next: str = "/"):
    if provider not in PROVIDERS or not keys(provider):
        raise HTTPException(404, "That way of signing in isn't set up.")
    attempt = {"state": secrets.token_urlsafe(24), "nonce": secrets.token_urlsafe(24),
               "verifier": secrets.token_urlsafe(48), "next": safe_path(next), "provider": provider}
    query = {
        "client_id": keys(provider)[0], "redirect_uri": f"{site_url()}/api/auth/{provider}/callback",
        "response_type": "code", "scope": "openid email profile",
        "state": attempt["state"], "nonce": attempt["nonce"],
        "code_challenge": b64(hashlib.sha256(attempt["verifier"].encode()).digest()), "code_challenge_method": "S256",
    }
    if provider == "google":
        query["prompt"] = "select_account"
    response = RedirectResponse(f"{PROVIDERS[provider]['authorize']}?{urllib.parse.urlencode(query)}", 302)
    response.set_cookie("scooch_login", b64(json.dumps(attempt).encode()), max_age=ATTEMPT_MINUTES * 60,
                        httponly=True, secure=secure(), samesite="lax", path="/api/auth")
    return response


@router.get("/{provider}/callback")
def callback(provider: str, code: str = "", state: str = "", error: str = "",
             scooch_login: Annotated[str | None, Cookie()] = None,
             scooch_session: Annotated[str | None, Cookie()] = None,
             user_agent: Annotated[str | None, Header()] = None):
    try:
        attempt = json.loads(unb64(scooch_login or ""))
        assert attempt["provider"] == provider and hmac.compare_digest(attempt["state"], state)
    except Exception:
        return refuse("/", "expired")
    path = safe_path(attempt["next"])
    if error or not code or not keys(provider):
        return refuse(path, "cancelled" if error == "access_denied" else "failed")
    try:
        claims = read_id_token(exchange(provider, code, attempt["verifier"]), provider, attempt["nonce"])
    except Exception as exc:
        log.error("Sign-in with %s failed: %s", provider, exc)
        return refuse(path, "failed")
    email = claims["email"]
    if str(claims.get("email_verified", "true" if provider == "yahoo" else "")).lower() != "true" \
            or not PROVIDERS[provider]["accepts"](claims):
        return refuse(path, "email")
    name = " ".join(str(claims.get("given_name") or claims.get("name") or email.split("@")[0]).split())[:32]
    token, now = secrets.token_urlsafe(32), time.time()
    with db.tx() as tx:
        known = tx.one("SELECT blocked, blocked_until, created_at, last_seen FROM wp_users WHERE provider = ? AND subject = ?", provider, str(claims["sub"]))
        problem = None if email in admins() else entry_problem(read_rules(tx), email, known)
    if problem:
        return refuse(path, problem)
    with db.tx() as tx:
        if not known:
            tx.count("signup")
        tx.count("device", device(user_agent))
        user = tx.one("""INSERT INTO wp_users (id, provider, subject, email, name, created_at, last_login)
                         VALUES (?, ?, ?, ?, ?, ?, ?)
                         ON CONFLICT (provider, subject) DO UPDATE SET
                           email = excluded.email, name = excluded.name, last_login = excluded.last_login
                         RETURNING id""", uuid.uuid4().hex, provider, str(claims["sub"]), email, name, now, now)
        count_visit(tx, user["id"], known["created_at"] if known else now, known and known["last_seen"])
        # A new key for every sign-in: whatever this browser carried before stops working.
        tx.run("DELETE FROM wp_sessions WHERE expires_at < ? OR token_hash = ?", now, sha(scooch_session or ""))
        tx.run("INSERT INTO wp_sessions (token_hash, user_id, expires_at, created_at, last_seen, device) VALUES (?, ?, ?, ?, ?, ?)",
               sha(token), user["id"], now + SESSION_DAYS * 86400, now, now, device(user_agent))
        for old in sessions_of(tx, user["id"])[SESSION_LIMIT:]:
            tx.run("DELETE FROM wp_sessions WHERE token_hash = ?", old["token_hash"])
    response = back(path)
    response.set_cookie("scooch_session", token, max_age=SESSION_MAX_DAYS * 86400,
                        httponly=True, secure=secure(), samesite="lax", path="/")
    return response


@router.post("/logout", dependencies=[Depends(same_site)])
def logout(scooch_session: Annotated[str | None, Cookie()] = None):
    if scooch_session:
        with db.tx() as tx:
            tx.run("DELETE FROM wp_sessions WHERE token_hash = ?", sha(scooch_session))
    return signed_out()


def sessions_of(tx: Tx, user_id: str) -> list[dict]:
    """Newest use first."""
    return tx.all("""SELECT token_hash, device, created_at, last_seen, expires_at FROM wp_sessions
                     WHERE user_id = ? AND expires_at > ? ORDER BY COALESCE(last_seen, 0) DESC""", user_id, time.time())


# A session is named by the start of its scrambled key, which is no help in guessing the key.
def nickname(token_hash: str) -> str:
    return token_hash[:20]


@router.get("/sessions")
def sessions(user: SignedIn):
    if not user:
        return {"now": time.time(), "sessions": []}
    with db.tx() as tx:
        found = sessions_of(tx, user["id"])
    return {"now": time.time(), "sessions": [
        {"id": nickname(s["token_hash"]), "device": s["device"] or "Unknown device", "signed_in": began(s),
         "last_used": s["last_seen"] or began(s), "this": s["token_hash"] == user["token_hash"]} for s in found]}


@router.delete("/sessions", dependencies=[Depends(same_site)])
def end_other_sessions(user: SignedIn):
    if user:
        with db.tx() as tx:
            tx.run("DELETE FROM wp_sessions WHERE user_id = ? AND token_hash <> ?", user["id"], user["token_hash"])
    return {"ok": True}


@router.delete("/sessions/{name}", dependencies=[Depends(same_site)])
def end_session(name: str, user: SignedIn):
    if user:  # only ever one of your own, and gone already is as good as gone now
        with db.tx() as tx:
            tx.run("DELETE FROM wp_sessions WHERE user_id = ? AND SUBSTR(token_hash, 1, 20) = ?", user["id"], name)
    return {"ok": True}


@router.delete("/me", dependencies=[Depends(same_site)])
def delete_account(user: SignedIn):
    if user:  # a blocked account can't get here, so deleting it is no way around the block
        with db.tx() as tx:
            forget(tx, user["id"], user["email"])
    return signed_out()


def forget(tx: Tx, user_id: str, email: str) -> None:
    """Everything that points at a person, in one place."""
    tx.run("UPDATE wp_people SET user_id = NULL WHERE user_id = ?", user_id)
    tx.run("DELETE FROM wp_sessions WHERE user_id = ?", user_id)
    tx.run("DELETE FROM wp_site WHERE key = ?", f"view:{user_id}")
    tx.run("UPDATE wp_log SET target = 'a deleted account' WHERE target = ?", email)
    tx.run("DELETE FROM wp_users WHERE id = ?", user_id)


def signed_out() -> JSONResponse:
    response = JSONResponse({"ok": True})
    response.delete_cookie("scooch_session", path="/", httponly=True, secure=secure(), samesite="lax")
    return response


# ---------- helpers ----------

def safe_path(path: str) -> str:
    """Only places on this site: '//evil.com' and '/\\evil.com' are addresses elsewhere."""
    return path if re.fullmatch(r"/(?:[a-z0-9][A-Za-z0-9/_-]*)?", path or "") and "//" not in path else "/"


def refuse(path: str, problem: str) -> RedirectResponse:
    note("refused", f"signin-{problem}")
    return back(path, problem)


def back(path: str, problem: str | None = None) -> RedirectResponse:
    response = RedirectResponse(site_url() + path + (f"?signin={problem}" if problem else ""), 302)
    response.delete_cookie("scooch_login", path="/api/auth", httponly=True, secure=secure(), samesite="lax")
    return response


def exchange(provider: str, code: str, verifier: str) -> str:
    client_id, client_secret = keys(provider)
    form = {"grant_type": "authorization_code", "code": code, "code_verifier": verifier,
            "redirect_uri": f"{site_url()}/api/auth/{provider}/callback",
            "client_id": client_id, "client_secret": client_secret}
    request = urllib.request.Request(PROVIDERS[provider]["token"], data=urllib.parse.urlencode(form).encode(),
                                     headers={"Accept": "application/json", "User-Agent": "scooch"})
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return json.load(response)["id_token"]
    except urllib.error.HTTPError as exc:
        detail = exc.read(300).decode(errors="replace")
        raise RuntimeError(f"{exc.code} {detail}") from None


def read_id_token(token: str, provider: str, nonce: str) -> dict:
    """The token comes straight from the provider over TLS, which OpenID Connect accepts in place
    of checking its signature. Everything it says is still checked."""
    claims = json.loads(unb64(token.split(".")[1]))
    audience = claims["aud"] if isinstance(claims["aud"], list) else [claims["aud"]]
    if claims["iss"] not in PROVIDERS[provider]["issuers"] or keys(provider)[0] not in audience:
        raise ValueError("token is meant for someone else")
    if claims["exp"] < time.time() - 60 or not hmac.compare_digest(str(claims.get("nonce", "")), nonce):
        raise ValueError("token is stale")
    claims["email"] = str(claims["email"]).strip().lower()
    return claims
