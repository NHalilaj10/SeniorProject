"""In-game scores from Sidearm's live stats feed (sidearmstats.com).

Each school that runs Sidearm live stats has one feed holding its current or
most recent game, so a feed is only trusted when its date and teams match.
"""
from datetime import datetime

from ..config import LIVESTATS_BASE, team_id_for
from ..util import fetch, to_int


def fetch_feed(live_key: str, sport: str) -> dict | None:
    resp = fetch(f"{LIVESTATS_BASE}/{live_key}/{sport}/game.json", params={"detail": "game"}, retries=1, timeout=15)
    if resp.status_code != 200 or "json" not in resp.headers.get("content-type", "") and not resp.text.startswith("{"):
        return None
    try:
        return resp.json().get("Game")
    except ValueError:
        return None


def _same_team(feed_name: str | None, team_id: str | None, name: str) -> bool:
    if team_id and team_id_for(feed_name) == team_id:
        return True
    a, b = (feed_name or "").lower(), name.lower()
    return bool(a) and (a in b or b in a)


def match(feed: dict, game: dict) -> dict | None:
    """Return a score update for `game` if `feed` is about that game."""
    try:
        feed_date = datetime.strptime(feed.get("Date", ""), "%m/%d/%Y").date()
    except ValueError:
        return None
    if feed_date.isoformat() != game["start_time"][:10]:
        return None
    fh, fv = feed.get("HomeTeam") or {}, feed.get("VisitingTeam") or {}
    if _same_team(fh.get("Name"), game["home_team_id"], game["home_name"]) and \
            _same_team(fv.get("Name"), game["away_team_id"], game["away_name"]):
        home_score, away_score = fh.get("Score"), fv.get("Score")
    elif _same_team(fv.get("Name"), game["home_team_id"], game["home_name"]) and \
            _same_team(fh.get("Name"), game["away_team_id"], game["away_name"]):
        home_score, away_score = fv.get("Score"), fh.get("Score")
    else:
        return None

    if feed.get("IsComplete"):
        status = "final"
    elif feed.get("HasStarted"):
        status = "live"
    else:
        return None
    return {
        "status": status,
        "home_score": to_int(home_score),
        "away_score": to_int(away_score),
        "period": to_int(feed.get("Period")),
        "clock_seconds": to_int(feed.get("ClockSeconds")),
    }
