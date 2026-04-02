# api.py
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import sqlite3
from typing import List, Optional
from pydantic import BaseModel
from datetime import datetime

app = FastAPI(title="OAC Soccer API", version="1.0.0")

# Enable CORS for React Native
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify your app's domain
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_PATH = "soccer_oac.db"

# Response models (data structures)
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

# Helper function to get database connection
def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row  # Return rows as dictionaries
    return conn

# Routes
@app.get("/")
def read_root():
    return {
        "message": "OAC Soccer API",
        "status": "active",
        "version": "1.0.0",
        "endpoints": [
            "/standings/{season}",
            "/matches/{season}",
            "/matches/team/{team_name}",
            "/teams"
        ]
    }

@app.get("/standings/{season}", response_model=List[StandingItem])
def get_standings(season: str = "2024-25"):
    """Get conference standings for a specific season"""
    conn = get_db()
    cursor = conn.cursor()
    
    cursor.execute("""
        SELECT team_name, conference_record, points, overall_record
        FROM Standings
        WHERE season = ?
        ORDER BY points DESC
    """, (season,))
    
    results = cursor.fetchall()
    conn.close()
    
    if not results:
        raise HTTPException(status_code=404, detail=f"No standings found for season {season}")
    
    return [
        StandingItem(
            team_name=row['team_name'],
            conference_record=row['conference_record'],
            points=row['points'],
            overall_record=row['overall_record']
        ) for row in results
    ]

@app.get("/matches/{season}", response_model=List[Match])
def get_matches(season: str = "2024-25", limit: int = 100):
    """Get all matches for a specific season"""
    conn = get_db()
    cursor = conn.cursor()
    
    cursor.execute("""
        SELECT match_id, season, date, home_team, away_team, 
               home_score, away_score, match_url
        FROM Matches
        WHERE season = ?
        ORDER BY date DESC
        LIMIT ?
    """, (season, limit))
    
    results = cursor.fetchall()
    conn.close()
    
    if not results:
        raise HTTPException(status_code=404, detail=f"No matches found for season {season}")
    
    return [
        Match(
            match_id=row['match_id'],
            season=row['season'],
            date=row['date'],
            home_team=row['home_team'],
            away_team=row['away_team'],
            home_score=row['home_score'],
            away_score=row['away_score'],
            match_url=row['match_url']
        ) for row in results
    ]

@app.get("/matches/team/{team_name}", response_model=List[Match])
def get_team_matches(team_name: str, season: str = "2024-25"):
    """Get all matches for a specific team"""
    conn = get_db()
    cursor = conn.cursor()
    
    cursor.execute("""
        SELECT match_id, season, date, home_team, away_team, 
               home_score, away_score, match_url
        FROM Matches
        WHERE season = ? 
        AND (home_team = ? OR away_team = ?)
        ORDER BY date DESC
    """, (season, team_name, team_name))
    
    results = cursor.fetchall()
    conn.close()
    
    if not results:
        raise HTTPException(
            status_code=404, 
            detail=f"No matches found for {team_name} in season {season}"
        )
    
    return [
        Match(
            match_id=row['match_id'],
            season=row['season'],
            date=row['date'],
            home_team=row['home_team'],
            away_team=row['away_team'],
            home_score=row['home_score'],
            away_score=row['away_score'],
            match_url=row['match_url']
        ) for row in results
    ]

@app.get("/teams", response_model=List[TeamBasic])
def get_teams():
    """Get all teams from standings"""
    conn = get_db()
    cursor = conn.cursor()
    
    cursor.execute("SELECT DISTINCT team_name FROM Standings ORDER BY team_name")
    results = cursor.fetchall()
    conn.close()
    
    return [TeamBasic(team_name=row['team_name']) for row in results]

@app.get("/health")
def health_check():
    """Check if API and database are working"""
    try:
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*) as count FROM Matches")
        match_count = cursor.fetchone()['count']
        cursor.execute("SELECT COUNT(*) as count FROM Standings")
        standings_count = cursor.fetchone()['count']
        conn.close()
        
        return {
            "status": "healthy",
            "database": "connected",
            "matches_count": match_count,
            "standings_count": standings_count
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Database error: {str(e)}")