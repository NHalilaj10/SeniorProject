import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture()
def client(tmp_path, monkeypatch):
    db_path = tmp_path / "test.db"
    monkeypatch.setenv("OAC_SCHEDULER", "0")
    monkeypatch.setattr("oac.config.DB_PATH", db_path)
    from oac import api, db, pipeline
    from oac.config import CONFERENCES
    from oac.scrape import calendar

    conn = db.connect()
    db.init_db(conn)
    conf = CONFERENCES["oac"]
    games, branding = calendar.parse_events(json.loads((FIXTURES / "calendar.json").read_text()), 2026, conf, "msoc")
    calendar.save(conn, conf, "msoc", 2026, games, branding)
    # The three-event sample only lists Mount Union as an opponent; in full data it appears as a member.
    conn.execute("INSERT INTO memberships VALUES (2026, 'msoc', 'oac', 'mount-union')")
    pipeline.save_team_season(conn, "mount-union", "msoc", 2026, {
        "roster": [{"name": "Amir Spratt", "ext_id": "1", "jersey": "9", "position": "F", "class_year": "Jr."}],
        "field": [{"name": "Spratt, Amir", "ext_id": "1", "jersey": "9", "games_played": 15, "games_started": 15,
                   "minutes": 1007, "goals": 9, "assists": 5, "points": 23, "shots": 26, "shots_on_goal": 18,
                   "yellow_cards": 2, "red_cards": 1, "game_winners": 1, "pk_goals": 0, "pk_attempts": 0}],
        "keepers": [], "team": {"shots": 200},
    })
    conn.close()
    with TestClient(api.app) as c:
        yield c


def test_games_and_detail(client):
    games = client.get("/games", params={"season": 2026}).json()
    assert [g["id"] for g in games] == ["msoc-2026-10-24-mount-union-wilmington"]  # scrimmage hidden
    g = games[0]
    assert g["home"]["name"] == "Wilmington" and g["away"]["id"] == "mount-union"
    assert g["status"] == "final" and g["winner"] == "away"

    with_scrimmages = client.get("/games", params={"season": 2026, "include_exhibitions": True}).json()
    assert len(with_scrimmages) == 2


def test_standings_fall_back_to_results(client):
    table = client.get("/standings", params={"season": 2026}).json()["table"]
    top = table[0]
    assert top["team"]["id"] == "mount-union" and top["points"] == 3 and top["goal_diff"] == 2


def test_player_linking_and_career(client):
    hits = client.get("/players/search", params={"q": "spratt"}).json()
    assert len(hits) == 1
    player = client.get(f"/players/{hits[0]['id']}").json()
    assert player["seasons"][0]["stats"]["goals"] == 9
    assert player["bio"]["position"] == "F"
    assert player["career"]["stats"]["goals"] == 9


def test_leaders(client):
    data = client.get("/leaders", params={"stat": "goals", "season": 2026}).json()
    assert data["leaders"][0]["player"]["name"] == "Amir Spratt"
    assert client.get("/leaders", params={"stat": "bogus"}).status_code == 422


def test_team_overview(client):
    team = client.get("/teams/mount-union", params={"season": 2026}).json()
    assert team["record"]["overall"]["wins"] == 1
    assert team["leaders"]["goals"][0]["value"] == 9
    assert client.get("/teams/nope").status_code == 404


def test_cross_conference_game_keeps_its_result(tmp_path, monkeypatch):
    """An OAC-vs-HCAC game listed as final by one calendar and unscored by the other stays final."""
    monkeypatch.setattr("oac.config.DB_PATH", tmp_path / "x.db")
    from oac import db
    from oac.config import CONFERENCES
    from oac.scrape import calendar

    conn = db.connect()
    db.init_db(conn)
    base = {"id": "msoc-2026-09-01-mount-st-joseph-wilmington", "sport": "msoc", "season": 2026, "conference_id": None,
            "start_time": "2026-09-01T19:00:00", "start_utc": None, "time_tba": 0, "home_team_id": "wilmington",
            "home_name": "Wilmington", "home_logo": None, "away_team_id": "mount-st-joseph",
            "away_name": "Mount St. Joseph", "away_logo": None, "neutral": 0, "location": None, "is_conference": 0,
            "is_postseason": 0, "is_exhibition": 0, "tournament": None, "result_note": None, "boxscore_url": None,
            "livestats_url": None, "recap_url": None, "video_url": None}
    calendar.save(conn, CONFERENCES["oac"], "msoc", 2026,
                  [{**base, "source": "oac", "status": "final", "home_score": 2, "away_score": 1}], {})
    calendar.save(conn, CONFERENCES["hcac"], "msoc", 2026,
                  [{**base, "source": "hcac", "status": "scheduled", "home_score": None, "away_score": None}], {})
    row = conn.execute("SELECT status, home_score FROM games").fetchone()
    assert (row["status"], row["home_score"]) == ("final", 2)


def test_notification_events():
    from oac import notify
    g = {"id": "g", "sport": "msoc", "status": "live", "home_team_id": "mount-union", "away_team_id": "muskingum",
         "home_name": "Mount Union", "away_name": "Muskingum", "home_score": 1, "away_score": 0, "clock_seconds": 1500,
         "result_note": None}
    events = notify.detect({"status": "scheduled", "home_score": None, "away_score": None}, g)
    assert [e["type"] for e in events] == ["kickoff", "goal"]
    assert events[1]["body"] == "Mount Union 1-0 Muskingum (26')"
    final = {**g, "status": "final", "home_score": 2, "away_score": 0}
    assert [e["type"] for e in notify.detect({"status": "live", "home_score": 1, "away_score": 0}, final)] == ["goal", "final"]
    assert notify.detect({"status": "final", "home_score": 2, "away_score": 0}, final) == []   # nothing new


def test_device_registration(client):
    token = "ExponentPushToken[abc123def456]"
    r = client.post("/devices", json={"token": token, "teams": ["mount-union", "not-a-team"], "players": [1]})
    assert r.status_code == 200 and r.json()["teams"] == ["mount-union"]
    assert client.post("/devices", json={"token": "nope"}).status_code == 422
    assert client.delete(f"/devices/{token}").json() == {"ok": True}


def test_awards_and_records(client):
    awards = client.get("/awards", params={"sport": "msoc", "conference": "oac", "season": 2026}).json()
    assert awards["player"][0]["name"] == "Amir Spratt" and awards["player"][0]["team"]["id"] == "mount-union"
    records = client.get("/records", params={"sport": "msoc", "conference": "oac"}).json()
    assert records["biggest_wins"][0]["home"]["name"] == "Wilmington"
