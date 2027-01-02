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

from db import Tx, db

log = logging.getLogger("scooch")
router = APIRouter(prefix="/api/auth")

SESSION_DAYS = 30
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
    return tx.one("""SELECT u.id, u.name, u.email, u.provider, u.blocked, s.expires_at FROM wp_sessions s JOIN wp_users u ON u.id = s.user_id
                     WHERE s.token_hash = ? AND s.expires_at > ?""", sha(token), time.time())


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


def is_admin(user: dict | None) -> bool:
    """Admins are named in the site's own settings. Both providers vouch for the address they sign in."""
    allowed = {e.strip().lower() for e in os.getenv("ADMIN_EMAILS", "").split(",") if e.strip()}
    return bool(user) and not user["blocked"] and user["email"] in allowed


def signed_in_lately(user: dict) -> bool:
    return user["expires_at"] - SESSION_DAYS * 86400 > time.time() - ADMIN_HOURS * 3600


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
        site = read_site(tx)
    return {"required": bool(providers), "providers": providers, "site": site,
            "youtube": os.getenv("YOUTUBE_CLIENT_ID", "").strip() or None,  # public by design; there is no secret to it
            "user": user and {**{k: user[k] for k in ("name", "email", "provider")}, "admin": is_admin(user),
                              **({"lately": signed_in_lately(user)} if is_admin(user) else {})}}


def read_site(tx: Tx) -> dict:
    """What an admin has switched: each app on or off, and a notice for everyone."""
    saved = {r["key"]: r["value"] for r in tx.all("SELECT key, value FROM wp_site")}
    return {"movie": saved.get("movie") != "off", "music": saved.get("music") != "off", "notice": saved.get("notice", "")}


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
             scooch_login: Annotated[str | None, Cookie()] = None):
    try:
        attempt = json.loads(unb64(scooch_login or ""))
        assert attempt["provider"] == provider and hmac.compare_digest(attempt["state"], state)
    except Exception:
        return back("/", "expired")
    path = safe_path(attempt["next"])
    if error or not code or not keys(provider):
        return back(path, "cancelled" if error == "access_denied" else "failed")
    try:
        claims = read_id_token(exchange(provider, code, attempt["verifier"]), provider, attempt["nonce"])
    except Exception as exc:
        log.error("Sign-in with %s failed: %s", provider, exc)
        return back(path, "failed")
    email = claims["email"]
    if str(claims.get("email_verified", "true" if provider == "yahoo" else "")).lower() != "true" \
            or not PROVIDERS[provider]["accepts"](claims):
        return back(path, "email")
    name = " ".join(str(claims.get("given_name") or claims.get("name") or email.split("@")[0]).split())[:32]
    token, now = secrets.token_urlsafe(32), time.time()
    with db.tx() as tx:
        known = tx.one("SELECT blocked FROM wp_users WHERE provider = ? AND subject = ?", provider, str(claims["sub"]))
        if known and known["blocked"]:
            return back(path, "blocked")
        if not known:
            tx.count("signup")
        user = tx.one("""INSERT INTO wp_users (id, provider, subject, email, name, created_at, last_login)
                         VALUES (?, ?, ?, ?, ?, ?, ?)
                         ON CONFLICT (provider, subject) DO UPDATE SET
                           email = excluded.email, name = excluded.name, last_login = excluded.last_login
                         RETURNING id""", uuid.uuid4().hex, provider, str(claims["sub"]), email, name, now, now)
        tx.run("DELETE FROM wp_sessions WHERE expires_at < ?", now)
        tx.run("INSERT INTO wp_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
               sha(token), user["id"], now + SESSION_DAYS * 86400)
    response = back(path)
    response.set_cookie("scooch_session", token, max_age=SESSION_DAYS * 86400,
                        httponly=True, secure=secure(), samesite="lax", path="/")
    return response


@router.post("/logout", dependencies=[Depends(same_site)])
def logout(scooch_session: Annotated[str | None, Cookie()] = None):
    if scooch_session:
        with db.tx() as tx:
            tx.run("DELETE FROM wp_sessions WHERE token_hash = ?", sha(scooch_session))
    return signed_out()


@router.delete("/me", dependencies=[Depends(same_site)])
def delete_account(user: SignedIn):
    if user:  # a blocked account can't get here, so deleting it is no way around the block
        with db.tx() as tx:
            tx.run("UPDATE wp_people SET user_id = NULL WHERE user_id = ?", user["id"])
            tx.run("DELETE FROM wp_sessions WHERE user_id = ?", user["id"])
            tx.run("DELETE FROM wp_users WHERE id = ?", user["id"])
    return signed_out()


def signed_out() -> JSONResponse:
    response = JSONResponse({"ok": True})
    response.delete_cookie("scooch_session", path="/", httponly=True, secure=secure(), samesite="lax")
    return response


# ---------- helpers ----------

def safe_path(path: str) -> str:
    """Only places on this site: '//evil.com' and '/\\evil.com' are addresses elsewhere."""
    return path if re.fullmatch(r"/(?:[a-z0-9][A-Za-z0-9/_-]*)?", path or "") and "//" not in path else "/"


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
