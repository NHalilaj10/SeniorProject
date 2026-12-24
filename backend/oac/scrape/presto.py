"""Rosters and stats from PrestoSports school sites (Muskingum, Ohio Northern).

Presto paths use the academic year (fall 2025 = "2025-26"). The stats tables on
the team page are filled in by AJAX, so the same fragments are requested
directly here.
"""
import logging
import re
import time

from bs4 import BeautifulSoup

from ..config import SPORTS, Team
from ..util import absolute, clean, display_name, fetch, minutes_from_clock, split_pair, to_int

log = logging.getLogger(__name__)

STAT_VIEWS = ("sc", "sh", "ms", "g", "gext")


def _year_path(season: int) -> str:
    return f"{season}-{(season + 1) % 100:02d}"


# Presto sites sit behind a WAF that challenges bursts of requests, so pace them
# and give up on the team-season (keeping existing data) if we are challenged.
REQUEST_GAP = 4.0
CHALLENGE_BACKOFF = 60.0
_last_request = 0.0


class PrestoUnavailable(Exception):
    pass


def _soup(url: str, **params) -> BeautifulSoup | None:
    global _last_request
    for attempt in range(2):
        wait = REQUEST_GAP - (time.monotonic() - _last_request)
        if wait > 0:
            time.sleep(wait)
        resp = fetch(url, params=params or None)
        _last_request = time.monotonic()
        if resp.headers.get("x-amzn-waf-action") or (resp.status_code == 202 and not resp.text):
            if attempt == 0:
                log.info("Presto rate limited; backing off %ss", CHALLENGE_BACKOFF)
                time.sleep(CHALLENGE_BACKOFF)
                continue
            raise PrestoUnavailable(url)
        if resp.status_code != 200:
            return None
        return BeautifulSoup(resp.text, "html.parser")
    return None


def _title_matches(soup: BeautifulSoup, season: int) -> bool:
    title = clean(soup.title.get_text()) if soup.title else ""
    # Stats pages say "2025-26 Soccer Statistics", roster pages "2025 Men's Soccer Roster".
    return bool(title) and re.search(rf"\b{season}(-{(season + 1) % 100:02d})?\b", title) is not None


def _cell_value(cell) -> str | None:
    """Presto cells repeat their column label in a mobile-only span; drop it."""
    if cell is None:
        return None
    for label in cell.select("span.label"):
        label.decompose()
    return clean(cell.get_text(" "))


def parse_roster(soup: BeautifulSoup, site: str) -> list[dict]:
    table = soup.find("table")
    if not table or not table.find("tbody"):
        return []
    players = []
    for tr in table.find("tbody").find_all("tr"):
        name_cell = tr.find("th", attrs={"data-field": re.compile("name")})
        link = name_cell.find("a") if name_cell else None
        if not link:
            continue

        def field(pattern):
            return _cell_value(tr.find("td", attrs={"data-field": re.compile(pattern)}))

        hometown, high_school = None, None
        raw_home = field("hometown")
        if raw_home:
            parts = [p.strip() for p in raw_home.split("/")]
            hometown = parts[0] or None
            high_school = parts[1] if len(parts) > 1 and parts[1] else None

        photo = None
        styled = tr.select_one("[style*=background-image]")
        if styled:
            m = re.search(r"url\('?([^')]+)'?\)", styled["style"])
            if m:
                photo = absolute(site, m.group(1).split("?")[0]) + "?max_width=320&max_height=320&crop=1"

        players.append({
            "ext_id": None,
            "name": display_name(link.get_text()),
            "jersey": field("^number$"),
            "position": field("^position$"),
            "class_year": field("^year$"),
            "height": field("^height$"),
            "weight": field("^weight$"),
            "hometown": hometown,
            "high_school": high_school,
            "photo_url": photo,
            "bio_url": absolute(site, link.get("href")),
        })
    return players


def _parse_view(soup: BeautifulSoup) -> list[dict]:
    table = soup.find("table")
    if not table or not table.find("thead") or not table.find("tbody"):
        return []
    headers = [clean(th.get_text(" ")).lower() if th.get_text(strip=True) else ""
               for th in table.find("thead").find_all(["th", "td"])]
    rows = []
    for tr in table.find("tbody").find_all("tr"):
        cells = tr.find_all(["td", "th"])
        link = tr.find("a")
        if not link:
            continue
        values = {h: clean(c.get_text(" ")) for h, c in zip(headers, cells) if h}
        values["_name"] = display_name(link.get_text())
        values["_key"] = link.get("href")
        rows.append(values)
    return rows


def scrape(team: Team, sport: str, season: int) -> dict | None:
    code = SPORTS[sport].presto_code
    _, slug = team.platform(sport)
    base = f"{team.site}/sports/{code}/{_year_path(season)}"
    team_page = _soup(f"{base}/teams/{slug}")
    if team_page is None or not _title_matches(team_page, season):
        log.warning("%s %s: no Presto stats page for this season", team.name, season)
        return None
    m = re.search(r"teamId=([a-z0-9]+)", str(team_page))
    if not m:
        return None
    presto_team_id = m.group(1)

    merged: dict[str, dict] = {}
    for view in STAT_VIEWS:
        soup = _soup(f"{base}/players", teamId=presto_team_id, view="lineup", sort="", pos=view, r=0,
                     ajax="true", requri=f"/sports/{code}/{_year_path(season)}/teams/{slug}",
                     tmpl="stats-bios-template", dec="")
        if soup is None:
            continue
        for row in _parse_view(soup):
            entry = merged.setdefault(row["_key"], {"_name": row["_name"]})
            for k, v in row.items():
                entry.setdefault(k, v)

    field, keepers = [], []
    for entry in merged.values():
        is_keeper = (entry.get("pos") or "").upper() == "GK" and entry.get("sv") is not None
        if is_keeper:
            shutouts, _ = split_pair(entry.get("shutouts"), "/")
            minutes = minutes_from_clock(entry.get("min"))
            if not to_int(entry.get("gp")) and not minutes:
                continue
            keepers.append({
                "name": entry["_name"], "ext_id": None, "jersey": entry.get("#"),
                "games_played": to_int(entry.get("gp")), "games_started": to_int(entry.get("gs")),
                "minutes": minutes, "goals_against": to_int(entry.get("ga")), "saves": to_int(entry.get("sv")),
                "shots_faced": None, "wins": to_int(entry.get("wins")), "losses": to_int(entry.get("losses")),
                "ties": to_int(entry.get("ties")), "shutouts": shutouts,
            })
            if entry.get("g") is None:
                continue
        pk_goals, pk_att = split_pair(entry.get("pk"))
        field.append({
            "name": entry["_name"], "ext_id": None, "jersey": entry.get("#"),
            "games_played": to_int(entry.get("gp")), "games_started": to_int(entry.get("gs")),
            "minutes": None, "goals": to_int(entry.get("g")), "assists": to_int(entry.get("a")),
            "points": to_int(entry.get("pts")), "shots": to_int(entry.get("sh")),
            "shots_on_goal": to_int(entry.get("sog")), "yellow_cards": to_int(entry.get("yc")),
            "red_cards": to_int(entry.get("rc")), "game_winners": to_int(entry.get("gw")),
            "pk_goals": pk_goals, "pk_attempts": pk_att,
        })

    roster_soup = _soup(f"{base}/roster")
    roster = parse_roster(roster_soup, team.site) if roster_soup and _title_matches(roster_soup, season) else []

    def total(rows, key):
        vals = [r[key] for r in rows if r.get(key) is not None]
        return sum(vals) if vals else None

    team_stats = {
        "shots": total(field, "shots"), "shots_on_goal": total(field, "shots_on_goal"),
        "yellow_cards": total(field, "yellow_cards"), "red_cards": total(field, "red_cards"),
        "saves": total(keepers, "saves"),
    }
    return {"roster": roster, "field": field, "keepers": keepers, "team": team_stats}
