"""Push notifications: kickoff, goals and full time for followed teams; goals by followed players.

Each device registers an Expo push token and what it follows. Every scheduler
tick, games that changed since they were last announced produce events, which
are sent through Expo's push service. Announced state is stored per game, so a
score is never announced twice and it does not matter whether it came from the
live feed or the conference calendar.
"""
import json
import logging
from datetime import datetime, timedelta, timezone

import requests

from . import pipeline
from .config import SPORTS, TEAMS
from .util import name_key

log = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
EVENT_TYPES = ("kickoff", "goal", "final")

SCHEMA = """
CREATE TABLE IF NOT EXISTS devices (
    token        TEXT PRIMARY KEY,
    prefs        TEXT NOT NULL DEFAULT '{"kickoff": true, "goal": true, "final": true}',
    created_at   TEXT NOT NULL,
    last_seen    TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS follows (
    token      TEXT NOT NULL REFERENCES devices(token) ON DELETE CASCADE,
    kind       TEXT NOT NULL,          -- team | player
    target_id  TEXT NOT NULL,          -- team id, or player id as text
    PRIMARY KEY (token, kind, target_id)
);
CREATE TABLE IF NOT EXISTS announced (
    game_id     TEXT PRIMARY KEY,
    status      TEXT NOT NULL,
    home_score  INTEGER,
    away_score  INTEGER,
    players_done INTEGER NOT NULL DEFAULT 0
);
"""


def init(conn) -> None:
    conn.executescript(SCHEMA)
    conn.commit()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


# ── device registration ──────────────────────────────────────────────────────

def register(conn, token: str, prefs: dict, teams: list[str], players: list[int]) -> None:
    clean_prefs = {k: bool(prefs.get(k, True)) for k in EVENT_TYPES}
    conn.execute(
        """INSERT INTO devices (token, prefs, created_at, last_seen) VALUES (?, ?, ?, ?)
           ON CONFLICT(token) DO UPDATE SET prefs = excluded.prefs, last_seen = excluded.last_seen""",
        (token, json.dumps(clean_prefs), _now(), _now()))
    conn.execute("DELETE FROM follows WHERE token = ?", (token,))
    for t in dict.fromkeys(teams):
        conn.execute("INSERT INTO follows (token, kind, target_id) VALUES (?, 'team', ?)", (token, t))
    for p in dict.fromkeys(players):
        conn.execute("INSERT INTO follows (token, kind, target_id) VALUES (?, 'player', ?)", (token, str(p)))
    conn.commit()


def unregister(conn, token: str) -> None:
    conn.execute("DELETE FROM follows WHERE token = ?", (token,))
    conn.execute("DELETE FROM devices WHERE token = ?", (token,))
    conn.commit()


# ── event detection ──────────────────────────────────────────────────────────

def _team_label(game: dict, side: str) -> str:
    tid = game[f"{side}_team_id"]
    return TEAMS[tid].name if tid in TEAMS else game[f"{side}_name"]


def _scoreline(g: dict) -> str:
    return f"{_team_label(g, 'home')} {g['home_score']}-{g['away_score']} {_team_label(g, 'away')}"


def _minute(g: dict) -> str:
    return f" ({g['clock_seconds'] // 60 + 1}')" if g.get("clock_seconds") is not None and g["status"] == "live" else ""


def detect(prev: dict | None, g: dict) -> list[dict]:
    """Events for a game that moved from `prev` (last announced state) to `g`."""
    sport = SPORTS[g["sport"]].short
    events = []
    teams = [t for t in (g["home_team_id"], g["away_team_id"]) if t]
    was = prev["status"] if prev else "scheduled"
    if g["status"] == "live" and was == "scheduled":
        events.append({"type": "kickoff", "teams": teams, "title": f"Kickoff · {sport} soccer",
                       "body": f"{_team_label(g, 'home')} vs {_team_label(g, 'away')} is underway"})
    old_home = (prev or {}).get("home_score") or 0
    old_away = (prev or {}).get("away_score") or 0
    for side, old in (("home", old_home), ("away", old_away)):
        new = g[f"{side}_score"] or 0
        if new > old and g["status"] in ("live", "final") and not (g["status"] == "final" and was == "scheduled"):
            events.append({"type": "goal", "teams": teams, "title": f"GOAL! {_team_label(g, side)}",
                           "body": _scoreline(g) + _minute(g)})
    if g["status"] == "final" and was != "final":
        note = f" · {g['result_note']}" if g.get("result_note") else ""
        events.append({"type": "final", "teams": teams, "title": f"Full time · {sport} soccer",
                       "body": _scoreline(g) + note})
    return events


def player_events(conn, g: dict) -> list[dict]:
    """After full time: goals and assists by followed players, from the box score."""
    details = pipeline.game_details(conn, g["id"])
    if not details or not details.get("goals"):
        return []
    tally: dict[tuple[str, str], dict] = {}
    for goal in details["goals"]:
        side = goal.get("side")
        if goal.get("scorer") and side:
            tally.setdefault((side, name_key(goal["scorer"])), {"name": goal["scorer"], "goals": 0, "assists": 0})["goals"] += 1
        for a in goal.get("assists") or []:
            if side:
                tally.setdefault((side, name_key(a)), {"name": a, "goals": 0, "assists": 0})["assists"] += 1
    events = []
    for (side, key), t in tally.items():
        team_id = g[f"{side}_team_id"]
        if not team_id:
            continue
        row = conn.execute("SELECT id FROM players WHERE team_id = ? AND sport = ? AND name_key = ?",
                           (team_id, g["sport"], key)).fetchone()
        if not row:
            continue
        parts = []
        if t["goals"]:
            parts.append({1: "scored", 2: "scored twice", 3: "scored a hat trick"}.get(t["goals"], f"scored {t['goals']}"))
        if t["assists"]:
            parts.append("had an assist" if t["assists"] == 1 else f"had {t['assists']} assists")
        events.append({"type": "player", "players": [row["id"]], "title": f"⚽ {t['name']}",
                       "body": f"{t['name']} {' and '.join(parts)} · {_scoreline(g)}"})
    return events


# ── delivery ─────────────────────────────────────────────────────────────────

def _recipients(conn, event: dict) -> list[str]:
    if event["type"] == "player":
        rows = conn.execute(
            f"""SELECT DISTINCT f.token, d.prefs FROM follows f JOIN devices d ON d.token = f.token
                WHERE f.kind = 'player' AND f.target_id IN ({','.join('?' * len(event['players']))})""",
            [str(p) for p in event["players"]])
        return [r["token"] for r in rows if json.loads(r["prefs"]).get("goal", True)]
    if not event["teams"]:
        return []
    rows = conn.execute(
        f"""SELECT DISTINCT f.token, d.prefs FROM follows f JOIN devices d ON d.token = f.token
            WHERE f.kind = 'team' AND f.target_id IN ({','.join('?' * len(event['teams']))})""", event["teams"])
    return [r["token"] for r in rows if json.loads(r["prefs"]).get(event["type"], True)]


def send(conn, messages: list[dict]) -> None:
    """Send through Expo in batches of 100; forget devices Expo says are gone."""
    for i in range(0, len(messages), 100):
        batch = messages[i:i + 100]
        try:
            resp = requests.post(EXPO_PUSH_URL, json=batch, timeout=15,
                                 headers={"Accept": "application/json", "Content-Type": "application/json"})
            tickets = resp.json().get("data", [])
        except (requests.RequestException, ValueError):
            log.exception("Push send failed")
            continue
        for msg, ticket in zip(batch, tickets):
            if ticket.get("status") == "error" and (ticket.get("details") or {}).get("error") == "DeviceNotRegistered":
                unregister(conn, msg["to"])


def process(conn, lookback: timedelta = timedelta(hours=12)) -> int:
    """Announce what changed in games that started recently. Returns notifications sent.

    Only recent games are considered, so a backfill or a late-posted old result
    never triggers alerts; the very first run just records the current state.
    """
    since = (datetime.now(timezone.utc) - lookback).strftime("%Y-%m-%dT%H:%M:%SZ")
    first_run = not conn.execute("SELECT 1 FROM announced LIMIT 1").fetchone()
    games = [dict(r) for r in conn.execute(
        "SELECT * FROM games WHERE start_utc >= ? AND status IN ('live', 'final')", (since,))]
    if first_run or not games or not conn.execute("SELECT 1 FROM follows LIMIT 1").fetchone():
        # Nobody to tell; still record state so nothing is announced late once someone follows.
        for g in games:
            _remember(conn, g, players_done=g["status"] == "final")
        conn.commit()
        return 0
    messages = []
    for g in games:
        prev = conn.execute("SELECT * FROM announced WHERE game_id = ?", (g["id"],)).fetchone()
        prev = dict(prev) if prev else None
        events = detect(prev, g)
        players_done = bool(prev and prev["players_done"])
        if g["status"] == "final" and not players_done:
            events += player_events(conn, g)
            players_done = True
        for e in events:
            for token in _recipients(conn, e):
                messages.append({"to": token, "title": e["title"], "body": e["body"], "sound": "default",
                                 "data": {"gameId": g["id"]}, "channelId": "scores"})
        _remember(conn, g, players_done)
    conn.commit()
    if messages:
        send(conn, messages)
        log.info("Sent %d notification(s)", len(messages))
    return len(messages)


def _remember(conn, g: dict, players_done: bool) -> None:
    conn.execute(
        """INSERT INTO announced (game_id, status, home_score, away_score, players_done) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(game_id) DO UPDATE SET status = excluded.status, home_score = excluded.home_score,
             away_score = excluded.away_score, players_done = excluded.players_done""",
        (g["id"], g["status"], g["home_score"], g["away_score"], int(players_done)))
