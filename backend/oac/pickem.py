"""Pick'em: predict match scores, earn points, compete on leaderboards and in private groups.

Accounts are anonymous. Creating one returns an id and a secret, which the app
keeps and sends as X-User-Id / X-User-Secret; only a hash of the secret is
stored. The pair doubles as a recovery code for moving to a new phone.

Scoring: 3 points for the exact score, 1 for the right result (win/draw/loss).
Picks lock at kickoff.
"""
import hashlib
import re
import secrets
import string
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel, Field

from . import db
from .config import current_season

SCHEMA = """
CREATE TABLE IF NOT EXISTS pickem_users (
    id           TEXT PRIMARY KEY,
    secret_hash  TEXT NOT NULL,
    nickname     TEXT NOT NULL,
    created_at   TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pickem_nick ON pickem_users(lower(nickname));
CREATE TABLE IF NOT EXISTS pickem_predictions (
    user_id     TEXT NOT NULL REFERENCES pickem_users(id) ON DELETE CASCADE,
    game_id     TEXT NOT NULL,
    home        INTEGER NOT NULL,
    away        INTEGER NOT NULL,
    updated_at  TEXT NOT NULL,
    PRIMARY KEY (user_id, game_id)
);
CREATE TABLE IF NOT EXISTS pickem_groups (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    code        TEXT NOT NULL UNIQUE,
    owner_id    TEXT NOT NULL REFERENCES pickem_users(id) ON DELETE CASCADE,
    created_at  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pickem_group_members (
    group_id  INTEGER NOT NULL REFERENCES pickem_groups(id) ON DELETE CASCADE,
    user_id   TEXT NOT NULL REFERENCES pickem_users(id) ON DELETE CASCADE,
    PRIMARY KEY (group_id, user_id)
);
CREATE TABLE IF NOT EXISTS pickem_reports (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    reporter_id  TEXT NOT NULL,
    user_id      TEXT NOT NULL,
    reason       TEXT,
    created_at   TEXT NOT NULL
);
"""

# Short list of obvious slurs/profanity; a blocked word anywhere in a nickname rejects it.
BLOCKED = re.compile(r"(fuck|shit|cunt|nigg|fag|bitch|whore|slut|rape|nazi|hitler|dick|cock|pussy|retard)", re.I)
NICKNAME = re.compile(r"^[A-Za-z0-9 _.'-]{3,20}$")

router = APIRouter(prefix="/pickem", tags=["pickem"])


def init(conn) -> None:
    conn.executescript(SCHEMA)
    conn.commit()


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _hash(secret: str) -> str:
    return hashlib.sha256(secret.encode()).hexdigest()


def get_conn():
    conn = db.connect()
    try:
        yield conn
    finally:
        conn.close()


Conn = Depends(get_conn)


def current_user(conn=Conn, x_user_id: str = Header(...), x_user_secret: str = Header(...)) -> dict:
    row = conn.execute("SELECT * FROM pickem_users WHERE id = ?", (x_user_id,)).fetchone()
    if not row or not secrets.compare_digest(row["secret_hash"], _hash(x_user_secret)):
        raise HTTPException(401, "Unknown account")
    return dict(row)


User = Depends(current_user)


def _check_nickname(conn, nickname: str, exclude_id: str | None = None) -> str:
    nickname = " ".join(nickname.split())
    if not NICKNAME.match(nickname):
        raise HTTPException(422, "Nicknames are 3–20 letters, numbers, spaces, or . _ ' -")
    if BLOCKED.search(nickname.replace(" ", "")):
        raise HTTPException(422, "Please choose a different nickname")
    taken = conn.execute("SELECT id FROM pickem_users WHERE lower(nickname) = lower(?)", (nickname,)).fetchone()
    if taken and taken["id"] != exclude_id:
        raise HTTPException(409, "That nickname is taken")
    return nickname


# ── scoring ──────────────────────────────────────────────────────────────────

def points_for(pred_home: int, pred_away: int, home: int, away: int) -> int:
    if (pred_home, pred_away) == (home, away):
        return 3
    sign = lambda a, b: (a > b) - (a < b)  # noqa: E731
    return 1 if sign(pred_home, pred_away) == sign(home, away) else 0


def _scored_rows(conn, where: str, params: tuple) -> list[dict]:
    rows = conn.execute(
        f"""SELECT p.user_id, u.nickname, p.home AS ph, p.away AS pa, g.home_score, g.away_score
            FROM pickem_predictions p JOIN games g ON g.id = p.game_id JOIN pickem_users u ON u.id = p.user_id
            WHERE g.status = 'final' AND {where}""", params).fetchall()
    return [dict(r) | {"points": points_for(r["ph"], r["pa"], r["home_score"], r["away_score"])} for r in rows]


# ── accounts ─────────────────────────────────────────────────────────────────

class NewUser(BaseModel):
    nickname: str = Field(..., max_length=40)


@router.post("/users")
def create_user(body: NewUser, conn=Conn):
    nickname = _check_nickname(conn, body.nickname)
    user_id, secret = secrets.token_hex(8), secrets.token_urlsafe(24)
    conn.execute("INSERT INTO pickem_users (id, secret_hash, nickname, created_at) VALUES (?, ?, ?, ?)",
                 (user_id, _hash(secret), nickname, _now().isoformat()))
    conn.commit()
    return {"id": user_id, "secret": secret, "nickname": nickname}


@router.get("/me")
def me(user=User):
    return {"id": user["id"], "nickname": user["nickname"]}


@router.patch("/me")
def rename(body: NewUser, user=User, conn=Conn):
    nickname = _check_nickname(conn, body.nickname, exclude_id=user["id"])
    conn.execute("UPDATE pickem_users SET nickname = ? WHERE id = ?", (nickname, user["id"]))
    conn.commit()
    return {"id": user["id"], "nickname": nickname}


@router.delete("/me")
def delete_account(user=User, conn=Conn):
    """Delete the account and everything it made (App Store requires in-app account deletion)."""
    conn.execute("DELETE FROM pickem_users WHERE id = ?", (user["id"],))
    conn.commit()
    return {"ok": True}


# ── predictions ──────────────────────────────────────────────────────────────

class Pick(BaseModel):
    home: int = Field(..., ge=0, le=20)
    away: int = Field(..., ge=0, le=20)


@router.put("/predictions/{game_id}")
def predict(game_id: str, body: Pick, user=User, conn=Conn):
    game = conn.execute("SELECT * FROM games WHERE id = ?", (game_id,)).fetchone()
    if not game:
        raise HTTPException(404, "Game not found")
    start = datetime.fromisoformat(game["start_utc"].replace("Z", "+00:00")) if game["start_utc"] else None
    if game["status"] != "scheduled" or game["is_exhibition"] or (start and start <= _now()):
        raise HTTPException(409, "Picks are locked once a match kicks off")
    conn.execute(
        """INSERT INTO pickem_predictions (user_id, game_id, home, away, updated_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(user_id, game_id) DO UPDATE SET home = excluded.home, away = excluded.away,
             updated_at = excluded.updated_at""", (user["id"], game_id, body.home, body.away, _now().isoformat()))
    conn.commit()
    return {"game_id": game_id, "home": body.home, "away": body.away}


@router.get("/predictions")
def my_predictions(sport: str = "msoc", user=User, conn=Conn):
    rows = conn.execute(
        """SELECT p.game_id, p.home, p.away, g.status, g.home_score, g.away_score
           FROM pickem_predictions p JOIN games g ON g.id = p.game_id
           WHERE p.user_id = ? AND g.sport = ? AND g.season = ?""", (user["id"], sport, current_season())).fetchall()
    out = {}
    for r in rows:
        pts = points_for(r["home"], r["away"], r["home_score"], r["away_score"]) if r["status"] == "final" else None
        out[r["game_id"]] = {"home": r["home"], "away": r["away"], "points": pts}
    return out


# ── leaderboards & groups ────────────────────────────────────────────────────

@router.get("/leaderboard")
def leaderboard(sport: str = "msoc", scope: str = Query("season", pattern="^(season|week)$"),
                group: int | None = None, limit: int = Query(50, le=200), conn=Conn,
                x_user_id: str | None = Header(None)):
    where, params = "g.sport = ? AND g.season = ?", [sport, current_season()]
    if scope == "week":
        today = _now().date()
        monday = today - timedelta(days=today.weekday())
        where += " AND substr(g.start_time, 1, 10) >= ?"
        params.append(monday.isoformat())
    if group is not None:
        where += " AND p.user_id IN (SELECT user_id FROM pickem_group_members WHERE group_id = ?)"
        params.append(group)
    totals: dict[str, dict] = {}
    for r in _scored_rows(conn, where, tuple(params)):
        t = totals.setdefault(r["user_id"], {"user_id": r["user_id"], "nickname": r["nickname"], "points": 0,
                                             "exact": 0, "picks": 0})
        t["points"] += r["points"]
        t["exact"] += r["points"] == 3
        t["picks"] += 1
    ranked = sorted(totals.values(), key=lambda t: (-t["points"], -t["exact"], t["picks"], t["nickname"].lower()))
    for i, t in enumerate(ranked, 1):
        t["rank"] = i
    mine = next((t for t in ranked if t["user_id"] == x_user_id), None)
    return {"scope": scope, "rows": ranked[:limit], "me": mine}


class NewGroup(BaseModel):
    name: str = Field(..., min_length=3, max_length=30)


def _code() -> str:
    return "".join(secrets.choice(string.ascii_uppercase.replace("O", "").replace("I", "") + "23456789")
                   for _ in range(6))


@router.post("/groups")
def create_group(body: NewGroup, user=User, conn=Conn):
    if BLOCKED.search(body.name.replace(" ", "")):
        raise HTTPException(422, "Please choose a different group name")
    code = _code()
    cur = conn.execute("INSERT INTO pickem_groups (name, code, owner_id, created_at) VALUES (?, ?, ?, ?)",
                       (" ".join(body.name.split()), code, user["id"], _now().isoformat()))
    conn.execute("INSERT INTO pickem_group_members (group_id, user_id) VALUES (?, ?)", (cur.lastrowid, user["id"]))
    conn.commit()
    return {"id": cur.lastrowid, "name": body.name, "code": code}


class Join(BaseModel):
    code: str = Field(..., min_length=6, max_length=6)


@router.post("/groups/join")
def join_group(body: Join, user=User, conn=Conn):
    group = conn.execute("SELECT * FROM pickem_groups WHERE code = ?", (body.code.upper(),)).fetchone()
    if not group:
        raise HTTPException(404, "No group with that code")
    conn.execute("INSERT OR IGNORE INTO pickem_group_members (group_id, user_id) VALUES (?, ?)", (group["id"], user["id"]))
    conn.commit()
    return {"id": group["id"], "name": group["name"], "code": group["code"]}


@router.get("/groups")
def my_groups(user=User, conn=Conn):
    rows = conn.execute(
        """SELECT g.id, g.name, g.code, (SELECT COUNT(*) FROM pickem_group_members m WHERE m.group_id = g.id) AS members
           FROM pickem_groups g JOIN pickem_group_members gm ON gm.group_id = g.id WHERE gm.user_id = ?
           ORDER BY g.name""", (user["id"],))
    return [dict(r) for r in rows]


@router.delete("/groups/{group_id}")
def leave_group(group_id: int, user=User, conn=Conn):
    conn.execute("DELETE FROM pickem_group_members WHERE group_id = ? AND user_id = ?", (group_id, user["id"]))
    conn.commit()
    return {"ok": True}


class Report(BaseModel):
    user_id: str
    reason: str | None = Field(None, max_length=200)


@router.post("/reports")
def report_user(body: Report, user=User, conn=Conn):
    """Flag an offensive nickname for review (App Store requirement for user-generated content)."""
    conn.execute("INSERT INTO pickem_reports (reporter_id, user_id, reason, created_at) VALUES (?, ?, ?, ?)",
                 (user["id"], body.user_id, body.reason, _now().isoformat()))
    conn.commit()
    return {"ok": True}
