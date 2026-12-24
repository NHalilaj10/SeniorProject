"""Conference standings from each conference's standings.aspx page."""
import logging
import re
from datetime import datetime, timezone

from bs4 import BeautifulSoup

from ..config import SPORTS, Conference, team_id_for
from ..util import clean, fetch, parse_record, to_int

log = logging.getLogger(__name__)


def discover_ids(conf: Conference, sport: str) -> dict[int, str]:
    """Season -> standings page id, from the conference's 'past standings' dropdown.

    Most seasons are listed as "2025 Men's Soccer Standings". The COVID season
    may be listed as both "2020" (an empty fall table) and "2020-21"; prefer the latter.
    """
    label = SPORTS[sport].name
    soup = BeautifulSoup(fetch(f"{conf.site}/standings.aspx", params={"path": sport}).text, "html.parser")
    ids: dict[int, str] = {}
    for opt in soup.select("select[id*=past_standings] option"):
        text = opt.get_text(" ", strip=True)
        m = re.match(rf"(\d{{4}})(-\d{{2}})? {re.escape(label)}", text)
        if not m or not opt.get("value"):
            continue
        year = int(m.group(1))
        if m.group(2) or year not in ids:
            ids[year] = opt["value"]
    return ids


def _visible(cells):
    return [c for c in cells if c.get("aria-hidden") != "true"]


def parse(html: str) -> list[dict]:
    soup = BeautifulSoup(html, "html.parser")
    table = soup.find("table")
    if not table or not table.find("tbody"):
        return []
    headers = [h.get_text(strip=True).lower() for h in _visible(table.find("thead").find_all("th"))] \
        if table.find("thead") else []

    def col(*matches):
        """First header matching any test, in order of preference; never a games-played or win% column."""
        usable = [(i, h) for i, h in enumerate(headers) if "gp" not in h and "%" not in h]
        for match in matches:
            found = next((i for i, h in usable if match(h)), None)
            if found is not None:
                return found
        return None

    # Older pages add "Conf. GP" / "Overall GP" columns next to the records.
    i_conf = col(lambda h: "record" in h and "overall" not in h, lambda h: h.startswith("conf"))
    i_pts = col(lambda h: h.startswith(("pts", "points")))
    i_overall = col(lambda h: "overall" in h and "record" in h, lambda h: h.startswith("overall"))
    rows = []
    for rank, tr in enumerate(table.find("tbody").find_all("tr"), start=1):
        tds = _visible(tr.find_all("td"))
        if len(tds) < 3:
            continue
        # Prefer the link text: some pages append notes after it ("Rose-Hulman #1 Seed",
        # "Manchester Regular Season Champions (#1 Seed)").
        link = tds[0].find("a")
        team_id = (link and team_id_for(clean(link.get_text(" ")))) or team_id_for(clean(tds[0].get_text(" ")))
        if not team_id:
            continue
        cw, cl, ct = parse_record(tds[i_conf if i_conf is not None else 1].get_text())
        ow, ol, ot = parse_record(tds[i_overall].get_text()) if i_overall is not None else (None, None, None)
        points = to_int(tds[i_pts].get_text()) if i_pts is not None else None
        if points is None and cw is not None:
            points = cw * 3 + (ct or 0)
        rows.append({"team_id": team_id, "rank": rank, "conf_wins": cw, "conf_losses": cl, "conf_ties": ct,
                     "points": points, "overall_wins": ow, "overall_losses": ol, "overall_ties": ot})
    return rows


def refresh(conn, conf: Conference, sport: str, season: int, ids: dict[int, str] | None = None) -> int:
    ids = ids if ids is not None else discover_ids(conf, sport)
    standings_id = ids.get(season)
    if not standings_id:
        log.info("%s %s %s: no standings page", conf.short, sport, season)
        return 0
    rows = parse(fetch(f"{conf.site}/standings.aspx", params={"standings": standings_id}).text)
    if not rows:
        return 0
    now = datetime.now(timezone.utc).isoformat()
    conn.execute("DELETE FROM standings WHERE season = ? AND sport = ? AND conference_id = ?",
                 (season, sport, conf.id))
    for r in rows:
        conn.execute(
            """INSERT OR REPLACE INTO standings (season, sport, conference_id, team_id, rank, conf_wins, conf_losses,
                   conf_ties, points, overall_wins, overall_losses, overall_ties, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (season, sport, conf.id, r["team_id"], r["rank"], r["conf_wins"], r["conf_losses"], r["conf_ties"],
             r["points"], r["overall_wins"], r["overall_losses"], r["overall_ties"], now))
    conn.commit()
    log.info("%s %s %s: standings for %d teams", conf.short, sport, season, len(rows))
    return len(rows)
