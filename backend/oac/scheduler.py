"""Background refresh loop that keeps the current season up to date.

Cadence:
  * live scores      every minute while a game is in its live window
  * schedule/results every 3 minutes on game days, otherwise every 30 minutes
  * standings        every 30 minutes
  * rosters & stats  every 6 hours (school sites update overnight after games)

A fresh deployment with an empty database backfills every season first.
"""
import logging
import threading
import time
from datetime import datetime, timedelta, timezone

from . import db, notify, pipeline
from .config import SPORTS, current_season

log = logging.getLogger(__name__)


class Scheduler:
    TICK = 60

    def __init__(self) -> None:
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._run, name="oac-scheduler", daemon=True)
        self._last: dict[str, float] = {}

    def start(self) -> None:
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()

    def _due(self, job: str, every: timedelta) -> bool:
        now = time.monotonic()
        if now - self._last.get(job, -1e12) >= every.total_seconds():
            self._last[job] = now
            return True
        return False

    def _game_day(self, conn) -> bool:
        today = datetime.now().date().isoformat()
        return conn.execute("SELECT 1 FROM games WHERE substr(start_time, 1, 10) = ? LIMIT 1",
                            (today,)).fetchone() is not None

    def _run(self) -> None:
        conn = db.connect()
        db.init_db(conn)
        try:
            if conn.execute("SELECT COUNT(*) FROM games").fetchone()[0] == 0:
                log.info("Empty database: running initial backfill")
                pipeline.backfill(conn)
                self._last.update({"team": time.monotonic(), "schedule": time.monotonic()})
            while not self._stop.is_set():
                try:
                    self._tick(conn)
                except Exception:
                    log.exception("Scheduler tick failed")
                self._stop.wait(self.TICK)
        finally:
            conn.close()

    def _tick(self, conn) -> None:
        season = current_season()
        in_window = bool(pipeline.games_in_live_window(conn))
        schedule_every = timedelta(minutes=3) if in_window or self._game_day(conn) else timedelta(minutes=30)

        if self._due("schedule", schedule_every):
            for sport in SPORTS:
                pipeline.refresh_schedule(conn, season, sport)
        if in_window:
            changes = pipeline.refresh_live(conn)
            db.set_meta(conn, "last_live_check", datetime.now(timezone.utc).isoformat())
            conn.commit()
            if changes:
                log.info("Live: %d game(s) changed", len(changes))
        try:
            notify.process(conn)
        except Exception:
            log.exception("Sending notifications failed")
        if self._due("standings", timedelta(minutes=30)):
            for sport in SPORTS:
                pipeline.refresh_standings(conn, season, sport)
        if self._due("team", timedelta(hours=6)):
            for sport in SPORTS:
                pipeline.refresh_team_data(conn, season, sport)
            db.set_meta(conn, "last_full_update", datetime.now(timezone.utc).isoformat())
            conn.commit()
