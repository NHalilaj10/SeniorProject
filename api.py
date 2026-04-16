# api.py
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import sqlite3
from typing import List, Optional
from pydantic import BaseModel

app = FastAPI(title="OAC Soccer API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_PATH = "soccer_oac.db"


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


# ── Pydantic models ────────────────────────────────────────────────────────────

class StandingItem(BaseModel):
    team_name: str
    conference_record: str
    points: int
    overall_record: str

class Match(BaseModel):
    match_id: int
    season: str
    date: str
    home_team: str
    away_team: str
    home_score: Optional[int]
    away_score: Optional[int]
    match_url: Optional[str]

class TeamBasic(BaseModel):
    team_name: str

class TeamStats(BaseModel):
    team_name: str
    season: str
    goals: Optional[int]
    goals_per_game: Optional[float]
    shots: Optional[int]
    shots_per_game: Optional[float]
    shots_percentage: Optional[float]
    shots_on_goal: Optional[str]
    shots_on_goal_percentage: Optional[float]
    yellow_cards: Optional[int]
    red_cards: Optional[int]
    assists: Optional[int]
    saves: Optional[int]
    fouls: Optional[int]
    corner_kicks: Optional[int]
    penalty_kicks: Optional[str]
    goals_against: Optional[int]
    shots_against: Optional[int]
    penalty_kicks_against: Optional[str]

class Player(BaseModel):
    player_name: str
    team_name: str
    season: str
    jersey_number: Optional[str]
    position: Optional[str]
    year: Optional[str]
    height: Optional[str]
    hometown: Optional[str]
    high_school: Optional[str]

class PlayerStats(BaseModel):
    player_name: str
    team_name: str
    season: str
    games_played: Optional[int]
    games_started: Optional[int]
    minutes: Optional[int]
    goals: Optional[int]
    assists: Optional[int]
    points: Optional[int]
    shots: Optional[int]
    shot_percentage: Optional[float]
    shots_on_goal: Optional[int]
    sog_percentage: Optional[float]
    yellow_red_cards: Optional[str]
    game_winners: Optional[int]
    penalty_kicks: Optional[str]

class GoalkeeperStats(BaseModel):
    player_name: str
    team_name: str
    season: str
    games_played: Optional[int]
    games_started: Optional[int]
    minutes: Optional[float]
    goals_against: Optional[int]
    goals_against_avg: Optional[float]
    saves: Optional[int]
    save_percentage: Optional[float]
    wins: Optional[int]
    losses: Optional[int]
    ties: Optional[int]
    shutouts: Optional[str]
    shots_faced: Optional[int]


# ── Root / health ──────────────────────────────────────────────────────────────

@app.get("/")
def read_root():
    return {
        "message": "OAC Soccer API",
        "status": "active",
        "version": "1.0.0",
        "endpoints": [
            "GET /standings/{season}",
            "GET /matches/{season}",
            "GET /matches/team/{team_name}?season=",
            "GET /teams",
            "GET /teams/{team_name}/stats/{season}",
            "GET /teams/{team_name}/roster/{season}",
            "GET /players/{player_name}/stats?season=&team=",
            "GET /players/top/goals/{season}",
            "GET /players/top/assists/{season}",
            "GET /goalkeepers/{season}",
            "GET /health",
        ]
    }

@app.get("/health")
def health_check():
    try:
        conn = get_db()
        cursor = conn.cursor()
        counts = {}
        for table in ("Matches", "Standings", "Players", "PlayerStats", "GoalkeeperStats", "TeamStats"):
            cursor.execute(f"SELECT COUNT(*) as c FROM {table}")
            counts[table.lower()] = cursor.fetchone()["c"]
        conn.close()
        return {"status": "healthy", "database": "connected", **counts}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Database error: {str(e)}")


# ── Standings ──────────────────────────────────────────────────────────────────

@app.get("/standings/{season}", response_model=List[StandingItem])
def get_standings(season: str):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT team_name, conference_record, points, overall_record
        FROM Standings WHERE season = ?
        ORDER BY points DESC
    """, (season,))
    results = cursor.fetchall()
    conn.close()
    if not results:
        raise HTTPException(status_code=404, detail=f"No standings for season {season}")
    return [dict(r) for r in results]


# ── Matches ────────────────────────────────────────────────────────────────────

@app.get("/matches/{season}", response_model=List[Match])
def get_matches(season: str, limit: int = 200):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT match_id, season, date, home_team, away_team,
               home_score, away_score, match_url
        FROM Matches WHERE season = ?
        ORDER BY date ASC
        LIMIT ?
    """, (season, limit))
    results = cursor.fetchall()
    conn.close()
    if not results:
        raise HTTPException(status_code=404, detail=f"No matches for season {season}")
    return [dict(r) for r in results]

@app.get("/matches/team/{team_name}", response_model=List[Match])
def get_team_matches(team_name: str, season: str = "2024-25"):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT match_id, season, date, home_team, away_team,
               home_score, away_score, match_url
        FROM Matches
        WHERE season = ? AND (home_team = ? OR away_team = ?)
        ORDER BY date ASC
    """, (season, team_name, team_name))
    results = cursor.fetchall()
    conn.close()
    if not results:
        raise HTTPException(status_code=404, detail=f"No matches for {team_name} in {season}")
    return [dict(r) for r in results]


# ── Teams ──────────────────────────────────────────────────────────────────────

@app.get("/teams", response_model=List[TeamBasic])
def get_teams():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT DISTINCT team_name FROM Standings ORDER BY team_name")
    results = cursor.fetchall()
    conn.close()
    return [dict(r) for r in results]

@app.get("/teams/{team_name}/stats/{season}", response_model=TeamStats)
def get_team_stats(team_name: str, season: str):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT * FROM TeamStats WHERE team_name = ? AND season = ?
    """, (team_name, season))
    row = cursor.fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=404, detail=f"No stats for {team_name} in {season}")
    return dict(row)

@app.get("/teams/{team_name}/roster/{season}", response_model=List[Player])
def get_team_roster(team_name: str, season: str):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT * FROM Players WHERE team_name = ? AND season = ?
        ORDER BY CAST(jersey_number AS INTEGER)
    """, (team_name, season))
    results = cursor.fetchall()
    conn.close()
    if not results:
        raise HTTPException(status_code=404, detail=f"No roster for {team_name} in {season}")
    return [dict(r) for r in results]


# ── Players ────────────────────────────────────────────────────────────────────

@app.get("/players/search", response_model=List[Player])
def search_players(name: str = "", team: str = "", season: str = "2024-25"):
    """Search players by name and/or team from the roster"""
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT * FROM Players
        WHERE season = ?
          AND (? = '' OR LOWER(player_name) LIKE LOWER(?))
          AND (? = '' OR LOWER(team_name) = LOWER(?))
        ORDER BY team_name, player_name
        LIMIT 100
    """, (season, name, f"%{name}%", team, team))
    results = cursor.fetchall()
    conn.close()
    return [dict(r) for r in results]

@app.get("/players/{player_name}/stats")
def get_player_stats(player_name: str, season: str = "2024-25", team: str = ""):
    conn = get_db()
    cursor = conn.cursor()
    params_with_team    = (player_name, season, team)
    params_without_team = (player_name, season)

    # Build alternate name: "First Last" <-> "Last, First"
    def flip_name(n):
        if ',' in n:
            last, first = n.split(',', 1)
            return f"{first.strip()} {last.strip()}"
        parts = n.strip().split(' ', 1)
        return f"{parts[1]}, {parts[0]}" if len(parts) == 2 else n

    alt_name = flip_name(player_name)

    def query(table, with_team):
        names = (player_name, alt_name)
        if with_team:
            cursor.execute(f"""
                SELECT * FROM {table}
                WHERE LOWER(player_name) IN (LOWER(?), LOWER(?))
                  AND season = ? AND LOWER(team_name) = LOWER(?)
            """, (*names, season, team))
        else:
            cursor.execute(f"""
                SELECT * FROM {table}
                WHERE LOWER(player_name) IN (LOWER(?), LOWER(?)) AND season = ?
            """, (*names, season))
        return cursor.fetchone()

    # Check position in Players table to decide which stats table to try first
    cursor.execute("""
        SELECT position FROM Players
        WHERE LOWER(player_name) IN (LOWER(?), LOWER(?)) AND season = ?
        LIMIT 1
    """, (player_name, alt_name, season))
    pos_row = cursor.fetchone()
    is_gk = pos_row and str(pos_row["position"]).upper() == "GK"

    first_table  = "GoalkeeperStats" if is_gk else "PlayerStats"
    second_table = "PlayerStats"     if is_gk else "GoalkeeperStats"
    first_type   = "goalkeeper"      if is_gk else "field"
    second_type  = "field"           if is_gk else "goalkeeper"

    row = query(first_table, bool(team))
    if row:
        conn.close()
        return {"type": first_type, **dict(row)}

    row = query(second_table, bool(team))
    conn.close()
    if row:
        return {"type": second_type, **dict(row)}

    raise HTTPException(status_code=404, detail=f"No stats for {player_name}")

@app.get("/players/top/goals/{season}", response_model=List[PlayerStats])
def top_scorers(season: str, limit: int = 10):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT * FROM PlayerStats WHERE season = ?
        ORDER BY goals DESC, assists DESC
        LIMIT ?
    """, (season, limit))
    results = cursor.fetchall()
    conn.close()
    if not results:
        raise HTTPException(status_code=404, detail=f"No player stats for {season}")
    return [dict(r) for r in results]

@app.get("/players/top/assists/{season}", response_model=List[PlayerStats])
def top_assisters(season: str, limit: int = 10):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT * FROM PlayerStats WHERE season = ?
        ORDER BY assists DESC, goals DESC
        LIMIT ?
    """, (season, limit))
    results = cursor.fetchall()
    conn.close()
    if not results:
        raise HTTPException(status_code=404, detail=f"No player stats for {season}")
    return [dict(r) for r in results]


# ── Goalkeepers ────────────────────────────────────────────────────────────────

@app.get("/goalkeepers/{season}", response_model=List[GoalkeeperStats])
def get_all_goalkeepers(season: str):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT * FROM GoalkeeperStats WHERE season = ?
        ORDER BY saves DESC
    """, (season,))
    results = cursor.fetchall()
    conn.close()
    if not results:
        raise HTTPException(status_code=404, detail=f"No goalkeeper stats for {season}")
    return [dict(r) for r in results]

@app.get("/teams/{team_name}/goalkeeper/{season}", response_model=List[GoalkeeperStats])
def get_team_goalkeeper(team_name: str, season: str):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT * FROM GoalkeeperStats WHERE team_name = ? AND season = ?
    """, (team_name, season))
    results = cursor.fetchall()
    conn.close()
    if not results:
        raise HTTPException(status_code=404, detail=f"No goalkeeper stats for {team_name} in {season}")
    return [dict(r) for r in results]
