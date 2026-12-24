"""Command line entry point.

    python -m oac.cli backfill                          # every sport and season since 2020
    python -m oac.cli backfill --seasons 2025 --sports wsoc
    python -m oac.cli update                            # current season: schedules, standings, rosters & stats
    python -m oac.cli live                              # one pass of the live score poller
    python -m oac.cli teams --teams denison --seasons 2024 2025 --sports msoc
    python -m oac.cli schedule --seasons 2026
    python -m oac.cli standings --sports msoc
"""
import argparse
import logging

from . import db, pipeline
from .config import SPORTS, all_seasons


def main() -> None:
    parser = argparse.ArgumentParser(prog="oac")
    sub = parser.add_subparsers(dest="command", required=True)
    for name, help_text in (("backfill", "scrape historical seasons"), ("teams", "refresh rosters & stats only"),
                            ("schedule", "refresh schedules & results only"), ("standings", "refresh standings only")):
        p = sub.add_parser(name, help=help_text)
        p.add_argument("--seasons", type=int, nargs="*")
        p.add_argument("--sports", nargs="*", choices=list(SPORTS))
        if name == "teams":
            p.add_argument("--teams", nargs="*")
    sub.add_parser("update", help="refresh the current season")
    sub.add_parser("live", help="poll live scores once")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    with db.session() as conn:
        db.init_db(conn)
        sports = getattr(args, "sports", None) or list(SPORTS)
        seasons = getattr(args, "seasons", None) or all_seasons()
        if args.command == "backfill":
            pipeline.backfill(conn, seasons, sports)
        elif args.command == "update":
            pipeline.update_current(conn)
        elif args.command == "teams":
            for sport in sports:
                for season in seasons:
                    pipeline.refresh_team_data(conn, season, sport, args.teams)
        elif args.command == "schedule":
            for sport in sports:
                for season in seasons:
                    pipeline.refresh_schedule(conn, season, sport)
        elif args.command == "standings":
            for sport in sports:
                for season in seasons:
                    pipeline.refresh_standings(conn, season, sport)
        elif args.command == "live":
            print(f"{len(pipeline.refresh_live(conn))} game(s) changed")


if __name__ == "__main__":
    main()
