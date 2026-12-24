"""Rosters and cumulative stats from Sidearm Sports school sites.

Sidearm uses the fall year in its URLs (/roster/2025 = fall 2025) and silently
redirects unknown years to the current season, so every page's title is checked
against the season we asked for.
"""
import logging
import re

from bs4 import BeautifulSoup

from ..config import SPORTS, Team
from ..util import absolute, clean, display_name, fetch, minutes_from_clock, split_pair, to_int

log = logging.getLogger(__name__)


def _title_matches(soup: BeautifulSoup, season: int) -> bool:
    title = clean(soup.title.get_text()) if soup.title else ""
    return bool(title) and re.search(rf"\b{season}(-\d{{2}})?\b", title) is not None


def _get_page(team: Team, sport: str, kind: str, season: int) -> BeautifulSoup | None:
    for path in (f"{season}", f"{season}-{(season + 1) % 100:02d}"):
        resp = fetch(f"{team.site}/sports/{SPORTS[sport].sidearm_path}/{kind}/{path}")
        if resp.status_code != 200:
            continue
        soup = BeautifulSoup(resp.text, "html.parser")
        if _title_matches(soup, season):
            return soup
    return None


# ── roster ────────────────────────────────────────────────────────────────────

def _photo(li, site: str) -> str | None:
    img = li.select_one(".sidearm-roster-player-image img")
    if not img:
        return None
    src = img.get("data-src") or img.get("src")
    if not src or "placeholder" in src.lower() or src.startswith("data:"):
        return None
    src = re.sub(r"\?.*$", "", src)
    return absolute(site, src) + "?width=320&quality=90"


def parse_roster(soup: BeautifulSoup, site: str) -> list[dict]:
    players = []
    for li in soup.select("li.sidearm-roster-player"):
        link = li.select_one(".sidearm-roster-player-name a")
        if not link:
            continue

        def text(selector):
            el = li.select_one(selector)
            return clean(el.get_text(" ")) if el else None

        position = None
        pos_el = li.select_one(".sidearm-roster-player-position")
        if pos_el:
            bold = pos_el.select_one(".text-bold")
            position = clean(bold.get_text()) if bold else None
            if not position:
                tokens = [t for t in (clean(pos_el.get_text(" ")) or "").split() if t.isupper() and len(t) <= 3]
                position = tokens[0] if tokens else None

        # The first (mobile) class-year span holds the short form, e.g. "Jr.".
        year_el = li.select_one(".sidearm-roster-player-academic-year")
        players.append({
            "ext_id": li.get("data-player-id"),
            "name": display_name(link.get_text()),
            "jersey": text(".sidearm-roster-player-jersey-number"),
            "position": position,
            "class_year": clean(year_el.get_text()) if year_el else None,
            "height": text(".sidearm-roster-player-height"),
            "weight": text(".sidearm-roster-player-weight"),
            "hometown": text(".sidearm-roster-player-hometown"),
            "high_school": text(".sidearm-roster-player-highschool"),
            "photo_url": _photo(li, site),
            "bio_url": absolute(site, li.get("data-player-url") or link.get("href")),
        })
    return players


# ── stats ─────────────────────────────────────────────────────────────────────

def _table_by_caption(soup: BeautifulSoup, caption: str):
    for table in soup.find_all("table"):
        cap = table.find("caption")
        if cap and clean(cap.get_text()).lower().startswith(caption.lower()):
            return table
    return None


def _rows(table) -> tuple[list[str], list]:
    if table is None or table.find("tbody") is None:
        return [], []
    headers = [clean(th.get_text(" ")).upper() if th.get_text(strip=True) else ""
               for th in table.find("thead").find_all("th")]
    return headers, table.find("tbody").find_all("tr")


def _player_cell(row) -> tuple[str | None, str | None]:
    link = row.select_one("[data-player-id]")
    if link:
        return display_name(link.get_text()), link.get("data-player-id")
    cells = row.find_all(["td", "th"])
    if len(cells) > 1:
        cell = cells[1]
        # Unlinked players render the name twice: plain text plus a mobile button with the jersey.
        for dup in cell.select("button, .hide-on-large"):
            dup.decompose()
        name = clean(cell.get_text(" "))
        return (display_name(name) if name else None), None
    return None, None


def _is_team_row(name: str, jersey: str | None) -> bool:
    return jersey == "TM" or name.lower() in ("total", "totals", "team", "opponents", "team team")


def _row_values(headers: list[str], row) -> dict[str, str]:
    cells = row.find_all(["td", "th"])
    return {h: clean(c.get_text(" ")) for h, c in zip(headers, cells) if h}


def parse_field_players(soup: BeautifulSoup) -> list[dict]:
    headers, rows = _rows(_table_by_caption(soup, "Individual Overall Offensive"))
    out = []
    for row in rows:
        v = _row_values(headers, row)
        name, ext_id = _player_cell(row)
        if not name or _is_team_row(name, v.get("#")):
            continue
        yc, rc = split_pair(v.get("YC-RC"))
        pk_goals, pk_att = split_pair(v.get("PG-PA") or v.get("PK-ATT"))
        out.append({
            "name": name, "ext_id": ext_id, "jersey": v.get("#"),
            "games_played": to_int(v.get("GP")), "games_started": to_int(v.get("GS")),
            "minutes": to_int(v.get("MIN")),
            "goals": to_int(v.get("G")), "assists": to_int(v.get("A")), "points": to_int(v.get("PTS")),
            "shots": to_int(v.get("SH")), "shots_on_goal": to_int(v.get("SOG")),
            "yellow_cards": yc, "red_cards": rc, "game_winners": to_int(v.get("GW")),
            "pk_goals": pk_goals, "pk_attempts": pk_att,
        })
    return out


def parse_keepers(soup: BeautifulSoup) -> list[dict]:
    headers, rows = _rows(_table_by_caption(soup, "Individual Overall Goalkeeping"))
    out = []
    for row in rows:
        v = _row_values(headers, row)
        name, ext_id = _player_cell(row)
        if not name or _is_team_row(name, v.get("#")):
            continue
        shutouts, _ = split_pair(v.get("SHO/CBO") or v.get("SHO"), "/")
        out.append({
            "name": name, "ext_id": ext_id, "jersey": v.get("#"),
            "games_played": to_int(v.get("GP")), "games_started": to_int(v.get("GS")),
            "minutes": minutes_from_clock(v.get("MIN")),
            "goals_against": to_int(v.get("GA")), "saves": to_int(v.get("SV")),
            "shots_faced": to_int(v.get("SF")),
            "wins": to_int(v.get("W")), "losses": to_int(v.get("L")), "ties": to_int(v.get("T")),
            "shutouts": shutouts,
        })
    return out


TEAM_STAT_LABELS = {
    "shots on goal": "shots_on_goal",   # must precede "shots"
    "shots": "shots",
    "yellow cards": "yellow_cards",
    "red cards": "red_cards",
    "saves": "saves",
    "fouls": "fouls",
    "corner kicks": "corners",
}


def parse_team_stats(soup: BeautifulSoup) -> dict:
    table = _table_by_caption(soup, "Overall Team Statistics")
    stats: dict = {}
    if not table:
        return stats
    for tr in table.find_all("tr"):
        cells = tr.find_all(["td", "th"])
        if len(cells) < 3:
            continue
        label = (clean(cells[0].get_text(" ")) or "").lower()
        if "per game" in label or "percentage" in label:
            continue
        for prefix, key in TEAM_STAT_LABELS.items():
            if label.startswith(prefix):
                ours, theirs = clean(cells[1].get_text()), clean(cells[2].get_text())
                if key == "shots_on_goal":  # rendered as "SOG-SHOTS"
                    ours, theirs = (ours or "").split("-")[0], (theirs or "").split("-")[0]
                stats.setdefault(key, to_int(ours))
                if key in ("shots", "shots_on_goal", "corners", "fouls"):
                    stats.setdefault(f"{key}_against", to_int(theirs))
                break
    return stats


def scrape(team: Team, sport: str, season: int) -> dict | None:
    roster_soup = _get_page(team, sport, "roster", season)
    stats_soup = _get_page(team, sport, "stats", season)
    if roster_soup is None and stats_soup is None:
        log.warning("%s %s: no Sidearm pages for this season", team.name, season)
        return None
    return {
        "roster": parse_roster(roster_soup, team.site) if roster_soup else [],
        "field": parse_field_players(stats_soup) if stats_soup else [],
        "keepers": parse_keepers(stats_soup) if stats_soup else [],
        "team": parse_team_stats(stats_soup) if stats_soup else {},
    }
