import json
from pathlib import Path

from bs4 import BeautifulSoup

from oac.config import CONFERENCES, team_id_for
from oac.scrape import boxscore, calendar, presto, sidearm, standings
from oac.util import display_name, minutes_from_clock, name_key, parse_record, split_pair

FIXTURES = Path(__file__).parent / "fixtures"


def soup(name):
    return BeautifulSoup((FIXTURES / name).read_text(), "html.parser")


def test_name_helpers():
    assert display_name("Skladany, Mathew") == "Mathew Skladany"
    assert display_name("  Wil\n   Baker ") == "Wil Baker"
    assert name_key("Skladany, Mathew") == name_key("Mathew Skladany") == "mathewskladany"
    assert name_key("José Núñez Jr.") == "josenunez"


def test_number_helpers():
    assert split_pair("22-1") == (22, 1)
    assert split_pair("10/0", "/") == (10, 0)
    assert minutes_from_clock("929:11") == 929.18
    assert parse_record("6-2") == (6, 2, 0)
    assert parse_record("10-4-4") == (10, 4, 4)


def test_sidearm_stats():
    page = soup("sidearm_stats.html")
    assert sidearm._title_matches(page, 2025)
    assert not sidearm._title_matches(page, 2024)

    field = sidearm.parse_field_players(page)
    top = field[0]
    assert top["name"] == "Mathew Skladany" and top["ext_id"] == "11866"
    assert (top["goals"], top["assists"], top["points"], top["minutes"]) == (4, 3, 11, 1557)
    assert all("team" not in p["name"].lower() for p in field)

    keepers = sidearm.parse_keepers(page)
    teran = next(k for k in keepers if k["name"] == "Diego Teran")
    assert (teran["goals_against"], teran["saves"], teran["shutouts"]) == (23, 45, 1)

    team = sidearm.parse_team_stats(page)
    assert team["shots"] == 291 and team["shots_on_goal"] == 126 and team["corners"] == 87


def test_sidearm_roster():
    players = sidearm.parse_roster(soup("sidearm_roster.html"), "https://athletics.mountunion.edu")
    first = players[0]
    assert first["name"] == "Jacob Wieland"
    assert first["position"] == "GK" and first["class_year"] == "Sr." and first["jersey"] == "0"
    assert first["photo_url"].startswith("https://athletics.mountunion.edu/images/")


def test_presto_roster():
    players = presto.parse_roster(soup("presto_roster.html"), "https://www.onusports.com")
    luca = players[0]
    assert luca["name"] == "Luca Chiappetta"
    assert (luca["jersey"], luca["position"], luca["class_year"], luca["height"]) == ("0", "GK", "Fr.", "6-4")
    assert luca["hometown"] == "Atlanta, Ga." and luca["high_school"] == "International"


def test_standings():
    rows = standings.parse((FIXTURES / "standings.html").read_text())
    assert rows[0]["team_id"] == "ohio-northern"
    assert (rows[0]["conf_wins"], rows[0]["conf_losses"], rows[0]["conf_ties"], rows[0]["points"]) == (5, 0, 1, 16)
    assert len(rows) == 9


def test_calendar_normalises_home_and_away():
    events = json.loads((FIXTURES / "calendar.json").read_text())
    games, branding = calendar.parse_events(events, 2026, CONFERENCES["oac"], "msoc")
    by_id = {g["id"]: g for g in games}

    # Wilmington hosting Mount Union, lost 1-3.
    g = by_id["msoc-2026-10-24-mount-union-wilmington"]
    assert (g["home_team_id"], g["away_team_id"]) == ("wilmington", "mount-union")
    assert (g["home_score"], g["away_score"], g["status"]) == (1, 3, "final")
    assert g["is_conference"] == 1 and g["conference_id"] == "oac"
    assert g["boxscore_url"].startswith("https://oac.org/boxscore.aspx")

    # Capital's scrimmage at Chatham: an away game, exhibition, not a conference game.
    s = next(g for g in games if g["away_team_id"] == "capital")
    assert s["is_exhibition"] == 1 and s["conference_id"] is None

    # "Ohio Athletic Conference" tournament placeholders are skipped.
    assert all("Athletic Conference" not in g["home_name"] + g["away_name"] for g in games)
    assert branding["wilmington"]["color"]


def test_boxscore():
    detail = boxscore.parse((FIXTURES / "boxscore.html").read_text(), "Wilmington", "Mount Union")
    assert detail["home"]["score"] == 1 and detail["away"]["score"] == 3
    first = detail["goals"][0]
    assert (first["minute"], first["side"], first["scorer"], first["assists"]) == (17, "away", "Amir Spratt",
                                                                                   ["Dom Kustura"])
    assert [c["type"] for c in detail["cards"]] == ["yellow", "yellow", "red"]
    shots = next(s for s in detail["team_stats"] if s["label"] == "Shots")
    assert (shots["home"], shots["away"]) == (17, 16)
    assert len(detail["lineups"]["home"]["starters"]) == 11
    assert detail["lineups"]["away"]["starters"][0]["name"] == "Jackson Callender"


def test_boxscore_with_sides_swapped():
    # Asking with home/away reversed must not flip who scored.
    detail = boxscore.parse((FIXTURES / "boxscore.html").read_text(), "Mount Union", "Wilmington")
    assert detail["home"]["score"] == 3
    assert detail["goals"][0]["side"] == "home"


def test_live_feed_matching():
    from oac.scrape import live

    game = {"start_time": "2026-10-28T19:00:00", "home_team_id": "mount-union", "home_name": "Mount Union",
            "away_team_id": "muskingum", "away_name": "Muskingum"}
    feed = {"Date": "10/28/2026", "HasStarted": True, "IsComplete": False, "Period": 2, "ClockSeconds": 3725,
            "HomeTeam": {"Name": "Mount Union", "Score": 2}, "VisitingTeam": {"Name": "Muskingum", "Score": 1}}
    assert live.match(feed, game) == {"status": "live", "home_score": 2, "away_score": 1, "period": 2,
                                      "clock_seconds": 3725}

    # Feed lists the sides the other way round: scores must follow the teams.
    flipped = {**feed, "HomeTeam": feed["VisitingTeam"], "VisitingTeam": feed["HomeTeam"]}
    assert live.match(flipped, game)["home_score"] == 2

    # A feed still showing a different day's game is ignored.
    assert live.match({**feed, "Date": "10/24/2026"}, game) is None
    assert live.match({**feed, "HasStarted": False}, game) is None


def test_name_matching_respects_state_qualifiers():
    assert team_id_for("University of Mount Union") == "mount-union"
    assert team_id_for("Wilmington (Ohio)") == "wilmington"
    assert team_id_for("Wilmington (Del.)") is None
    assert team_id_for("Mount Union Purple Raiders Club") is None   # no substring matches


def test_standings_with_games_played_columns():
    # 2021–2024 pages put "GP" columns before each record; those must not be read as records.
    html = """<table><thead><tr><th>School</th><th>Conf. GP</th><th>Conf. Record</th><th>Conf. Win %</th>
      <th>Overall GP</th><th>Overall Record</th><th>Overall Win %</th></tr></thead><tbody><tr>
      <td>Ohio Northern</td><td>9</td><td>8-0-1</td><td>.944</td><td>22</td><td>13-4-5</td><td>.705</td></tr></tbody></table>"""
    row = standings.parse(html)[0]
    assert (row["conf_wins"], row["conf_losses"], row["conf_ties"], row["points"]) == (8, 0, 1, 25)
    assert (row["overall_wins"], row["overall_losses"], row["overall_ties"]) == (13, 4, 5)


def test_standings_with_seed_notes_after_team_name():
    # HCAC appends notes after the team link ("#1 Seed", "Regular Season Champions (#1 Seed)").
    html = """<table><thead><tr><th>School</th><th>Conf</th><th>Overall</th></tr></thead><tbody>
      <tr><td><a href="/schedule.aspx?schedule=1">Rose-Hulman</a> #1 Seed</td><td>8-0-1</td><td>10-5-3</td></tr>
      <tr><td><a href="/schedule.aspx?schedule=2">Manchester</a> Regular Season Champions (#1 Seed)</td>
          <td>6-0-3</td><td>10-1-8</td></tr></tbody></table>"""
    rows = standings.parse(html)
    assert [r["team_id"] for r in rows] == ["rose-hulman", "manchester"]
    assert (rows[0]["conf_wins"], rows[0]["points"], rows[0]["overall_wins"]) == (8, 25, 10)
