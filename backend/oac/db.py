import sqlite3
from contextlib import contextmanager
from pathlib import Path

from . import config
from .config import CONFERENCES, TEAMS

SCHEMA = """
CREATE TABLE IF NOT EXISTS conferences (
    id     TEXT PRIMARY KEY,
    name   TEXT NOT NULL,
    short  TEXT NOT NULL,
    site   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS teams (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    full_name     TEXT NOT NULL,
    abbreviation  TEXT NOT NULL,
    site          TEXT NOT NULL,
    state         TEXT,
    color         TEXT,
    text_color    TEXT,
    logo_url      TEXT,
    location      TEXT
);

-- Which conference each team played in, per season and sport (from the conference calendars).
CREATE TABLE IF NOT EXISTS memberships (
    season         INTEGER NOT NULL,
    sport          TEXT NOT NULL,
    conference_id  TEXT NOT NULL REFERENCES conferences(id),
    team_id        TEXT NOT NULL REFERENCES teams(id),
    PRIMARY KEY (season, sport, team_id)
);

CREATE TABLE IF NOT EXISTS games (
    id              TEXT PRIMARY KEY,         -- sport-date-teamA-teamB, stable across conference sites
    sport           TEXT NOT NULL,
    season          INTEGER NOT NULL,
    conference_id   TEXT REFERENCES conferences(id),   -- set for conference games and conference tournaments
    source          TEXT NOT NULL,            -- conference calendar that last listed the game
    start_time      TEXT NOT NULL,            -- local Eastern time, ISO 8601
    start_utc       TEXT,
    time_tba        INTEGER NOT NULL DEFAULT 0,
    home_team_id    TEXT REFERENCES teams(id),
    home_name       TEXT NOT NULL,
    home_logo       TEXT,
    away_team_id    TEXT REFERENCES teams(id),
    away_name       TEXT NOT NULL,
    away_logo       TEXT,
    neutral         INTEGER NOT NULL DEFAULT 0,
    location        TEXT,
    is_conference   INTEGER NOT NULL DEFAULT 0,
    is_postseason   INTEGER NOT NULL DEFAULT 0,
    is_exhibition   INTEGER NOT NULL DEFAULT 0,
    tournament      TEXT,
    status          TEXT NOT NULL,            -- scheduled | live | final | canceled | postponed
    home_score      INTEGER,
    away_score      INTEGER,
    result_note     TEXT,
    period          INTEGER,
    clock_seconds   INTEGER,
    boxscore_url    TEXT,
    livestats_url   TEXT,
    recap_url       TEXT,
    video_url       TEXT,
    updated_at      TEXT
);
CREATE INDEX IF NOT EXISTS idx_games_day ON games(sport, substr(start_time, 1, 10));
CREATE INDEX IF NOT EXISTS idx_games_season ON games(sport, season, start_time);
CREATE INDEX IF NOT EXISTS idx_games_home ON games(home_team_id, sport, season);
CREATE INDEX IF NOT EXISTS idx_games_away ON games(away_team_id, sport, season);

CREATE TABLE IF NOT EXISTS game_details (
    game_id     TEXT PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
    payload     TEXT NOT NULL,               -- parsed box score, JSON
    is_final    INTEGER NOT NULL DEFAULT 0,
    fetched_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS postseason_dates (
    season         INTEGER NOT NULL,
    sport          TEXT NOT NULL,
    conference_id  TEXT NOT NULL,
    day            TEXT NOT NULL,
    competition    TEXT NOT NULL,            -- conference | ncaa
    label          TEXT,
    PRIMARY KEY (season, sport, conference_id, day, competition)
);

CREATE TABLE IF NOT EXISTS standings (
    season         INTEGER NOT NULL,
    sport          TEXT NOT NULL,
    conference_id  TEXT NOT NULL REFERENCES conferences(id),
    team_id        TEXT NOT NULL REFERENCES teams(id),
    rank           INTEGER,
    conf_wins      INTEGER, conf_losses INTEGER, conf_ties INTEGER,
    points         INTEGER,
    overall_wins   INTEGER, overall_losses INTEGER, overall_ties INTEGER,
    updated_at     TEXT,
    PRIMARY KEY (season, sport, conference_id, team_id)
);

CREATE TABLE IF NOT EXISTS players (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    team_id   TEXT NOT NULL REFERENCES teams(id),
    sport     TEXT NOT NULL,
    name      TEXT NOT NULL,
    name_key  TEXT NOT NULL,
    UNIQUE (team_id, sport, name_key)
);

CREATE TABLE IF NOT EXISTS player_seasons (
    player_id    INTEGER NOT NULL REFERENCES players(id),
    season       INTEGER NOT NULL,
    team_id      TEXT NOT NULL REFERENCES teams(id),
    jersey       TEXT,
    position     TEXT,
    class_year   TEXT,
    height       TEXT,
    weight       TEXT,
    hometown     TEXT,
    high_school  TEXT,
    photo_url    TEXT,
    bio_url      TEXT,
    on_roster    INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (player_id, season)
);

CREATE TABLE IF NOT EXISTS player_stats (
    player_id      INTEGER NOT NULL REFERENCES players(id),
    season         INTEGER NOT NULL,
    team_id        TEXT NOT NULL REFERENCES teams(id),
    games_played   INTEGER, games_started INTEGER, minutes INTEGER,
    goals          INTEGER, assists INTEGER, points INTEGER,
    shots          INTEGER, shots_on_goal INTEGER,
    yellow_cards   INTEGER, red_cards INTEGER,
    game_winners   INTEGER, pk_goals INTEGER, pk_attempts INTEGER,
    PRIMARY KEY (player_id, season)
);

CREATE TABLE IF NOT EXISTS keeper_stats (
    player_id      INTEGER NOT NULL REFERENCES players(id),
    season         INTEGER NOT NULL,
    team_id        TEXT NOT NULL REFERENCES teams(id),
    games_played   INTEGER, games_started INTEGER, minutes REAL,
    goals_against  INTEGER, saves INTEGER, shots_faced INTEGER,
    wins INTEGER, losses INTEGER, ties INTEGER, shutouts INTEGER,
    PRIMARY KEY (player_id, season)
);

CREATE TABLE IF NOT EXISTS team_stats (
    season              INTEGER NOT NULL,
    sport               TEXT NOT NULL,
    team_id             TEXT NOT NULL REFERENCES teams(id),
    shots               INTEGER, shots_against INTEGER,
    shots_on_goal       INTEGER, shots_on_goal_against INTEGER,
    corners             INTEGER, corners_against INTEGER,
    fouls               INTEGER, fouls_against INTEGER,
    yellow_cards        INTEGER, red_cards INTEGER,
    saves               INTEGER,
    updated_at          TEXT,
    PRIMARY KEY (season, sport, team_id)
);

CREATE TABLE IF NOT EXISTS meta (
    key   TEXT PRIMARY KEY,
    value TEXT
);
"""


def connect(path: Path | str | None = None) -> sqlite3.Connection:
    path = path or config.DB_PATH
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=30, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


@contextmanager
def session(path: Path | str | None = None):
    conn = connect(path)
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db(conn: sqlite3.Connection) -> None:
    from . import notify, pickem  # their tables live in the same database
    cols = {r["name"] for r in conn.execute("PRAGMA table_info(games)")}
    if cols and "sport" not in cols:
        raise RuntimeError("This database uses the old OAC-only layout. Point OAC_DB_PATH at a new file "
                           "(the default is data/ohio-d3.db) and run `python -m oac.cli backfill`.")
    conn.executescript(SCHEMA)
    notify.init(conn)
    pickem.init(conn)
    for c in CONFERENCES.values():
        conn.execute(
            """INSERT INTO conferences (id, name, short, site) VALUES (?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET name=excluded.name, short=excluded.short, site=excluded.site""",
            (c.id, c.name, c.short, c.site))
    for t in TEAMS.values():
        conn.execute(
            """INSERT INTO teams (id, name, full_name, abbreviation, site, state) VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET name=excluded.name, full_name=excluded.full_name,
                 abbreviation=excluded.abbreviation, site=excluded.site, state=excluded.state""",
            (t.id, t.name, t.full_name, t.abbreviation, t.site, t.state))
    conn.commit()


def set_meta(conn: sqlite3.Connection, key: str, value: str) -> None:
    conn.execute("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                 (key, value))


def get_meta(conn: sqlite3.Connection, key: str) -> str | None:
    row = conn.execute("SELECT value FROM meta WHERE key = ?", (key,)).fetchone()
    return row["value"] if row else None
