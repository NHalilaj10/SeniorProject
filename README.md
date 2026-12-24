# Ohio D3 Soccer

A FotMob-style app for Division III soccer in the five conferences with Ohio schools — the OAC, NCAC, HCAC,
PAC and UAA — men's and women's: live scores and goal alerts, results, fixtures, standings and playoff
brackets, rosters, player and team stats, Team of the Week, award races, records, Pick'em, and side-by-side
comparisons across every season since 2020.

| Matches | Standings |
| --- | --- |
| ![Match list](docs/matches.jpg) | ![Conference standings](docs/standings.jpg) |

| Match summary | Team page |
| --- | --- |
| ![Match summary](docs/match.jpg) | ![Team page](docs/team.jpg) |

```
backend/    Python: scrapers + FastAPI + background refresher (SQLite)
frontend/   Expo / React Native app (iOS, Android, web)
legacy/     The original Selenium scraper and v1 API, kept for reference
```

## How it works

| Data | Source | Refreshed (current season) |
| --- | --- | --- |
| Schedules, results, team colors and logos | Each conference's Sidearm calendar service | every 3 min on game days, 30 min otherwise |
| Live scores and match clock | Sidearm live stats feed of either school | every minute while a game is on |
| Standings | Each conference's standings page | every 30 min |
| Rosters, photos, player and team stats | Each school's athletics site (Sidearm or PrestoSports) | every 6 hours |
| Goals, cards, lineups, match stats, shootouts | Box score pages, fetched when a match is opened | cached once final |
| Playoff brackets | Tournament games + posted postseason dates; projected from the table before they start | with the schedules |
| Team of the Week, award races, records | Computed from the above | on request |

The schools (50, including past members) are listed in `backend/oac/schools.json`, with the platform each
uses and its live-stats key. Conference membership is not configured: it comes from each conference's calendar
per season, so a school changing leagues (John Carroll, OAC → NCAC in 2025) just works. When a conference adds a
school, run `python -m oac.discover` to update the file.

Seasons are labelled by the year the fall season starts (2025 = fall 2025). The COVID season played in spring
2021 is labelled 2020 (shown as "2020-21").

Players are tracked across seasons, so careers, all-time leaderboards and cross-season comparisons work.

## Run it locally

You need Python 3.12+ and Node 20+.

**1. Backend**

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/python -m oac.cli backfill        # first time only: every conference, both sports, 2020–today (~90 min)
.venv/bin/uvicorn oac.api:app --host 0.0.0.0 --port 8000
```

The API is now on http://localhost:8000. Interactive docs are at http://localhost:8000/docs. The server
keeps the current season fresh and sends score alerts by itself; set `OAC_SCHEDULER=0` to turn that off.

Useful commands:

```bash
.venv/bin/python -m oac.cli update                                   # refresh the current season now
.venv/bin/python -m oac.cli teams --teams capital --seasons 2025 --sports wsoc
.venv/bin/python -m oac.cli schedule --seasons 2026
.venv/bin/python -m oac.cli live                                     # one pass of the live poller
.venv/bin/python -m pytest                                           # tests
```

**2. App**

```bash
cd frontend
npm install
npx expo start
```

Scan the QR code with Expo Go on your phone (same Wi-Fi as your computer). In development the app talks to
port 8000 on the computer running Expo. Press `w` to open it in a browser.

## Score alerts

Goal alerts go through Expo's push service. They need an EAS project id, a development or store build on a
real phone, and a backend that stays running.

## Deployment

The backend runs as a single Docker container with a persistent disk, and a Render blueprint (`render.yaml`)
is included. The app is built with Expo and can be released to iOS and Android using EAS.

## Notes

- This is an independent fan app, not affiliated with the schools or conferences. Team logos and photos come
  from the schools' public sites.
- Pick'em is free, with no prizes. Nicknames are filtered and can be reported.
- The scraper spaces out its requests and backs off when a site pushes back.
- Live scores need a school with a Sidearm live feed. Team of the Week only counts games with Sidearm box scores.
- The parser tests in `backend/tests/` run against saved copies of real pages.
