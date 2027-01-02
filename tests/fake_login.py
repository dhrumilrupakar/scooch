"""The API with a pretend Google, for tests only:  python tests/fake_login.py [port]
Anyone who signs in is whoever the cookie-free query on the pretend page says they are."""
import base64
import json
import os
import sys
import time
from pathlib import Path

os.environ.update(GOOGLE_CLIENT_ID="test", GOOGLE_CLIENT_SECRET="test", YOUTUBE_CLIENT_ID="yt-test", ADMIN_EMAILS="maya@gmail.com", SITE_URL="http://localhost:3000")
sys.path.insert(0, str(Path(__file__).parents[1] / "backend"))

import uvicorn
from fastapi.responses import HTMLResponse

import auth
import main

auth.PROVIDERS["google"]["authorize"] = "http://localhost:3000/api/pretend"


@main.app.get("/api/pretend")
def pretend(state: str, nonce: str):
    link = lambda name, email: f'<p><a href="/api/auth/google/callback?state={state}&code={name}|{email}|{nonce}">{name}</a></p>'
    return HTMLResponse(link("Maya", "maya@gmail.com") + link("Ben", "ben@gmail.com") + link("Cy", "cy@gmail.com") + link("Spam", "x@mailinator.com"))


def exchange(provider, code, verifier):
    name, email, nonce = code.split("|")
    claims = {"iss": "https://accounts.google.com", "aud": "test", "exp": time.time() + 60, "nonce": nonce,
              "sub": email, "email": email, "email_verified": True, "given_name": name}
    return "x." + base64.urlsafe_b64encode(json.dumps(claims).encode()).decode() + ".x"


auth.exchange = exchange
uvicorn.run(main.app, port=int(sys.argv[1]) if len(sys.argv) > 1 else 8000, log_level="warning")
