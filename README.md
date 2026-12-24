# Ohio D3 Soccer

A FotMob-style app for Division III soccer in the five conferences with Ohio schools — the OAC, NCAC, HCAC,
PAC and UAA — men's and women's: live scores and goal alerts, results, fixtures, standings and playoff
brackets, rosters, player and team stats, Team of the Week, award races, records, Pick'em, and side-by-side
comparisons across every season since 2020.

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

Alerts go through Expo's free push service. They need three things:

1. **An EAS project id.** Run `cd frontend && eas init` once; it adds the id to `app.json`.
2. **A real phone with a development or store build.** Expo Go on Android can't receive push notifications,
   and simulators never can. Make one with `eas build --profile preview --platform ios` (or `android`).
3. **The backend running somewhere that stays on.** It's what notices goals and sends the alerts.

Users turn alerts on under More → Score alerts, then tap the bell on any team page or Follow on a player page.

## Deploy the backend

The app needs the API on the public internet before you publish. Any host that runs a Docker container with
a persistent disk works. A Render blueprint is included:

1. Push this repo to GitHub.
2. On render.com: **New → Blueprint**, pick the repo. It reads `render.yaml`. The Starter plan is needed
   for the persistent disk, and it doesn't sleep, so live scores and alerts keep working.
3. First boot backfills every season by itself (about 90 minutes). Check `https://<your-app>.onrender.com/health`.

Run a single instance only: the refresher runs inside the API process.

## Publish the app

1. Put your API URL into `frontend/eas.json` (replace `https://YOUR-API-HOST` in `preview` and `production`).
2. Optional: change the bundle id `com.ndricimhalilaj.oacsoccer` in `frontend/app.json`. It can't be
   changed after the first store release.
3. Install EAS and log in: `npm install -g eas-cli && eas login`, then `eas init`.
4. Test build on your phone: `cd frontend && eas build --profile preview --platform ios` (or `android`).
5. Store builds: `eas build --profile production --platform all`, then `eas submit --platform ios` /
   `--platform android`.

You'll need an Apple Developer account ($99/year) for the App Store and a Google Play developer account
($25 once). App Store review also needs a privacy policy URL and screenshots. Data the app stores: a push
token and the teams/players a device follows (for alerts), and Pick'em nicknames and picks. There are no
emails or real names; accounts can be deleted in the app (Pick'em → Delete account), which Apple requires.

## Things to know

- **This is an independent fan app.** The app says so in More → About. Keep it that way in the store listing,
  and don't use a conference logo as the app icon. Team logos and photos come from the schools' public sites.
  If you plan to promote the app widely, asking the conferences' sports information offices for a blessing is
  a good idea.
- **Pick'em is free, with no prizes.** Keep it that way: prizes tied to college athletes' performance run into
  NCAA and state gambling rules. Nicknames are public, so they're filtered and can be reported (press and hold
  on the leaderboard); reports land in the `pickem_reports` table for you to review.
- **Be a polite scraper.** The PrestoSports sites (Muskingum, Ohio Northern, Wittenberg, Anderson, Bluffton,
  Carnegie Mellon, Defiance) sit behind a firewall that challenges bursts of requests. The scraper spaces requests
  4 seconds apart and backs off when challenged. Don't lower those limits.
- **Live coverage.** Schools with a Sidearm live feed (the `live_key` in schools.json) get a running score and
  minute. Other games show as live without a score until the final is posted.
- **Team of the Week** only counts games with Sidearm box scores; Presto schools' home games aren't included.
- **When a school changes its website**, the matching parser in `backend/oac/scrape/` is where to look. The
  tests in `backend/tests/` run against saved copies of real pages.
