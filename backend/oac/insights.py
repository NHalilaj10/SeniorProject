"""Derived views: Team of the Week, award races and records.

All of these are computed from data the scrapers already store; box scores for
Team of the Week are fetched (and cached) through pipeline.game_details.
"""
from datetime import date, timedelta

from . import pipeline
from .config import current_season
from .util import display_name, name_key

FORMATION = {"GK": 1, "DEF": 4, "MID": 3, "FWD": 3}
BOX_POSITIONS = {"GK": "GK", "G": "GK", "DEF": "DEF", "D": "DEF", "B": "DEF", "MID": "MID", "M": "MID",
                 "FWD": "FWD", "F": "FWD", "FW": "FWD", "A": "FWD", "ST": "FWD"}


def _position(raw: str | None) -> str | None:
    token = (raw or "").upper().replace("/", " ").split()
    return BOX_POSITIONS.get(token[0]) if token else None


def week_bounds(day: date) -> tuple[date, date]:
    """Monday..Sunday containing `day`."""
    start = day - timedelta(days=day.weekday())
    return start, start + timedelta(days=6)


def team_of_week(conn, sport: str, conference: str, week_start: date) -> dict:
    week_end = week_start + timedelta(days=6)
    members = {r["team_id"] for r in conn.execute(
        "SELECT team_id FROM memberships WHERE sport = ? AND conference_id = ? AND season = ?",
        (sport, conference, current_season(week_start)))}
    games = [dict(r) for r in conn.execute(
        """SELECT * FROM games WHERE sport = ? AND status = 'final' AND is_exhibition = 0
           AND substr(start_time, 1, 10) BETWEEN ? AND ?""", (sport, week_start.isoformat(), week_end.isoformat()))]
    games = [g for g in games if g["home_team_id"] in members or g["away_team_id"] in members]

    candidates: dict[tuple, dict] = {}
    covered = 0
    for g in games:
        details = pipeline.game_details(conn, g["id"])
        if not details or not details.get("lineups"):
            continue
        covered += 1
        saves = {s: next((t[s] for t in details.get("team_stats", []) if t["label"].lower() == "saves"), None)
                 for s in ("home", "away")}
        for side, other in (("home", "away"), ("away", "home")):
            team_id = g[f"{side}_team_id"]
            if team_id not in members:
                continue
            ours, theirs = g[f"{side}_score"], g[f"{other}_score"]
            won, clean_sheet = ours > theirs, theirs == 0
            lineup = details["lineups"][side]
            for group in ("starters", "subs"):
                for p in lineup[group]:
                    if not p.get("name"):
                        continue
                    pos = _position(p.get("position"))
                    key = (team_id, name_key(p["name"]))
                    c = candidates.setdefault(key, {"name": display_name(p["name"]), "team_id": team_id, "pos": pos,
                                                    "goals": 0, "assists": 0, "sog": 0, "shots": 0, "games": 0,
                                                    "saves": 0, "clean_sheets": 0, "wins": 0, "rating": 0.0})
                    c["pos"] = c["pos"] or pos
                    c["games"] += 1
                    c["goals"] += p.get("goals") or 0
                    c["assists"] += p.get("assists") or 0
                    c["sog"] += p.get("shots_on_goal") or 0
                    c["shots"] += p.get("shots") or 0
                    if won:
                        c["wins"] += 1
                    is_keeper_start = pos == "GK" and group == "starters"
                    if is_keeper_start:
                        c["saves"] += saves[side] or 0
                    if clean_sheet and group == "starters" and pos in ("GK", "DEF"):
                        c["clean_sheets"] += 1

    # Fill in positions the box score left blank from the roster.
    for (team_id, key), c in candidates.items():
        if c["pos"]:
            continue
        row = conn.execute(
            """SELECT s.position FROM players p JOIN player_seasons s ON s.player_id = p.id
               WHERE p.team_id = ? AND p.sport = ? AND p.name_key = ? ORDER BY s.season DESC LIMIT 1""",
            (team_id, sport, key)).fetchone()
        c["pos"] = _position(row["position"]) if row else None

    for c in candidates.values():
        if c["pos"] == "GK":
            c["rating"] = 4 * c["clean_sheets"] + 0.6 * c["saves"] + c["wins"]
        else:
            c["rating"] = (5 * c["goals"] + 3 * c["assists"] + c["sog"] + 0.25 * c["shots"] + c["wins"]
                           + (2 * c["clean_sheets"] if c["pos"] == "DEF" else 0))

    ranked = sorted(candidates.values(), key=lambda c: -c["rating"])
    picked: dict[str, list[dict]] = {pos: [] for pos in FORMATION}
    for c in ranked:
        pos = c["pos"] if c["pos"] in FORMATION else None
        if pos and len(picked[pos]) < FORMATION[pos] and c["rating"] > 0:
            picked[pos].append(c)
    # Short on a line (unknown positions, few games)? Fill it with the best remaining outfield players.
    chosen = {id(c) for line in picked.values() for c in line}
    for pos in ("DEF", "MID", "FWD"):
        for c in ranked:
            if len(picked[pos]) >= FORMATION[pos]:
                break
            if id(c) not in chosen and c["pos"] != "GK" and c["rating"] > 0:
                picked[pos].append(c)
                chosen.add(id(c))

    def player_id(c):
        row = conn.execute("SELECT id FROM players WHERE team_id = ? AND sport = ? AND name_key = ?",
                           (c["team_id"], sport, name_key(c["name"]))).fetchone()
        return row["id"] if row else None

    lines = {pos: [{**c, "player_id": player_id(c), "rating": round(c["rating"], 1)} for c in picked[pos]]
             for pos in FORMATION}
    best = max((c for line in lines.values() for c in line), key=lambda c: c["rating"], default=None)
    return {"week_start": week_start.isoformat(), "week_end": week_end.isoformat(), "games": len(games),
            "games_with_box_scores": covered, "lines": lines, "player_of_the_week": best}


def latest_week(conn, sport: str) -> date | None:
    row = conn.execute("SELECT MAX(substr(start_time, 1, 10)) AS d FROM games WHERE sport = ? AND status = 'final'",
                       (sport,)).fetchone()
    return week_bounds(date.fromisoformat(row["d"]))[0] if row and row["d"] else None


def award_races(conn, sport: str, conference: str, season: int, limit: int = 10) -> dict:
    """Player, Goalkeeper and Rookie of the Year standings for a conference season."""
    params = (season, sport, conference)
    field = [dict(r) for r in conn.execute(
        """SELECT p.id, p.name, p.team_id, st.games_played, st.goals, st.assists, st.points, st.game_winners,
                  s.class_year, s.photo_url
           FROM player_stats st
           JOIN players p ON p.id = st.player_id
           JOIN memberships m ON m.team_id = st.team_id AND m.season = st.season AND m.sport = p.sport
           LEFT JOIN player_seasons s ON s.player_id = st.player_id AND s.season = st.season
           WHERE st.season = ? AND p.sport = ? AND m.conference_id = ? AND st.games_played > 0""", params)]
    for r in field:
        r["score"] = round((r["goals"] or 0) * 2 + (r["assists"] or 0) + 0.5 * (r["game_winners"] or 0), 1)

    keepers = [dict(r) for r in conn.execute(
        """SELECT p.id, p.name, p.team_id, k.games_played, k.minutes, k.goals_against, k.saves, k.shutouts, k.wins,
                  s.class_year, s.photo_url
           FROM keeper_stats k
           JOIN players p ON p.id = k.player_id
           JOIN memberships m ON m.team_id = k.team_id AND m.season = k.season AND m.sport = p.sport
           LEFT JOIN player_seasons s ON s.player_id = k.player_id AND s.season = k.season
           WHERE k.season = ? AND p.sport = ? AND m.conference_id = ? AND k.minutes >= 450""", params)]
    for k in keepers:
        shots = (k["saves"] or 0) + (k["goals_against"] or 0)
        k["save_pct"] = round(k["saves"] / shots, 3) if shots else None
        k["gaa"] = round(k["goals_against"] * 90 / k["minutes"], 2) if k["minutes"] else None
        # Reward stopping shots, keeping clean sheets and winning; punish goals allowed.
        k["score"] = round(100 * (k["save_pct"] or 0) - 10 * (k["gaa"] or 0) + 2 * (k["shutouts"] or 0)
                           + (k["wins"] or 0), 1)

    rookies = [dict(r) for r in field if (r["class_year"] or "").lower().startswith(("fr", "first"))]

    def top(rows):
        return sorted(rows, key=lambda r: (-r["score"], r["name"]))[:limit]

    return {"player": top(field), "goalkeeper": top(keepers), "rookie": top(rookies)}


def team_records(conn, sport: str, conference: str, limit: int = 10) -> dict:
    """Biggest wins, highest-scoring games and best seasons involving the conference's teams since 2020."""
    games = [dict(r) for r in conn.execute(
        """SELECT g.* FROM games g WHERE g.sport = ? AND g.status = 'final' AND g.is_exhibition = 0 AND (
             g.home_team_id IN (SELECT team_id FROM memberships m WHERE m.season = g.season AND m.sport = g.sport
                                AND m.conference_id = ?)
             OR g.away_team_id IN (SELECT team_id FROM memberships m WHERE m.season = g.season AND m.sport = g.sport
                                   AND m.conference_id = ?))""", (sport, conference, conference))]
    biggest = sorted(games, key=lambda g: (-abs(g["home_score"] - g["away_score"]), g["start_time"]))[:limit]
    highest = sorted(games, key=lambda g: (-(g["home_score"] + g["away_score"]), g["start_time"]))[:limit]
    seasons = [dict(r) for r in conn.execute(
        """SELECT s.season, s.team_id, s.conf_wins, s.conf_losses, s.conf_ties, s.points,
                  s.overall_wins, s.overall_losses, s.overall_ties
           FROM standings s WHERE s.sport = ? AND s.conference_id = ? AND s.overall_wins IS NOT NULL""",
        (sport, conference))]
    best_seasons = sorted(seasons, key=lambda s: (-(s["overall_wins"] or 0), s["overall_losses"] or 0))[:limit]
    return {"biggest_wins": [g["id"] for g in biggest], "highest_scoring": [g["id"] for g in highest],
            "best_seasons": best_seasons}
