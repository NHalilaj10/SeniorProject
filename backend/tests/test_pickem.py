from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("OAC_SCHEDULER", "0")
    monkeypatch.setattr("oac.config.DB_PATH", tmp_path / "p.db")
    from oac import api, db

    conn = db.connect()
    db.init_db(conn)
    soon = (datetime.now(timezone.utc) + timedelta(days=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
    past = (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
    from oac.config import current_season
    for gid, start, status, hs, as_ in (("future", soon, "scheduled", None, None), ("done", past, "final", 2, 1)):
        conn.execute(
            """INSERT INTO games (id, sport, season, source, start_time, start_utc, home_team_id, home_name,
                   away_team_id, away_name, status, home_score, away_score)
               VALUES (?, 'msoc', ?, 'oac', ?, ?, 'mount-union', 'Mount Union', 'capital', 'Capital', ?, ?, ?)""",
            (gid, current_season(), start[:19], start, status, hs, as_))
    conn.commit()
    conn.close()
    with TestClient(api.app) as c:
        yield c


def make_user(client, nick):
    u = client.post("/pickem/users", json={"nickname": nick}).json()
    return {"X-User-Id": u["id"], "X-User-Secret": u["secret"]}


def test_scoring_rules():
    from oac.pickem import points_for
    assert points_for(2, 1, 2, 1) == 3
    assert points_for(3, 0, 2, 1) == 1
    assert points_for(1, 1, 0, 0) == 1
    assert points_for(0, 2, 2, 1) == 0


def test_picks_lock_and_leaderboard(client):
    alice = make_user(client, "Alice")
    assert client.post("/pickem/users", json={"nickname": "alice"}).status_code == 409      # nicknames are unique
    assert client.post("/pickem/users", json={"nickname": "sh!t"}).status_code == 422
    assert client.put("/pickem/predictions/future", json={"home": 1, "away": 0}, headers=alice).status_code == 200
    assert client.put("/pickem/predictions/done", json={"home": 2, "away": 1}, headers=alice).status_code == 409
    assert client.put("/pickem/predictions/future", json={"home": 1, "away": 0},
                      headers={**alice, "X-User-Secret": "wrong"}).status_code == 401

    # Score a finished game directly (it locked before anyone could pick through the API).
    from oac import db
    conn = db.connect()
    conn.execute("INSERT INTO pickem_predictions VALUES (?, 'done', 2, 1, 'now')", (alice["X-User-Id"],))
    conn.commit()
    board = client.get("/pickem/leaderboard", headers={"X-User-Id": alice["X-User-Id"]}).json()
    assert board["rows"][0]["points"] == 3 and board["me"]["rank"] == 1


def test_groups(client):
    owner, friend = make_user(client, "Owner"), make_user(client, "Friend")
    group = client.post("/pickem/groups", json={"name": "Team chat"}, headers=owner).json()
    assert client.post("/pickem/groups/join", json={"code": group["code"]}, headers=friend).status_code == 200
    assert client.get("/pickem/groups", headers=friend).json()[0]["members"] == 2
    assert client.delete("/pickem/me", headers=friend).json() == {"ok": True}
    assert client.get("/pickem/groups", headers=owner).json()[0]["members"] == 1
