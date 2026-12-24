"""Build oac/schools.json: every school in the covered conferences and how to scrape it.

Run when a conference adds a school:  python -m oac.discover
The output is committed; the app reads it at runtime and never runs this.
"""
import json
import logging
import re
import time
from pathlib import Path
from urllib.parse import urlparse

from .config import CONFERENCES, FIRST_SEASON, LIVESTATS_BASE, SPORTS, current_season
from .scrape.calendar import season_window
from .util import clean, fetch

log = logging.getLogger(__name__)
OUT = Path(__file__).with_name("schools.json")

STATE_CODES = {
    "ohio": "OH", "oh": "OH", "pa": "PA", "ind": "IN", "in": "IN", "ky": "KY", "w.va": "WV", "wv": "WV",
    "ill": "IL", "il": "IL", "mo": "MO", "ga": "GA", "n.y": "NY", "ny": "NY", "mass": "MA", "ma": "MA",
}


def _state(location: str | None) -> str | None:
    if not location:
        return None
    m = re.search(r",\s*([A-Za-z. ]+?)(?:\s+\d{5})?$", location.strip())
    return STATE_CODES.get(m.group(1).lower().rstrip(".")) if m else None


def _slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower().replace("&", " and ")).strip("-")


def _abbreviation(name: str) -> str:
    words = [w for w in re.split(r"[\s-]+", name) if w and w[0].isalpha()]
    if len(words) > 1:
        return "".join(w[0] for w in words).upper()[:4]
    return name[:3].upper()


def _host(url: str) -> str:
    return urlparse(url if url.startswith("http") else "https://" + url).netloc.lower()


def collect_schools() -> dict[str, dict]:
    schools: dict[str, dict] = {}
    for conf in CONFERENCES.values():
        for sport, sport_id in conf.sport_ids.items():
            for season in range(FIRST_SEASON, current_season() + 1):
                start, end = season_window(season)
                events = fetch(f"{conf.site}/services/responsive-calendar.ashx",
                               params={"start": start, "end": end, "sport_id": sport_id, "school_id": 0}).json() or []
                for ev in events:
                    s = ev["school"]
                    name = clean(s.get("short_display")) or clean(s.get("title"))
                    site = s.get("athletics_website")
                    if not name or not site:
                        continue
                    entry = schools.setdefault(_slug(name), {"name": name, "full_name": clean(s.get("title")) or name,
                                                             "site": "https://" + _host(site), "sports": set(),
                                                             "state": _state(s.get("location")), "seen": 0})
                    entry["sports"].add(sport)
                    if season >= entry["seen"]:  # schools change web addresses; keep the newest
                        entry["site"], entry["seen"] = "https://" + _host(site), season
                time.sleep(0.5)
    return schools


def detect_platform(site: str, sport: str) -> tuple[str | None, str | None]:
    """('sidearm', None) / ('presto', team_slug) / (None, None)."""
    s = SPORTS[sport]
    for season in (current_season() - 1, current_season()):
        r = fetch(f"{site}/sports/{s.sidearm_path}/stats/{season}", retries=1)
        if r.status_code == 200 and "<caption" in r.text.lower():
            return "sidearm", None
        time.sleep(1)
        yr = f"{season}-{(season + 1) % 100:02d}"
        r = fetch(f"{site}/sports/{s.presto_code}/{yr}/teams", retries=1)
        slugs = sorted(set(re.findall(rf"/sports/{s.presto_code}/{yr}/teams/([a-z0-9]+)", r.text)))
        if slugs:
            return "presto", slugs[0]
        time.sleep(4)
    return None, None


def find_live_key(site: str, name: str, sport: str) -> str | None:
    """Sidearm live-stats feeds are keyed by a short client name; try likely ones and verify the host."""
    host = _host(site).removeprefix("www.").removeprefix("athletics.")
    base = re.sub(r"[^a-z]", "", name.lower())
    first = host.split(".")[0]
    candidates = dict.fromkeys([base, base + "u", base + "college", first, re.sub(r"(athletics|sports)$", "", first)])
    for key in candidates:
        if not key:
            continue
        r = fetch(f"{LIVESTATS_BASE}/{key}/{sport}/game.json", params={"detail": "game"}, retries=1)
        if r.status_code == 200 and r.text.startswith("{"):
            client_host = (r.json().get("Game") or {}).get("ClientHostname") or ""
            if client_host and (client_host.removeprefix("www.") in _host(site) or host in client_host):
                return key
        time.sleep(0.5)
    return None


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    existing = json.loads(OUT.read_text()) if OUT.exists() else []
    known = {s["id"]: s for s in existing}
    out = []
    for slug, s in sorted(collect_schools().items(), key=lambda kv: kv[1]["name"]):
        prev = known.get(slug) or next((k for k in existing if k["site"] == s["site"]), {})
        entry = {
            "id": prev.get("id") or _slug(s["name"]),
            "name": prev.get("name") or s["name"],
            "full_name": s["full_name"],
            "abbreviation": prev.get("abbreviation") or _abbreviation(s["name"]),
            "site": s["site"],
            "state": s["state"],
            "aliases": prev.get("aliases", []),
            "platforms": prev.get("platforms") or {},
            "live_key": prev.get("live_key"),
        }
        try:
            for sport in sorted(s["sports"]):
                if not (entry["platforms"].get(sport) or {}).get("platform"):
                    platform, slug = detect_platform(s["site"], sport)
                    entry["platforms"][sport] = {"platform": platform, "presto_slug": slug}
                    log.info("%s %s: %s %s", s["name"], sport, platform, slug or "")
            if "live_key" not in prev and any(p["platform"] == "sidearm" for p in entry["platforms"].values()):
                entry["live_key"] = find_live_key(s["site"], s["name"], sorted(s["sports"])[0])
                log.info("%s live key: %s", s["name"], entry["live_key"])
        except Exception:  # a flaky site shouldn't lose everything; rerun to fill the gap
            log.exception("Discovery failed for %s", s["name"])
        out.append(entry)
        # Save as we go so a rerun resumes instead of starting over.
        OUT.write_text(json.dumps(out + [v for k, v in known.items() if k not in {e["id"] for e in out}],
                                  indent=1) + "\n")
    log.info("Wrote %d schools to %s", len(out), OUT)


if __name__ == "__main__":
    main()
