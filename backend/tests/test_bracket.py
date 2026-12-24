from bs4 import BeautifulSoup

from oac import bracket
from oac.config import CONFERENCES
from oac.scrape import boxscore, calendar


def team(tid):
    return {"id": tid, "name": tid.title()}


def game(gid, day, home, away, hs, as_, note=None):
    winner = None if hs is None or hs == as_ else ("home" if hs > as_ else "away")
    return {"id": gid, "start_time": f"{day}T19:00:00", "start_utc": None, "time_tba": False,
            "status": "final" if hs is not None else "scheduled", "home": team(home), "away": team(away),
            "home_score": hs, "away_score": as_, "winner": winner, "result_note": note}


TABLE = [{"team": team(t), "rank": i + 1} for i, t in enumerate(["onu", "ott", "wil", "mou", "cap", "bw", "mar"])]


def names(m):
    return [(s["team"] or {}).get("id") or s["label"] for s in (m["home"], m["away"])]


def test_projected_bracket_from_table():
    b = bracket.build([], TABLE, ["2026-11-03", "2026-11-05", "2026-11-08"], {}, projected_ok=True)
    assert b["status"] == "projected" and b["size"] == 6
    qf, sf, final = (r["matches"] for r in b["rounds"])
    assert [names(m) for m in qf] == [["mou", "cap"], ["wil", "bw"]]          # 4v5, 3v6
    assert [names(m) for m in sf] == [["onu", "QF1 winner"], ["ott", "QF2 winner"]]
    assert names(final[0]) == ["SF1 winner", "SF2 winner"]


def test_completed_bracket_with_shootouts():
    games = [
        game(1, "2025-11-04", "mou", "bw", 4, 2),
        game(2, "2025-11-04", "wil", "cap", 1, 1),
        game(3, "2025-11-06", "onu", "mou", 4, 1),
        game(4, "2025-11-06", "ott", "wil", 4, 1),
        game(5, "2025-11-09", "onu", "ott", 0, 0),
    ]
    b = bracket.build(games, TABLE, [], {2: {"home": 3, "away": 2}, 5: {"home": 4, "away": 5}}, projected_ok=False)
    assert b["status"] == "complete" and b["champion"]["id"] == "ott"
    qf, sf, _ = (r["matches"] for r in b["rounds"])
    # Each quarterfinal sits beside the semifinal its winner reached.
    assert [names(m) for m in qf] == [["mou", "bw"], ["wil", "cap"]]
    assert qf[1]["winner"] == "home" and qf[1]["home"]["pens"] == 3


def test_in_progress_fills_next_round():
    games = [game(1, "2026-11-03", "mou", "cap", 2, 0), game(2, "2026-11-03", "wil", "bw", None, None)]
    b = bracket.build(games, TABLE, ["2026-11-05", "2026-11-08"], {}, projected_ok=True)
    assert b["status"] == "in_progress"
    sf = b["rounds"][1]["matches"]
    assert names(sf[0]) == ["onu", "mou"]           # 1 seed meets the 4v5 winner
    assert names(sf[1]) == ["ott", "QF2 winner"]


def test_untagged_tournament_games_are_marked():
    def g(day, home, away, conf):
        return {"start_time": f"{day}T19:00:00", "home_team_id": home, "away_team_id": away,
                "is_conference": conf, "is_postseason": 0, "tournament": None}
    games = [g("2023-10-28", "onu", "ott", 1), g("2023-10-31", "mou", "mar", 0), g("2023-09-02", "onu", "mou", 0),
             {**g("2023-11-11", "onu", None, 0), "is_postseason": 1}]
    calendar.mark_postseason(games, {"onu", "ott", "mou", "mar"}, CONFERENCES["oac"])
    assert [x["tournament"] for x in games] == [None, "OAC Tournament", None, "NCAA Tournament"]
    assert games[1]["conference_id"] == "oac"


def test_shootout_tally():
    html = """<table><caption>Period 5 Plays</caption>
      <tr><td>x</td><td>Shootout attempt by ONU Foster, Gage MISSED [Stocks, Xavier].</td></tr>
      <tr><td>x</td><td>Shootout attempt by OTT Boettcher, Drew MADE [Zurmehly, Carson].</td></tr>
      <tr><td>x</td><td>Shootout attempt by ONU McMahon, Aidan MADE [Stocks, Xavier].</td></tr></table>"""
    sides = {"ONU": "home", "OTT": "away"}
    assert boxscore._shootout(BeautifulSoup(html, "html.parser"), sides.get) == {"home": 1, "away": 1}
