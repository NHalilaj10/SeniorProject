"""Schedules and results from each conference's Sidearm calendar service.

A conference calendar returns one entry per member school per game, so a game
between two members can appear twice and a game between members of different
conferences appears in both calendars. Every game gets a stable id built from
sport, date and teams, so all those entries land on the same row.
"""
import logging
import re
from datetime import datetime, timezone
from urllib.parse import urlparse

from ..config import TEAMS, Conference, normalize_name, team_id_for
from ..util import absolute, clean, fetch, to_int

log = logging.getLogger(__name__)

# Opponents the calendars list before a postseason matchup is known.
PLACEHOLDER_OPPONENT = re.compile(r"(conference|tournament|championship|\bncaa\b|^tb[ad]$)", re.I)

_HOSTS = {urlparse(t.site).netloc.removeprefix("www."): t.id for t in TEAMS.values()}


def season_window(season: int) -> tuple[str, str]:
    if season == 2020:  # played in spring 2021
        return "08/01/2020", "2021-06-30 23:59:59"
    return f"08/01/{season}", f"{season}-12-31 23:59:59"


def fetch_events(conf: Conference, sport: str, season: int) -> list[dict]:
    start, end = season_window(season)
    resp = fetch(f"{conf.site}/services/responsive-calendar.ashx",
                 params={"start": start, "end": end, "sport_id": conf.sport_ids[sport], "school_id": 0})
    resp.raise_for_status()
    return resp.json() or []


def _school_id(school: dict) -> str | None:
    tid = team_id_for(school.get("short_display")) or team_id_for(school.get("title"))
    if tid:
        return tid
    host = urlparse(school.get("athletics_website") or "").netloc.removeprefix("www.")
    return _HOSTS.get(host)


def _logo(base: str, image: dict | None) -> str | None:
    if not image:
        return None
    if image.get("url"):
        return absolute(base, image["url"])
    if image.get("path") and image.get("filename"):
        return absolute(base, f"{image['path'].rstrip('/')}/{image['filename']}")
    return None


def _link(base: str, obj: dict | None) -> str | None:
    if not obj or not obj.get("url"):
        return None
    return absolute(base, obj["url"])


def _opponent_name(opp: dict) -> str:
    name = clean(opp.get("short_display")) or clean(opp.get("title")) or "TBD"
    return re.sub(r"\s*\((scr|exh)\.?\)\s*$", "", name, flags=re.I)


def game_id(sport: str, day: str, home: str, away: str) -> str:
    return "-".join([sport, day, *sorted([home, away])])


def _side_key(team_id: str | None, name: str) -> str:
    return team_id or normalize_name(name)[0] or "tbd"


def parse_event(ev: dict, season: int, conf: Conference, sport: str) -> tuple[dict, dict] | None:
    """Return (game row, school branding) or None for placeholders/unknown schools."""
    school = ev.get("school") or {}
    opp = ev.get("opponent") or {}
    school_id = _school_id(school)
    if not school_id:
        return None
    opp_title = clean(opp.get("title")) or ""
    if PLACEHOLDER_OPPONENT.search(opp_title) and not (ev.get("result") or {}).get("team_score"):
        return None

    base = conf.site
    opp_team_id = team_id_for(opp_title)
    school_name = TEAMS[school_id].name
    opp_name = TEAMS[opp_team_id].name if opp_team_id else _opponent_name(opp)
    school_logo = _logo(base, school.get("image"))
    opp_image = opp.get("image") or {}
    opp_logo = _logo(base, opp_image) if opp_image.get("id") or opp_image.get("url") else None

    result = ev.get("result") or {}
    team_score, opp_score = to_int(result.get("team_score")), to_int(result.get("opponent_score"))

    loc = (ev.get("location_indicator") or "H").upper()
    if loc in ("H", "N"):
        home = (school_id, school_name, school_logo, team_score)
        away = (opp_team_id, opp_name, opp_logo, opp_score)
    else:
        home = (opp_team_id, opp_name, opp_logo, opp_score)
        away = (school_id, school_name, school_logo, team_score)

    result_text = (ev.get("result_text") or "").lower()
    if ev.get("status") == "C" or "cancel" in result_text:
        status = "canceled"
    elif "postpon" in result_text:
        status = "postponed"
    elif team_score is not None and opp_score is not None and result.get("status") in ("W", "L", "T"):
        status = "final"
    else:
        status = "scheduled"

    note = clean(result.get("postscore_info")) or clean(result.get("prescore_info"))
    tournament = clean((ev.get("tournament") or {}).get("title"))
    media = ev.get("media") or {}

    date_local = ev["date"]
    date_utc = ev.get("date_utc")
    if date_utc and not date_utc.endswith("Z"):
        date_utc += "Z"
    time_text = (ev.get("time") or "").upper()
    is_conference = bool(ev.get("is_conference"))

    game = {
        "id": game_id(sport, date_local[:10], _side_key(home[0], home[1]), _side_key(away[0], away[1])),
        "sport": sport,
        "season": season,
        "conference_id": conf.id if is_conference else None,
        "source": conf.id,
        "start_time": date_local,
        "start_utc": date_utc,
        "time_tba": int(bool(ev.get("tba") or ev.get("all_day") or "TBA" in time_text or "TBD" in time_text)),
        "home_team_id": home[0], "home_name": home[1], "home_logo": home[2], "home_score": home[3],
        "away_team_id": away[0], "away_name": away[1], "away_logo": away[2], "away_score": away[3],
        "neutral": int(loc == "N"),
        "location": clean(ev.get("location")),
        "is_conference": int(is_conference),
        "is_postseason": int(bool(tournament) or "ncaa" in opp_title.lower()
                             or (ev.get("type") == "P" and int(date_local[5:7]) >= 11)),
        "is_exhibition": int(ev.get("type") == "S" or "(scr" in opp_title.lower() or "(exh" in opp_title.lower()),
        "tournament": tournament,
        "status": status,
        "result_note": note,
        "boxscore_url": _link(base, result.get("boxscore")),
        "livestats_url": _link(base, media.get("stats")),
        "recap_url": _link(base, school.get("recap")) or _link(base, opp.get("recap")),
        "video_url": _link(base, media.get("video")),
    }
    branding = {
        "team_id": school_id,
        "color": school.get("primary_background"),
        "text_color": school.get("primary_text"),
        "logo_url": school_logo,
        "location": school.get("location"),
    }
    return game, branding


def parse_events(events: list[dict], season: int, conf: Conference, sport: str
                 ) -> tuple[list[dict], dict[str, dict]]:
    """Games (de-duplicated) and branding for every member school seen in the calendar."""
    games: dict[str, dict] = {}
    branding: dict[str, dict] = {}
    for ev in events:
        try:
            parsed = parse_event(ev, season, conf, sport)
        except Exception:  # one malformed entry should not sink the whole season
            log.exception("Could not parse %s calendar event %s", conf.short, ev.get("id"))
            continue
        if not parsed:
            continue
        game, brand = parsed
        branding.setdefault(brand["team_id"], brand)
        existing = games.get(game["id"])
        if existing:
            for k, v in game.items():
                if existing.get(k) is None and v is not None:
                    existing[k] = v
            if game["status"] == "final" and existing["status"] != "final":
                for k in ("status", "home_score", "away_score", "result_note"):
                    existing[k] = game[k]
        else:
            games[game["id"]] = game
    result = list(games.values())
    mark_postseason(result, set(branding), conf)
    return result, branding


def mark_postseason(games: list[dict], members: set[str], conf: Conference) -> None:
    """Label tournament games the calendar leaves untagged.

    Conference tournament games are often listed as plain non-conference games,
    so any game between two members after the last regular-season conference
    game is treated as one. Postseason games against outside schools are NCAA.
    """
    conf_days = [g["start_time"][:10] for g in games if g["is_conference"] and not g["is_postseason"]]
    if not conf_days:
        return
    last_regular = max(conf_days)
    for g in games:
        both_members = g["home_team_id"] in members and g["away_team_id"] in members
        if both_members and not g["is_conference"] and g["start_time"][:10] > last_regular:
            g["is_postseason"] = 1
            g["conference_id"] = conf.id
            g["tournament"] = g["tournament"] or f"{conf.short} Tournament"
        elif both_members and g["is_postseason"] and g["tournament"]:
            g["conference_id"] = conf.id
        elif g["is_postseason"] and not both_members and not g["tournament"]:
            g["tournament"] = "NCAA Tournament"


def placeholder_dates(events: list[dict]) -> list[dict]:
    """Future postseason dates the calendar lists before matchups are known."""
    out = {}
    for ev in events:
        title = clean((ev.get("opponent") or {}).get("title")) or ""
        if not PLACEHOLDER_OPPONENT.search(title) or (ev.get("result") or {}).get("team_score"):
            continue
        competition = "ncaa" if "ncaa" in title.lower() else "conference"
        day = ev["date"][:10]
        out[(day, competition)] = {"day": day, "competition": competition, "label": title}
    return sorted(out.values(), key=lambda d: d["day"])


def save(conn, conf: Conference, sport: str, season: int, games: list[dict], branding: dict[str, dict]) -> int:
    now = datetime.now(timezone.utc).isoformat()
    for b in branding.values():
        conn.execute(
            """UPDATE teams SET color = COALESCE(?, color), text_color = COALESCE(?, text_color),
                   logo_url = COALESCE(?, logo_url), location = COALESCE(?, location) WHERE id = ?""",
            (b["color"], b["text_color"], b["logo_url"], b["location"], b["team_id"]))
    conn.execute("DELETE FROM memberships WHERE season = ? AND sport = ? AND conference_id = ?",
                 (season, sport, conf.id))
    for team_id in branding:
        conn.execute("INSERT OR REPLACE INTO memberships (season, sport, conference_id, team_id) VALUES (?, ?, ?, ?)",
                     (season, sport, conf.id, team_id))

    for g in games:
        existing = conn.execute("SELECT status, conference_id FROM games WHERE id = ?", (g["id"],)).fetchone()
        if existing:
            # The calendar lags the live feed; don't roll a live/finished game back to "scheduled".
            if existing["status"] in ("live", "final") and g["status"] == "scheduled":
                g = {k: v for k, v in g.items() if k not in ("status", "home_score", "away_score")}
            # The other conference's calendar may know this is its tournament game; keep that.
            if existing["conference_id"] and not g.get("conference_id"):
                g = {k: v for k, v in g.items() if k not in ("conference_id", "is_postseason", "tournament")}
        row = {**g, "updated_at": now}
        if existing:
            sets = ", ".join(f"{c} = ?" for c in row if c != "id")
            conn.execute(f"UPDATE games SET {sets} WHERE id = ?", [v for c, v in row.items() if c != "id"] + [g["id"]])
        else:
            conn.execute(f"INSERT INTO games ({', '.join(row)}) VALUES ({', '.join('?' * len(row))})", list(row.values()))

    # Drop games this calendar listed before but no longer does (rescheduled games get a new id).
    seen = [g["id"] for g in games]
    if seen:
        marks = ",".join("?" * len(seen))
        conn.execute(f"DELETE FROM games WHERE season = ? AND sport = ? AND source = ? AND id NOT IN ({marks})",
                     (season, sport, conf.id, *seen))
    conn.commit()
    return len(games)


def save_placeholders(conn, conf: Conference, sport: str, season: int, dates: list[dict]) -> None:
    conn.execute("DELETE FROM postseason_dates WHERE season = ? AND sport = ? AND conference_id = ?",
                 (season, sport, conf.id))
    for d in dates:
        conn.execute("""INSERT INTO postseason_dates (season, sport, conference_id, day, competition, label)
                        VALUES (?, ?, ?, ?, ?, ?)""", (season, sport, conf.id, d["day"], d["competition"], d["label"]))
    conn.commit()


def refresh(conn, conf: Conference, sport: str, season: int) -> int:
    events = fetch_events(conf, sport, season)
    games, branding = parse_events(events, season, conf, sport)
    count = save(conn, conf, sport, season, games, branding)
    save_placeholders(conn, conf, sport, season, placeholder_dates(events))
    log.info("%s %s %s: %d games", conf.short, sport, season, count)
    return count
