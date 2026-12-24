"""Match details (goals, cards, team stats, lineups) from Sidearm box score pages.

The visiting team is always listed first in these pages; sides are then matched
against the game's home/away names so the payload is expressed as home/away.
"""
import re

from bs4 import BeautifulSoup

from ..config import team_id_for
from ..util import clean, display_name, to_int


def _caption_tables(soup):
    out = {}
    for table in soup.find_all("table"):
        cap = table.find("caption")
        if cap:
            out.setdefault(clean(cap.get_text(" ")).lower(), table)
    return out


def _find(tables: dict, *prefixes, contains: str | None = None):
    for cap, table in tables.items():
        if any(cap.startswith(p) for p in prefixes) and (contains is None or contains in cap):
            return table
    return None


def clock_to_minute(clock: str | None) -> int | None:
    """'16:16' elapsed -> 17 (the minute the event happened in)."""
    if not clock or ":" not in clock:
        return None
    mins = to_int(clock.split(":")[0])
    return None if mins is None else mins + 1


def _person(text: str | None) -> tuple[str | None, str | None]:
    """'#26 Drew Krupitzer' / '26 Krupitzer, Drew' -> (number, display name)."""
    if not text:
        return None, None
    m = re.match(r"#?\s*(\d+)\s+(.*)", text.strip())
    if m:
        return m.group(1), display_name(m.group(2))
    return None, display_name(text)


SHOOTOUT_ATTEMPT = re.compile(r"Shootout attempt by (\S+) .*?\b(MADE|MISSED)\b", re.I)


def _shootout(soup, side_of) -> dict | None:
    """Penalty shootout tally from the play-by-play, e.g. {"home": 4, "away": 5}."""
    made = {"home": 0, "away": 0}
    attempts = 0
    for table in soup.find_all("table"):
        cap = table.find("caption")
        if not cap or "plays" not in cap.get_text().lower():
            continue
        for tr in table.find_all("tr"):
            cells = tr.find_all(["td", "th"])
            if not cells:
                continue
            # The last column holds the full play text; the team columns repeat it.
            m = SHOOTOUT_ATTEMPT.search(cells[-1].get_text(" "))
            side = side_of(m.group(1)) if m else None
            if side:
                attempts += 1
                made[side] += m.group(2).upper() == "MADE"
    return made if attempts else None


def parse(html: str, home_name: str, away_name: str) -> dict | None:
    soup = BeautifulSoup(html, "html.parser")
    tables = _caption_tables(soup)
    periods_table = _find(tables, "team score by period")
    if periods_table is None:
        return None

    # Identify both sides and the short codes ("MOUNT", "WILM") used elsewhere in the page.
    sides = []
    for tr in periods_table.find("tbody").find_all("tr"):
        th = tr.find("th")
        spans = th.find_all("span") if th else []
        long_name = clean(spans[0].get_text()) if spans else clean(th.get_text()) if th else None
        code = clean(spans[-1].get_text()) if len(spans) > 1 else long_name
        scores = [to_int(td.get_text()) for td in tr.find_all("td")]
        sides.append({"name": long_name, "code": code, "periods": scores[:-1], "total": scores[-1] if scores else None})
    if len(sides) != 2:
        return None

    def same(a, b):
        ta, tb = team_id_for(a), team_id_for(b)
        if ta and tb:
            return ta == tb
        a, b = (a or "").lower(), (b or "").lower()
        return bool(a and b) and (a in b or b in a or a.split()[0] == b.split()[0])

    visitor, home = sides[0], sides[1]
    if same(visitor["name"], home_name) and not same(home["name"], home_name):
        visitor, home = home, visitor  # the page lists the sides the other way round
    code_side = {visitor["code"]: "away", home["code"]: "home"}

    def side_of(code: str | None) -> str | None:
        code = clean(code)
        if code in code_side:
            return code_side[code]
        for c, s in code_side.items():
            if code and c and (code.startswith(c) or c.startswith(code)):
                return s
        return None

    goals = []
    scoring = _find(tables, "scoring summary")
    if scoring is not None and scoring.find("tbody"):
        for tr in scoring.find("tbody").find_all("tr"):
            cells = tr.find_all(["th", "td"])
            if len(cells) < 3:
                continue
            clock = clean(cells[0].get_text())
            bold = cells[2].select_one(".text-bold")
            assist_el = cells[2].select_one(".text-italic")
            scorer = clean(bold.get_text()) if bold else clean(cells[2].get_text(" "))
            scorer = re.sub(r"\s*\(\d+\)\s*$", "", scorer or "")
            assists = []
            if assist_el:
                text = re.sub(r"(?i)assisted by:?", "", assist_el.get_text())
                assists = [a for a in re.split(r";|,| and ", text) if a.strip()]
            desc = (clean(cells[2].get_text(" ")) or "").lower()
            goals.append({
                "clock": clock, "minute": clock_to_minute(clock), "side": side_of(cells[1].get_text()),
                "scorer": scorer or None, "assists": [clean(a) for a in assists],
                "penalty": "penalty" in desc or " pk" in desc, "own_goal": "own goal" in desc,
            })

    cards = []
    cautions = _find(tables, "cautions")
    if cautions is not None and cautions.find("tbody"):
        for tr in cautions.find("tbody").find_all("tr"):
            cells = tr.find_all("td")
            if len(cells) < 4:
                continue
            classes = " ".join(cells[0].get("class") or [])
            kind = "red" if "red" in classes else "yellow"
            clock = clean(cells[1].get_text())
            number, player = _person(clean(cells[3].get_text()))
            cards.append({"clock": clock, "minute": clock_to_minute(clock), "side": side_of(cells[2].get_text()),
                          "type": kind, "player": player, "number": number})

    team_stats = []
    stats_table = _find(tables, "team statistics")
    if stats_table is not None:
        label, values = None, {}
        for tr in stats_table.find_all("tr"):
            cells = [clean(c.get_text(" ")) for c in tr.find_all(["td", "th"])]
            if len(cells) == 1 and cells[0] and not cells[0].startswith("("):
                label = cells[0]
                values = {}
            elif label and len(cells) >= 2 and cells[0] not in ("Statistic",):
                side = side_of(cells[0])
                total = cells[-1] or ""
                m = re.match(r"(\d+)\s*\((\d+)\)", total)
                if m and label.lower() == "shots":
                    values.setdefault("sog", {})[side] = to_int(m.group(2))
                    total = m.group(1)
                values[side] = to_int(total)
                if "home" in values and "away" in values:
                    team_stats.append({"label": label, "home": values["home"], "away": values["away"]})
                    if "sog" in values:
                        team_stats.append({"label": "Shots on goal", "home": values["sog"].get("home"),
                                           "away": values["sog"].get("away")})
                    label = None

    lineups = {"home": {"starters": [], "subs": []}, "away": {"starters": [], "subs": []}}
    player_tables = [(cap, t) for cap, t in tables.items() if cap.endswith("player stats")]
    for cap, table in player_tables:
        side = side_of(cap.split(" - ")[0].upper())
        if side is None:
            continue
        group = "starters"
        for tr in table.find_all("tr"):
            header = tr.find("th", class_="header-group")
            if header:
                group = "subs" if "sub" in header.get_text().lower() else "starters"
                continue
            cells = [clean(c.get_text(" ")) for c in tr.find_all(["td", "th"])]
            if len(cells) < 7 or cells[0] == "Pos" or cells[2] in ("Totals", None) or cells[1] == "TM":
                continue
            _, name = _person(cells[2])
            lineups[side][group].append({
                "position": (cells[0] or "").upper() or None, "number": cells[1], "name": name,
                "shots": to_int(cells[3]), "shots_on_goal": to_int(cells[4]),
                "goals": to_int(cells[5]), "assists": to_int(cells[6]),
            })

    return {
        "shootout": _shootout(soup, side_of),
        "home": {"name": home["name"], "periods": home["periods"], "score": home["total"]},
        "away": {"name": visitor["name"], "periods": visitor["periods"], "score": visitor["total"]},
        "goals": goals,
        "cards": cards,
        "team_stats": team_stats,
        "lineups": lineups,
    }
