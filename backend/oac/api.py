"""HTTP API consumed by the mobile app."""
import logging
import os
import sqlite3
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Query
from pydantic import BaseModel, Field
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from . import bracket, db, insights, notify, pickem, pipeline
from .config import CONFERENCES, SPORTS, current_season
from .scheduler import Scheduler

LIVE_ESTIMATE = timedelta(hours=2, minutes=15)

SportId = Literal["msoc", "wsoc"]
ConferenceId = Literal["oac", "ncac", "hcac", "pac", "uaa"]


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Uvicorn only configures its own loggers; surface the scraper/scheduler logs too.
    logging.getLogger("oac").setLevel(logging.INFO)
    if not logging.getLogger("oac").handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
        logging.getLogger("oac").addHandler(handler)
    with db.session() as conn:
        db.init_db(conn)
    scheduler = None
    if os.environ.get("OAC_SCHEDULER", "1") != "0":
        scheduler = Scheduler()
        scheduler.start()
    yield
    if scheduler:
        scheduler.stop()


app = FastAPI(title="Ohio D3 Soccer API", version="3.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["*"])
app.add_middleware(GZipMiddleware, minimum_size=1024)
app.include_router(pickem.router)


def get_conn():
    conn = db.connect()
    try:
        yield conn
    finally:
        conn.close()


Conn = Depends(get_conn)


# ── shaping helpers ───────────────────────────────────────────────────────────

def _teams_by_id(conn) -> dict[str, dict]:
    return {r["id"]: dict(r) for r in conn.execute("SELECT * FROM teams")}


def team_ref(team: dict | None) -> dict | None:
    if not team:
        return None
    return {k: team.get(k) for k in ("id", "name", "full_name", "abbreviation", "color", "text_color", "logo_url")}


def conference_ref(conference_id: str | None) -> dict | None:
    c = CONFERENCES.get(conference_id or "")
    return {"id": c.id, "name": c.name, "short": c.short} if c else None


def _side(teams: dict, team_id: str | None, name: str, logo: str | None) -> dict:
    if team_id and team_id in teams:
        ref = team_ref(teams[team_id])
        ref["logo_url"] = ref["logo_url"] or logo
        return ref
    return {"id": None, "name": name, "full_name": name, "abbreviation": None, "color": None,
            "text_color": None, "logo_url": logo}


def _parse_utc(value: str | None) -> datetime | None:
    if not value:
        return None
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def shape_game(row: sqlite3.Row | dict, teams: dict, now: datetime | None = None) -> dict:
    g = dict(row)
    now = now or datetime.now(timezone.utc)
    status = g["status"]
    minute = None
    start = _parse_utc(g.get("start_utc"))
    if status == "live":
        if g.get("clock_seconds") is not None:
            minute = g["clock_seconds"] // 60 + 1
    elif status == "scheduled" and start and not g["time_tba"]:
        if start <= now < start + LIVE_ESTIMATE:
            status = "live"  # kicked off, but no live feed covers this game
        elif now >= start + LIVE_ESTIMATE:
            status = "awaiting_result"
    winner = None
    if g["home_score"] is not None and g["away_score"] is not None and status == "final":
        winner = "home" if g["home_score"] > g["away_score"] else "away" if g["away_score"] > g["home_score"] else None
    return {
        "id": g["id"],
        "sport": g["sport"],
        "season": g["season"],
        "conference": conference_ref(g["conference_id"]),
        "start_time": g["start_time"],
        "start_utc": g["start_utc"],
        "time_tba": bool(g["time_tba"]),
        "status": status,
        "minute": minute,
        "period": g.get("period"),
        "home": _side(teams, g["home_team_id"], g["home_name"], g["home_logo"]),
        "away": _side(teams, g["away_team_id"], g["away_name"], g["away_logo"]),
        "home_score": g["home_score"],
        "away_score": g["away_score"],
        "winner": winner,
        "result_note": g["result_note"],
        "neutral": bool(g["neutral"]),
        "location": g["location"],
        "is_conference": bool(g["is_conference"]),
        "is_postseason": bool(g["is_postseason"]),
        "is_exhibition": bool(g["is_exhibition"]),
        "tournament": g["tournament"],
        "links": {k: g[f"{k}_url"] for k in ("boxscore", "livestats", "recap", "video") if g.get(f"{k}_url")},
    }


def _result_for(game: dict, team_id: str) -> str | None:
    if game["status"] != "final" or game["home_score"] is None:
        return None
    ours, theirs = ((game["home_score"], game["away_score"]) if game["home"]["id"] == team_id
                    else (game["away_score"], game["home_score"]))
    return "W" if ours > theirs else "L" if ours < theirs else "D"


def _season_or_current(season: int | None) -> int:
    return season or current_season()


def _conference_of(conn, team_id: str, sport: str, season: int) -> str | None:
    row = conn.execute("SELECT conference_id FROM memberships WHERE team_id = ? AND sport = ? AND season = ?",
                       (team_id, sport, season)).fetchone()
    return row["conference_id"] if row else None


def _live_window(conn, sport: str | None = None) -> list[sqlite3.Row]:
    now = datetime.now(timezone.utc)
    sql = "SELECT * FROM games WHERE status IN ('live', 'scheduled') AND start_utc BETWEEN ? AND ?"
    params = [(now - LIVE_ESTIMATE).strftime("%Y-%m-%dT%H:%M:%SZ"), now.strftime("%Y-%m-%dT%H:%M:%SZ")]
    if sport:
        sql += " AND sport = ?"
        params.append(sport)
    return conn.execute(sql + " ORDER BY start_time", params).fetchall()


# ── meta ──────────────────────────────────────────────────────────────────────

@app.get("/health")
def health(conn=Conn):
    counts = {t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
              for t in ("games", "players", "player_stats", "standings")}
    return {"status": "ok", **counts}


@app.get("/meta")
def meta(conn=Conn):
    seasons = [r[0] for r in conn.execute("SELECT DISTINCT season FROM games ORDER BY season DESC")]
    teams = _teams_by_id(conn)
    live = [shape_game(r, teams) for r in _live_window(conn)]
    return {
        "current_season": current_season(),
        "seasons": seasons or [current_season()],
        "sports": [{"id": s.id, "name": s.name, "short": s.short} for s in SPORTS.values()],
        "conferences": [conference_ref(c) for c in CONFERENCES],
        "last_updated": db.get_meta(conn, "last_full_update"),
        "last_live_check": db.get_meta(conn, "last_live_check"),
        "live_count": sum(1 for g in live if g["status"] == "live"),
    }


# ── standings ─────────────────────────────────────────────────────────────────

def _form(games: list[dict], team_id: str, n: int = 5) -> list[str]:
    results = [r for g in games if (r := _result_for(g, team_id))]
    return results[-n:]


def _standings_table(conn, sport: str, conference: str, season: int, teams: dict) -> list[dict]:
    members = {r["team_id"] for r in conn.execute(
        "SELECT team_id FROM memberships WHERE season = ? AND sport = ? AND conference_id = ?",
        (season, sport, conference))}
    games = [shape_game(r, teams) for r in conn.execute(
        """SELECT * FROM games WHERE season = ? AND sport = ? AND is_exhibition = 0
             AND (home_team_id IN (SELECT team_id FROM memberships WHERE season = ? AND sport = ? AND conference_id = ?)
               OR away_team_id IN (SELECT team_id FROM memberships WHERE season = ? AND sport = ? AND conference_id = ?))
           ORDER BY start_time""", (season, sport, season, sport, conference, season, sport, conference))]
    conf_games = [g for g in games if g["is_conference"] and not g["is_postseason"]
                  and g["home"]["id"] in members and g["away"]["id"] in members]
    rows = [dict(r) for r in conn.execute(
        "SELECT * FROM standings WHERE season = ? AND sport = ? AND conference_id = ? ORDER BY rank",
        (season, sport, conference))]
    if rows and len(rows) < len(members):  # e.g. a page split into divisions; results give the whole league
        rows = []
    if season < current_season() and not conf_games and not any(
            (r["conf_wins"] or 0) + (r["conf_losses"] or 0) + (r["conf_ties"] or 0) for r in rows):
        return []  # that season had no conference play (several leagues cancelled 2020)
    if not rows:  # not posted yet (or not kept for that season): build the table from results
        rows = [{"team_id": t, "rank": None, "conf_wins": 0, "conf_losses": 0, "conf_ties": 0, "points": 0,
                 "overall_wins": None, "overall_losses": None, "overall_ties": None} for t in members]
        for r in rows:
            for g in conf_games:
                res = _result_for(g, r["team_id"]) if r["team_id"] in (g["home"]["id"], g["away"]["id"]) else None
                if res:
                    r["conf_wins" if res == "W" else "conf_losses" if res == "L" else "conf_ties"] += 1
            r["points"] = r["conf_wins"] * 3 + r["conf_ties"]
    table = []
    for r in rows:
        tid = r["team_id"]
        mine = [g for g in conf_games if tid in (g["home"]["id"], g["away"]["id"]) and g["status"] == "final"]
        gf = sum((g["home_score"] if g["home"]["id"] == tid else g["away_score"]) or 0 for g in mine)
        ga = sum((g["away_score"] if g["home"]["id"] == tid else g["home_score"]) or 0 for g in mine)
        played = (r["conf_wins"] or 0) + (r["conf_losses"] or 0) + (r["conf_ties"] or 0)
        all_mine = [g for g in games if tid in (g["home"]["id"], g["away"]["id"])]
        table.append({
            "rank": r["rank"],
            "team": team_ref(teams.get(tid)),
            "played": played,
            "wins": r["conf_wins"], "losses": r["conf_losses"], "ties": r["conf_ties"],
            "points": r["points"],
            "goals_for": gf, "goals_against": ga, "goal_diff": gf - ga,
            "overall": {"wins": r["overall_wins"], "losses": r["overall_losses"], "ties": r["overall_ties"]},
            "form": _form(all_mine, tid),
        })
    if any(t["rank"] is None for t in table):
        table.sort(key=lambda t: (-(t["points"] or 0), -t["goal_diff"], -t["goals_for"], t["team"]["name"]))
        for i, t in enumerate(table, 1):
            t["rank"] = i
    return table


@app.get("/standings")
def get_standings(sport: SportId = "msoc", conference: ConferenceId = "oac", season: int | None = None, conn=Conn):
    season = _season_or_current(season)
    teams = _teams_by_id(conn)
    table = _standings_table(conn, sport, conference, season, teams)
    spots = _bracket(conn, sport, conference, season, table, teams, shootouts={})["size"]
    return {"season": season, "sport": sport, "conference": conference_ref(conference),
            "table": table, "tournament_spots": spots}


# ── postseason ────────────────────────────────────────────────────────────────

def _postseason_games(conn, sport: str, conference: str, season: int, teams: dict) -> tuple[list[dict], list[dict]]:
    """(conference tournament games, NCAA games involving the conference's teams)."""
    tournament = [shape_game(r, teams) for r in conn.execute(
        """SELECT * FROM games WHERE season = ? AND sport = ? AND is_postseason = 1 AND conference_id = ?
           ORDER BY start_time""", (season, sport, conference))]
    ncaa = [shape_game(r, teams) for r in conn.execute(
        """SELECT * FROM games WHERE season = ? AND sport = ? AND is_postseason = 1 AND conference_id IS NULL
             AND (home_team_id IN (SELECT team_id FROM memberships WHERE season = ? AND sport = ? AND conference_id = ?)
               OR away_team_id IN (SELECT team_id FROM memberships WHERE season = ? AND sport = ? AND conference_id = ?))
           ORDER BY start_time""", (season, sport, season, sport, conference, season, sport, conference))]
    return tournament, ncaa


def _bracket(conn, sport: str, conference: str, season: int, table: list[dict], teams: dict, shootouts: dict) -> dict:
    games, _ = _postseason_games(conn, sport, conference, season, teams)
    is_current = season == current_season()
    # Posted-but-unfilled dates only matter for the season in progress.
    dates = [r["day"] for r in conn.execute(
        """SELECT day FROM postseason_dates WHERE season = ? AND sport = ? AND conference_id = ?
           AND competition = 'conference'""", (season, sport, conference))] if is_current else []
    return bracket.build(games, table, dates, shootouts, projected_ok=is_current and bool(table))


@app.get("/bracket")
def get_bracket(sport: SportId = "msoc", conference: ConferenceId = "oac", season: int | None = None, conn=Conn):
    season = _season_or_current(season)
    teams = _teams_by_id(conn)
    games, ncaa = _postseason_games(conn, sport, conference, season, teams)
    shootouts = {}
    for g in games:  # drawn knockout games are decided on penalties; the box score has the tally
        if g["status"] == "final" and g["home_score"] == g["away_score"]:
            details = pipeline.game_details(conn, g["id"])
            if details and details.get("shootout"):
                shootouts[g["id"]] = details["shootout"]
    table = _standings_table(conn, sport, conference, season, teams)
    result = _bracket(conn, sport, conference, season, table, teams, shootouts)
    ncaa_dates = [dict(r) for r in conn.execute(
        """SELECT DISTINCT day, label FROM postseason_dates WHERE season = ? AND sport = ? AND competition = 'ncaa'
           ORDER BY day""", (season, sport))] if season == current_season() else []
    return {"season": season, "sport": sport, "conference": conference_ref(conference), **result,
            "ncaa": ncaa, "ncaa_dates": ncaa_dates}


# ── games ─────────────────────────────────────────────────────────────────────

@app.get("/games")
def list_games(
    sport: SportId | None = None,
    season: int | None = None,
    team: str | None = None,
    conference: ConferenceId | None = None,
    day: date | None = Query(None, alias="date"),
    start: date | None = None,
    end: date | None = None,
    conference_only: bool = False,
    include_exhibitions: bool = False,
    conn=Conn,
):
    clauses, params = [], []
    if sport:
        clauses.append("sport = ?")
        params.append(sport)
    if season is not None or (day is None and start is None and end is None):
        clauses.append("season = ?")
        params.append(_season_or_current(season))
    if team:
        clauses.append("(home_team_id = ? OR away_team_id = ?)")
        params += [team, team]
    if conference:
        clauses.append("""(conference_id = ? OR home_team_id IN (SELECT team_id FROM memberships m
                           WHERE m.season = games.season AND m.sport = games.sport AND m.conference_id = ?)
                           OR away_team_id IN (SELECT team_id FROM memberships m
                           WHERE m.season = games.season AND m.sport = games.sport AND m.conference_id = ?))""")
        params += [conference, conference, conference]
    if day:
        clauses.append("substr(start_time, 1, 10) = ?")
        params.append(day.isoformat())
    if start:
        clauses.append("substr(start_time, 1, 10) >= ?")
        params.append(start.isoformat())
    if end:
        clauses.append("substr(start_time, 1, 10) <= ?")
        params.append(end.isoformat())
    if conference_only:
        clauses.append("is_conference = 1")
    if not include_exhibitions:
        clauses.append("is_exhibition = 0")
    where = " AND ".join(clauses) or "1=1"
    teams = _teams_by_id(conn)
    rows = conn.execute(f"SELECT * FROM games WHERE {where} ORDER BY start_time, id", params).fetchall()
    return [shape_game(r, teams) for r in rows]


@app.get("/games/dates")
def game_dates(sport: SportId | None = None, season: int | None = None, conn=Conn):
    """Days with at least one game, for the date strip on the matches screen."""
    season = _season_or_current(season)
    sql = """SELECT substr(start_time, 1, 10) AS day, COUNT(*) AS games FROM games
             WHERE season = ? AND is_exhibition = 0"""
    params: list = [season]
    if sport:
        sql += " AND sport = ?"
        params.append(sport)
    return [dict(r) for r in conn.execute(sql + " GROUP BY day ORDER BY day", params)]


@app.get("/games/live")
def live_games(sport: SportId | None = None, conn=Conn):
    teams = _teams_by_id(conn)
    return [g for g in (shape_game(r, teams) for r in _live_window(conn, sport)) if g["status"] == "live"]


@app.get("/games/{game_id}")
def get_game(game_id: str, conn=Conn):
    row = conn.execute("SELECT * FROM games WHERE id = ?", (game_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Game not found")
    teams = _teams_by_id(conn)
    game = shape_game(row, teams)
    details = pipeline.game_details(conn, game_id) if game["status"] in ("final", "live", "awaiting_result") else None

    h2h = []
    if row["home_team_id"] and row["away_team_id"]:
        h2h = [shape_game(r, teams) for r in conn.execute(
            """SELECT * FROM games WHERE id != ? AND sport = ? AND status = 'final' AND
                 ((home_team_id = ? AND away_team_id = ?) OR (home_team_id = ? AND away_team_id = ?))
               ORDER BY start_time DESC LIMIT 6""",
            (game_id, row["sport"], row["home_team_id"], row["away_team_id"], row["away_team_id"],
             row["home_team_id"]))]
    return {**game, "details": details, "head_to_head": h2h}


# ── teams ─────────────────────────────────────────────────────────────────────

@app.get("/teams")
def list_teams(sport: SportId = "msoc", season: int | None = None, conference: ConferenceId | None = None,
               conn=Conn):
    """Teams that played in a covered conference that season, with their conference."""
    season = _season_or_current(season)
    sql = """SELECT t.*, m.conference_id FROM teams t JOIN memberships m ON m.team_id = t.id
             WHERE m.season = ? AND m.sport = ?"""
    params: list = [season, sport]
    if conference:
        sql += " AND m.conference_id = ?"
        params.append(conference)
    return [team_ref(dict(r)) | {"conference": conference_ref(r["conference_id"])}
            for r in conn.execute(sql + " ORDER BY t.name", params)]


def _team_or_404(conn, team_id: str) -> dict:
    row = conn.execute("SELECT * FROM teams WHERE id = ?", (team_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Team not found")
    return dict(row)


def _record(games: list[dict], team_id: str) -> dict:
    rec = {"wins": 0, "losses": 0, "ties": 0, "goals_for": 0, "goals_against": 0, "clean_sheets": 0}
    for g in games:
        res = _result_for(g, team_id)
        if not res:
            continue
        home = g["home"]["id"] == team_id
        gf, ga = (g["home_score"], g["away_score"]) if home else (g["away_score"], g["home_score"])
        rec["wins" if res == "W" else "losses" if res == "L" else "ties"] += 1
        rec["goals_for"] += gf
        rec["goals_against"] += ga
        rec["clean_sheets"] += int(ga == 0)
    rec["played"] = rec["wins"] + rec["losses"] + rec["ties"]
    return rec


def _player_rows(conn, team_id: str, sport: str, season: int) -> list[dict]:
    rows = conn.execute(
        """SELECT p.id, p.name, s.jersey, s.position, s.class_year, s.height, s.hometown, s.photo_url, s.on_roster,
                  st.games_played, st.games_started, st.minutes, st.goals, st.assists, st.points, st.shots,
                  st.shots_on_goal, st.yellow_cards, st.red_cards, st.game_winners,
                  k.games_played AS gk_games_played, k.minutes AS gk_minutes, k.goals_against, k.saves,
                  k.shutouts, k.wins AS gk_wins, k.losses AS gk_losses, k.ties AS gk_ties
           FROM player_seasons s
           JOIN players p ON p.id = s.player_id
           LEFT JOIN player_stats st ON st.player_id = s.player_id AND st.season = s.season
           LEFT JOIN keeper_stats k ON k.player_id = s.player_id AND k.season = s.season
           WHERE s.team_id = ? AND p.sport = ? AND s.season = ?""", (team_id, sport, season))
    out = []
    for r in rows:
        d = dict(r)
        d["is_keeper"] = (d["position"] or "").upper() in ("GK", "G") or d["gk_minutes"] is not None
        out.append(d)
    return out


def _team_games(conn, team_id: str, sport: str, season: int, teams: dict) -> list[dict]:
    return [shape_game(r, teams) for r in conn.execute(
        """SELECT * FROM games WHERE season = ? AND sport = ? AND (home_team_id = ? OR away_team_id = ?)
           AND is_exhibition = 0 ORDER BY start_time""", (season, sport, team_id, team_id))]


@app.get("/teams/{team_id}")
def get_team(team_id: str, sport: SportId = "msoc", season: int | None = None, conn=Conn):
    team = _team_or_404(conn, team_id)
    seasons = [r[0] for r in conn.execute(
        """SELECT DISTINCT season FROM memberships WHERE team_id = ? AND sport = ? ORDER BY season DESC""",
        (team_id, sport))]
    season = season or (seasons[0] if seasons else current_season())
    teams = _teams_by_id(conn)
    games = _team_games(conn, team_id, sport, season, teams)
    conference = _conference_of(conn, team_id, sport, season)
    standing = conn.execute("SELECT * FROM standings WHERE season = ? AND sport = ? AND team_id = ?",
                            (season, sport, team_id)).fetchone()
    if not standing and conference:  # not posted: use the table built from results
        row = next((r for r in _standings_table(conn, sport, conference, season, teams)
                    if r["team"]["id"] == team_id), None)
        standing = {"rank": row["rank"], "points": row["points"], "conf_wins": row["wins"],
                    "conf_losses": row["losses"], "conf_ties": row["ties"]} if row else None
    stats = conn.execute("SELECT * FROM team_stats WHERE season = ? AND sport = ? AND team_id = ?",
                         (season, sport, team_id)).fetchone()

    players = [p for p in _player_rows(conn, team_id, sport, season) if p["games_played"]]

    def top(key, n=3):
        ranked = sorted((p for p in players if p.get(key)), key=lambda p: (-p[key], p["name"]))[:n]
        return [{"id": p["id"], "name": p["name"], "photo_url": p["photo_url"], "value": p[key]} for p in ranked]

    upcoming = [g for g in games if g["status"] in ("scheduled", "live")]
    played = [g for g in games if g["status"] == "final"]
    return {
        "team": team_ref(team) | {"location": team["location"], "site": team["site"]},
        "sport": sport,
        "season": season,
        "seasons": seasons,
        "conference": conference_ref(conference),
        "standing": dict(standing) if standing else None,
        "record": {
            "overall": _record(games, team_id),
            "conference": _record([g for g in games if g["is_conference"] and not g["is_postseason"]], team_id),
            "home": _record([g for g in games if g["home"]["id"] == team_id and not g["neutral"]], team_id),
            "away": _record([g for g in games if g["away"]["id"] == team_id], team_id),
        },
        "form": _form(games, team_id),
        "next_game": upcoming[0] if upcoming else None,
        "last_game": played[-1] if played else None,
        "stats": dict(stats) if stats else None,
        "leaders": {"goals": top("goals"), "assists": top("assists"), "points": top("points")},
    }


@app.get("/teams/{team_id}/games")
def team_games(team_id: str, sport: SportId = "msoc", season: int | None = None, conn=Conn):
    _team_or_404(conn, team_id)
    return _team_games(conn, team_id, sport, _season_or_current(season), _teams_by_id(conn))


@app.get("/teams/{team_id}/squad")
def team_squad(team_id: str, sport: SportId = "msoc", season: int | None = None, conn=Conn):
    _team_or_404(conn, team_id)
    season = _season_or_current(season)
    players = _player_rows(conn, team_id, sport, season)
    players.sort(key=lambda p: (int(p["jersey"]) if (p["jersey"] or "").isdigit() else 999, p["name"]))
    return {"season": season, "players": players}


@app.get("/teams/{team_id}/history")
def team_history(team_id: str, sport: SportId = "msoc", conn=Conn):
    team = _team_or_404(conn, team_id)
    teams = _teams_by_id(conn)
    seasons = []
    for m in conn.execute("SELECT season, conference_id FROM memberships WHERE team_id = ? AND sport = ? "
                          "ORDER BY season DESC", (team_id, sport)).fetchall():
        season = m["season"]
        games = _team_games(conn, team_id, sport, season, teams)
        standing = conn.execute("SELECT rank, points FROM standings WHERE season = ? AND sport = ? AND team_id = ?",
                                (season, sport, team_id)).fetchone()
        scorer = conn.execute(
            """SELECT p.id, p.name, st.goals FROM player_stats st JOIN players p ON p.id = st.player_id
               WHERE st.team_id = ? AND p.sport = ? AND st.season = ? AND st.goals > 0
               ORDER BY st.goals DESC, st.assists DESC LIMIT 1""", (team_id, sport, season)).fetchone()
        seasons.append({
            "season": season,
            "conference": conference_ref(m["conference_id"]),
            "overall": _record(games, team_id),
            "conference_record": _record([g for g in games if g["is_conference"] and not g["is_postseason"]], team_id),
            "rank": standing["rank"] if standing else None,
            "points": standing["points"] if standing else None,
            "top_scorer": dict(scorer) if scorer else None,
        })
    return {"team": team_ref(team), "sport": sport, "seasons": seasons}


# ── players ───────────────────────────────────────────────────────────────────

FIELD_COLS = ("games_played", "games_started", "minutes", "goals", "assists", "points", "shots", "shots_on_goal",
              "yellow_cards", "red_cards", "game_winners", "pk_goals", "pk_attempts")
KEEPER_COLS = ("games_played", "games_started", "minutes", "goals_against", "saves", "shots_faced", "wins",
               "losses", "ties", "shutouts")


def keeper_rates(k: dict) -> dict:
    ga, sv, mins = k.get("goals_against"), k.get("saves"), k.get("minutes")
    k["save_pct"] = round(sv / (sv + ga), 3) if sv is not None and ga is not None and sv + ga else None
    k["gaa"] = round(ga * 90 / mins, 2) if ga is not None and mins else None
    return k


@app.get("/players/search")
def search_players(q: str = Query(..., min_length=2), sport: SportId | None = None,
                   limit: int = Query(25, le=100), conn=Conn):
    teams = _teams_by_id(conn)
    sql = """SELECT p.id, p.name, p.team_id, p.sport, MAX(s.season) AS last_season, MIN(s.season) AS first_season,
                    (SELECT position FROM player_seasons WHERE player_id = p.id AND position IS NOT NULL
                     ORDER BY season DESC LIMIT 1) AS position,
                    (SELECT photo_url FROM player_seasons WHERE player_id = p.id AND photo_url IS NOT NULL
                     ORDER BY season DESC LIMIT 1) AS photo_url
             FROM players p JOIN player_seasons s ON s.player_id = p.id WHERE p.name LIKE ?"""
    params: list = [f"%{q.strip()}%"]
    if sport:
        sql += " AND p.sport = ?"
        params.append(sport)
    rows = conn.execute(sql + " GROUP BY p.id ORDER BY last_season DESC, p.name LIMIT ?", (*params, limit))
    return [{**dict(r), "team": team_ref(teams.get(r["team_id"]))} for r in rows]


@app.get("/players/{player_id}")
def get_player(player_id: int, conn=Conn):
    player = conn.execute("SELECT * FROM players WHERE id = ?", (player_id,)).fetchone()
    if not player:
        raise HTTPException(404, "Player not found")
    teams = _teams_by_id(conn)
    seasons = []
    for s in conn.execute("SELECT * FROM player_seasons WHERE player_id = ? ORDER BY season DESC", (player_id,)):
        field = conn.execute("SELECT * FROM player_stats WHERE player_id = ? AND season = ?",
                             (player_id, s["season"])).fetchone()
        keeper = conn.execute("SELECT * FROM keeper_stats WHERE player_id = ? AND season = ?",
                              (player_id, s["season"])).fetchone()
        seasons.append({
            "season": s["season"],
            "team": team_ref(teams.get(s["team_id"])),
            "jersey": s["jersey"], "position": s["position"], "class_year": s["class_year"],
            "stats": {c: field[c] for c in FIELD_COLS} if field else None,
            "keeper": keeper_rates({c: keeper[c] for c in KEEPER_COLS}) if keeper else None,
        })
    bio_row = conn.execute(
        """SELECT * FROM player_seasons WHERE player_id = ? ORDER BY on_roster DESC, season DESC LIMIT 1""",
        (player_id,)).fetchone()
    photo = conn.execute(
        "SELECT photo_url FROM player_seasons WHERE player_id = ? AND photo_url IS NOT NULL ORDER BY season DESC",
        (player_id,)).fetchone()

    def career(cols, key):
        rows = [s[key] for s in seasons if s[key]]
        if not rows:
            return None
        return {c: sum(r[c] for r in rows if r.get(c) is not None) if any(r.get(c) is not None for r in rows)
                else None for c in cols}

    keeper_career = career(KEEPER_COLS, "keeper")
    is_keeper = any(s["keeper"] and (s["keeper"]["minutes"] or 0) > 0 for s in seasons) or \
        (bio_row and (bio_row["position"] or "").upper() in ("GK", "G"))
    return {
        "id": player["id"],
        "name": player["name"],
        "sport": player["sport"],
        "team": team_ref(teams.get(player["team_id"])),
        "is_keeper": bool(is_keeper),
        "bio": {k: bio_row[k] for k in ("jersey", "position", "class_year", "height", "weight", "hometown",
                                         "high_school", "bio_url")} | {"season": bio_row["season"]} if bio_row else None,
        "photo_url": photo["photo_url"] if photo else None,
        "seasons": seasons,
        "career": {"stats": career(FIELD_COLS, "stats"),
                   "keeper": keeper_rates(keeper_career) if keeper_career else None},
    }


# ── leaders ───────────────────────────────────────────────────────────────────

FieldStat = Literal["goals", "assists", "points", "shots", "shots_on_goal", "game_winners", "minutes", "yellow_cards",
                    "goals_per_90", "points_per_90"]
PER_90 = {"goals_per_90": "goals", "points_per_90": "points"}
KeeperStat = Literal["saves", "save_pct", "gaa", "shutouts", "wins"]


@app.get("/leaders")
def leaders(
    stat: FieldStat | KeeperStat = "goals",
    sport: SportId = "msoc",
    conference: ConferenceId | None = None,
    season: int | None = None,
    team: str | None = None,
    all_time: bool = False,
    best_seasons: bool = Query(False, description="rank individual seasons from every year (records)"),
    limit: int = Query(25, le=100),
    conn=Conn,
):
    teams = _teams_by_id(conn)
    season = _season_or_current(season)
    keeper = stat in ("saves", "save_pct", "gaa", "shutouts", "wins")
    table = "keeper_stats" if keeper else "player_stats"
    clauses, params = ["p.sport = ?"], [sport]
    if not all_time and not best_seasons:
        clauses.append("x.season = ?")
        params.append(season)
    if team:
        clauses.append("x.team_id = ?")
        params.append(team)
    if conference:  # the player's team was in this conference in the season the stats are from
        clauses.append("""EXISTS (SELECT 1 FROM memberships m WHERE m.team_id = x.team_id AND m.season = x.season
                          AND m.sport = p.sport AND m.conference_id = ?)""")
        params.append(conference)
    where = "WHERE " + " AND ".join(clauses)
    group = "GROUP BY x.player_id" if all_time else ""
    agg = (lambda c: f"SUM(x.{c})") if all_time else (lambda c: f"x.{c}")
    cols = KEEPER_COLS if keeper else FIELD_COLS
    select = ", ".join(f"{agg(c)} AS {c}" for c in cols)
    rows = conn.execute(
        f"""SELECT x.player_id, p.name, x.team_id, {'MIN(x.season)' if all_time else 'x.season'} AS season,
                   {'COUNT(*)' if all_time else '1'} AS seasons, {select}
            FROM {table} x JOIN players p ON p.id = x.player_id {where} {group}""", params).fetchall()
    photos = {r["player_id"]: r["photo_url"] for r in conn.execute(
        """SELECT s.player_id, s.photo_url FROM player_seasons s JOIN players p ON p.id = s.player_id
           WHERE s.photo_url IS NOT NULL AND p.sport = ? ORDER BY s.season""", (sport,))}

    out = []
    for r in rows:
        d = dict(r)
        if keeper:
            keeper_rates(d)
            # Rate stats need a meaningful sample: at least five full matches in goal.
            if stat in ("save_pct", "gaa") and (d["minutes"] or 0) < 450:
                continue
        if stat in PER_90:
            # Only meaningful over a real sample, and Presto schools don't publish minutes.
            if (d["minutes"] or 0) < 450:
                continue
            d[stat] = round((d[PER_90[stat]] or 0) * 90 / d["minutes"], 2)
        value = d.get(stat)
        if value is None or (value == 0 and stat not in ("gaa",)):
            continue
        out.append({"player": {"id": d["player_id"], "name": d["name"], "photo_url": photos.get(d["player_id"])},
                    "team": team_ref(teams.get(d["team_id"])), "season": d["season"], "seasons": d["seasons"],
                    "value": value, "games_played": d.get("games_played"),
                    "stats": {c: d.get(c) for c in cols} | ({"save_pct": d["save_pct"], "gaa": d["gaa"]} if keeper else {})})
    if stat == "gaa":  # lower is better
        out.sort(key=lambda x: (x["value"], -(x["games_played"] or 0)))
    else:
        out.sort(key=lambda x: (-x["value"], x["games_played"] or 0))
    return {"stat": stat, "sport": sport, "season": None if all_time or best_seasons else season,
            "all_time": all_time, "best_seasons": best_seasons, "leaders": out[:limit]}


# ── insights ──────────────────────────────────────────────────────────────────

@app.get("/team-of-week")
def get_team_of_week(sport: SportId = "msoc", conference: ConferenceId = "oac",
                     week: date | None = Query(None, description="any day in the week"), conn=Conn):
    start = insights.week_bounds(week)[0] if week else insights.latest_week(conn, sport)
    if not start:
        return {"week_start": None, "lines": {}, "player_of_the_week": None}
    result = insights.team_of_week(conn, sport, conference, start)
    teams = _teams_by_id(conn)
    for line in result["lines"].values():
        for c in line:
            c["team"] = team_ref(teams.get(c.pop("team_id")))
    if result["player_of_the_week"]:
        potw = result["player_of_the_week"]
        potw["team"] = potw.get("team") or team_ref(teams.get(potw.pop("team_id", None)))
    return result


@app.get("/awards")
def get_awards(sport: SportId = "msoc", conference: ConferenceId = "oac", season: int | None = None, conn=Conn):
    season = _season_or_current(season)
    teams = _teams_by_id(conn)
    races = insights.award_races(conn, sport, conference, season)
    for rows in races.values():
        for r in rows:
            r["team"] = team_ref(teams.get(r.pop("team_id")))
    return {"season": season, "sport": sport, "conference": conference_ref(conference), **races}


@app.get("/records")
def get_records(sport: SportId = "msoc", conference: ConferenceId = "oac", conn=Conn):
    teams = _teams_by_id(conn)
    rec = insights.team_records(conn, sport, conference)
    games = {r["id"]: shape_game(r, teams) for r in conn.execute(
        f"SELECT * FROM games WHERE id IN ({','.join('?' * len(set(rec['biggest_wins'] + rec['highest_scoring'])))})",
        list(set(rec["biggest_wins"] + rec["highest_scoring"])))} if rec["biggest_wins"] else {}
    return {
        "sport": sport,
        "conference": conference_ref(conference),
        "biggest_wins": [games[i] for i in rec["biggest_wins"] if i in games],
        "highest_scoring": [games[i] for i in rec["highest_scoring"] if i in games],
        "best_seasons": [{**s, "team": team_ref(teams.get(s.pop("team_id")))} for s in rec["best_seasons"]],
    }


# ── notifications ─────────────────────────────────────────────────────────────

class DeviceRegistration(BaseModel):
    token: str = Field(..., min_length=10, max_length=200, pattern=r"^(Exponent|Expo)PushToken\[.+\]$")
    prefs: dict[str, bool] = {}
    teams: list[str] = Field(default_factory=list, max_length=50)
    players: list[int] = Field(default_factory=list, max_length=100)


@app.post("/devices")
def register_device(body: DeviceRegistration, conn=Conn):
    """Register (or update) a device's push token, alert preferences and follows."""
    known = {r["id"] for r in conn.execute("SELECT id FROM teams")}
    teams = [t for t in body.teams if t in known]
    notify.register(conn, body.token, body.prefs, teams, body.players)
    return {"ok": True, "teams": teams, "players": body.players}


@app.delete("/devices/{token}")
def unregister_device(token: str, conn=Conn):
    notify.unregister(conn, token)
    return {"ok": True}
