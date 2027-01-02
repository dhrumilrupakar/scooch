"""What an admin has decided about the site: who may come in, what rooms may do, and the notice."""
import json
import re
import time

from pydantic import BaseModel, Field, field_validator
from typing import Literal

from db import Tx

ENTRY = re.compile(r"^(?:[a-z0-9._%+-]+@)?[a-z0-9-]+(?:\.[a-z0-9-]+)+$")  # somebody@place.com, or place.com for everyone there


class Rules(BaseModel):
    movie: bool = True
    music: bool = True
    signups: Literal["open", "list", "closed"] = "open"  # for new accounts; people who have one can always sign in
    guests: list[str] = Field(default=[], max_length=500)   # who may sign up while that is "list"
    refused: list[str] = Field(default=[], max_length=500)  # never let in, account or not
    hosts: Literal["everyone", "admins"] = "everyone"
    seats: int = Field(default=8, ge=1, le=8)
    rooms_each: int = Field(default=3, ge=1, le=10)  # open at once, for one account
    hours: int = Field(default=12, ge=1, le=24)      # a room closes this long after its host was last there
    cameras: bool = True
    youtube: bool = True
    notice: str = Field(default="", max_length=200)
    notice_tone: Literal["news", "warning"] = "news"
    notice_until: float | None = None

    @field_validator("guests", "refused")
    @classmethod
    def entries(cls, value: list[str]) -> list[str]:
        clean = sorted({v.strip().lower().lstrip("@") for v in value if v.strip()})
        for entry in clean:
            if not ENTRY.match(entry):
                raise ValueError(f"{entry[:60]} is neither an email address nor a domain")
        return clean


SIMPLE = ("movie", "music", "notice")  # kept in the shape earlier versions of the site read and write


def read_rules(tx: Tx) -> Rules:
    saved = {r["key"]: r["value"] for r in tx.all("SELECT key, value FROM wp_site WHERE key IN ('movie', 'music', 'notice', 'rules')")}
    return Rules(**{**json.loads(saved.get("rules", "{}")), "movie": saved.get("movie") != "off",
                    "music": saved.get("music") != "off", "notice": saved.get("notice", "")})


def save(tx: Tx, key: str, value: str) -> None:
    tx.run("""INSERT INTO wp_site (key, value) VALUES (?, ?)
              ON CONFLICT (key) DO UPDATE SET value = excluded.value""", key, value)


def save_rules(tx: Tx, rules: Rules) -> None:
    save(tx, "movie", "on" if rules.movie else "off")
    save(tx, "music", "on" if rules.music else "off")
    save(tx, "notice", " ".join(rules.notice.split()))
    save(tx, "rules", rules.model_dump_json(exclude=set(SIMPLE)))


def shown(rules: Rules) -> dict:
    """The part every visitor's browser needs to know."""
    over = rules.notice_until is not None and rules.notice_until < time.time()
    return {"movie": rules.movie, "music": rules.music, "notice": "" if over else rules.notice, "tone": rules.notice_tone,
            "seats": rules.seats, "hosts": rules.hosts, "cameras": rules.cameras, "youtube": rules.youtube}


def listed(email: str, entries: list[str]) -> bool:
    return email in entries or email.rsplit("@", 1)[-1] in entries
