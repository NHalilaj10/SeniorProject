"""Glue between the scrapers and the database."""
import json
import logging
from datetime import datetime, timedelta, timezone

from . import db
from .config import CONFERENCES, SPORTS, TEAMS, all_seasons, current_season
from .scrape import boxscore, calendar, live, presto, sidearm, standings
from .util import fetch, name_key

log = logging.getLogger(__name__)

LIVE_WINDOW_BEFORE = timedelta(minutes=20)
LIVE_WINDOW_AFTER = timedelta(hours=3)


def _now() -> datetime:
    return datetime.now(timezone.utc)


# ── team rosters & stats ──────────────────────────────────────────────────────

def _player_id(conn, team_id: str, sport: str, name: str) -> int:
    key = name_key(name)
    row = conn.execute("SELECT id FROM players WHERE team_id = ? AND sport = ? AND name_key = ?",
                       (team_id, sport, key)).fetchone()
    if row:
        return row["id"]
    cur = conn.execute("INSERT INTO players (team_id, sport, name, name_key) VALUES (?, ?, ?, ?)",
                       (team_id, sport, name, key))
    return cur.lastrowid


def save_team_season(conn, team_id: str, sport: str, season: int, data: dict) -> None:
    mine = "player_id IN (SELECT id FROM players WHERE team_id = ? AND sport = ?) AND season = ?"
    for table in ("player_stats", "keeper_stats", "player_seasons"):
        conn.execute(f"DELETE FROM {table} WHERE {mine}", (team_id, sport, season))

    by_ext: dict[str, int] = {}
    by_key: dict[str, int] = {}
    by_jersey_last: dict[tuple, int] = {}
    roster_ids: set[int] = set()

    for p in data["roster"]:
        pid = _player_id(conn, team_id, sport, p["name"])
        if pid in roster_ids:
            continue
        roster_ids.add(pid)
        if p.get("ext_id"):
            by_ext[p["ext_id"]] = pid
        by_key[name_key(p["name"])] = pid
        if p.get("jersey"):
            by_jersey_last[(p["jersey"].lstrip("0") or "0", p["name"].split()[-1].lower())] = pid
        conn.execute(
            """INSERT INTO player_seasons (player_id, season, team_id, jersey, position, class_year, height, weight,
                   hometown, high_school, photo_url, bio_url, on_roster)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)""",
            (pid, season, team_id, p.get("jersey"), p.get("position"), p.get("class_year"), p.get("height"),
             p.get("weight"), p.get("hometown"), p.get("high_school"), p.get("photo_url"), p.get("bio_url")),
        )

    def resolve(row: dict) -> int:
        if row.get("ext_id") and row["ext_id"] in by_ext:
            return by_ext[row["ext_id"]]
        key = name_key(row["name"])
        if key in by_key:
            return by_key[key]
        if row.get("jersey"):
            jk = (row["jersey"].lstrip("0") or "0", row["name"].split()[-1].lower())
            if jk in by_jersey_last:
                return by_jersey_last[jk]
        pid = _player_id(conn, team_id, sport, row["name"])
        by_key[key] = pid
        if pid not in roster_ids:
            roster_ids.add(pid)
            conn.execute(
                """INSERT OR IGNORE INTO player_seasons (player_id, season, team_id, jersey, on_roster)
                   VALUES (?, ?, ?, ?, 0)""", (pid, season, team_id, row.get("jersey")))
        return pid

    for r in data["field"]:
        pid = resolve(r)
        conn.execute(
            """INSERT OR REPLACE INTO player_stats (player_id, season, team_id, games_played, games_started, minutes,
                   goals, assists, points, shots, shots_on_goal, yellow_cards, red_cards, game_winners,
                   pk_goals, pk_attempts)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (pid, season, team_id, r["games_played"], r["games_started"], r["minutes"], r["goals"], r["assists"],
             r["points"], r["shots"], r["shots_on_goal"], r["yellow_cards"], r["red_cards"], r["game_winners"],
             r["pk_goals"], r["pk_attempts"]),
        )
        if r.get("jersey"):
            conn.execute("UPDATE player_seasons SET jersey = COALESCE(jersey, ?) WHERE player_id = ? AND season = ?",
                         (r["jersey"], pid, season))

    for k in data["keepers"]:
        pid = resolve(k)
        conn.execute(
            """INSERT OR REPLACE INTO keeper_stats (player_id, season, team_id, games_played, games_started, minutes,
                   goals_against, saves, shots_faced, wins, losses, ties, shutouts)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (pid, season, team_id, k["games_played"], k["games_started"], k["minutes"], k["goals_against"],
             k["saves"], k["shots_faced"], k["wins"], k["losses"], k["ties"], k["shutouts"]),
        )
        conn.execute("UPDATE player_seasons SET position = COALESCE(position, 'GK') WHERE player_id = ? AND season = ?",
                     (pid, season))

    t = data["team"]
    conn.execute(
        """INSERT OR REPLACE INTO team_stats (season, sport, team_id, shots, shots_against, shots_on_goal,
               shots_on_goal_against, corners, corners_against, fouls, fouls_against, yellow_cards, red_cards,
               saves, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (season, sport, team_id, t.get("shots"), t.get("shots_against"), t.get("shots_on_goal"),
         t.get("shots_on_goal_against"), t.get("corners"), t.get("corners_against"), t.get("fouls"),
         t.get("fouls_against"), t.get("yellow_cards"), t.get("red_cards"), t.get("saves"), _now().isoformat()),
    )
    conn.commit()


def refresh_team_data(conn, season: int, sport: str, team_ids: list[str] | None = None) -> None:
    """Rosters and stats for every team that played in a covered conference that season."""
    members = [r["team_id"] for r in conn.execute(
        "SELECT team_id FROM memberships WHERE season = ? AND sport = ? ORDER BY team_id", (season, sport))]
    for team_id in members:
        if team_ids and team_id not in team_ids:
            continue
        team = TEAMS.get(team_id)
        platform, _ = team.platform(sport) if team else (None, None)
        if not platform:
            continue
        try:
            data = (presto if platform == "presto" else sidearm).scrape(team, sport, season)
            if not data:
                continue
            save_team_season(conn, team.id, sport, season, data)
            log.info("%s %s %s: %d roster, %d field, %d keepers", team.name, sport, season,
                     len(data["roster"]), len(data["field"]), len(data["keepers"]))
        except Exception:
            log.exception("Failed to refresh %s %s %s", team.name, sport, season)


# ── schedule, standings, live ────────────────────────────────────────────────

def refresh_schedule(conn, season: int, sport: str) -> None:
    for conf in CONFERENCES.values():
        try:
            calendar.refresh(conn, conf, sport, season)
        except Exception:
            log.exception("Failed to refresh %s %s schedule %s", conf.short, sport, season)


def refresh_standings(conn, season: int, sport: str, ids: dict | None = None) -> None:
    """ids: optional {conference id: {season: standings page id}} cache."""
    for conf in CONFERENCES.values():
        try:
            standings.refresh(conn, conf, sport, season, (ids or {}).get(conf.id))
        except Exception:
            log.exception("Failed to refresh %s %s standings %s", conf.short, sport, season)


def games_in_live_window(conn) -> list[dict]:
    now = _now()
    lo = (now - LIVE_WINDOW_AFTER).strftime("%Y-%m-%dT%H:%M:%SZ")
    hi = (now + LIVE_WINDOW_BEFORE).strftime("%Y-%m-%dT%H:%M:%SZ")
    rows = conn.execute(
        """SELECT * FROM games WHERE start_utc BETWEEN ? AND ? AND status IN ('scheduled', 'live')
           AND time_tba = 0""", (lo, hi)).fetchall()
    return [dict(r) for r in rows]


def refresh_live(conn) -> list[dict]:
    """Poll live feeds for games in progress. Returns [(game, update)] for games whose score changed."""
    games = games_in_live_window(conn)
    feeds: dict[tuple, dict | None] = {}
    changes = []
    for g in games:
        keys = [TEAMS[t].live_key for t in (g["home_team_id"], g["away_team_id"])
                if t and t in TEAMS and TEAMS[t].live_key]
        for key in keys:
            if (key, g["sport"]) not in feeds:
                try:
                    feeds[(key, g["sport"])] = live.fetch_feed(key, g["sport"])
                except Exception:
                    feeds[(key, g["sport"])] = None
            feed = feeds[(key, g["sport"])]
            update = live.match(feed, g) if feed else None
            if update:
                conn.execute(
                    """UPDATE games SET status = ?, home_score = ?, away_score = ?, period = ?, clock_seconds = ?,
                           updated_at = ? WHERE id = ?""",
                    (update["status"], update["home_score"], update["away_score"], update["period"],
                     update["clock_seconds"], _now().isoformat(), g["id"]))
                if (update["status"], update["home_score"], update["away_score"]) != \
                        (g["status"], g["home_score"], g["away_score"]):
                    changes.append({"game": g, "update": update})
                break
    conn.commit()
    return changes


# ── match details ─────────────────────────────────────────────────────────────

def game_details(conn, game_id: str, max_age: timedelta = timedelta(minutes=2)) -> dict | None:
    game = conn.execute("SELECT * FROM games WHERE id = ?", (game_id,)).fetchone()
    if not game or not game["boxscore_url"] or "boxscore" not in game["boxscore_url"].lower():
        return None
    cached = conn.execute("SELECT * FROM game_details WHERE game_id = ?", (game_id,)).fetchone()
    # Payloads cached before shootouts were parsed lack that key; refetch those once.
    fresh = cached and "shootout" in json.loads(cached["payload"])
    if fresh and (cached["is_final"] or _now() - datetime.fromisoformat(cached["fetched_at"]) < max_age):
        return json.loads(cached["payload"])
    try:
        resp = fetch(game["boxscore_url"], retries=2)
        payload = boxscore.parse(resp.text, game["home_name"], game["away_name"]) if resp.status_code == 200 else None
    except Exception:
        log.exception("Box score fetch failed for game %s", game_id)
        payload = None
    if payload is None:
        return json.loads(cached["payload"]) if cached else None
    conn.execute(
        """INSERT OR REPLACE INTO game_details (game_id, payload, is_final, fetched_at) VALUES (?, ?, ?, ?)""",
        (game_id, json.dumps(payload), int(game["status"] == "final"), _now().isoformat()))
    conn.commit()
    return payload


# ── jobs ─────────────────────────────────────────────────────────────────────

def update_current(conn, include_rosters: bool = True) -> None:
    season = current_season()
    for sport in SPORTS:
        refresh_schedule(conn, season, sport)
        refresh_standings(conn, season, sport)
        if include_rosters:
            refresh_team_data(conn, season, sport)
    db.set_meta(conn, "last_full_update", _now().isoformat())
    conn.commit()


def backfill(conn, seasons: list[int] | None = None, sports: list[str] | None = None) -> None:
    for sport in sports or list(SPORTS):
        ids = {}
        for conf in CONFERENCES.values():
            try:
                ids[conf.id] = standings.discover_ids(conf, sport)
            except Exception:
                log.exception("Could not read %s %s standings list", conf.short, sport)
        for season in seasons or all_seasons():
            log.info("── %s %s ──", sport, season)
            refresh_schedule(conn, season, sport)
            refresh_standings(conn, season, sport, ids)
            refresh_team_data(conn, season, sport)
    db.set_meta(conn, "last_full_update", _now().isoformat())
    conn.commit()
