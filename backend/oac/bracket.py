"""OAC tournament bracket, built from played games plus the slots still to come.

Formats seen so far: six teams (two quarterfinals, top two seeds get byes), and
four teams (semifinals and a final). The number of rounds comes from the game
days, including dates the OAC has posted before the matchups are known.

Before the tournament starts the bracket is projected from the current table:
3 v 6 and 4 v 5, with the winners meeting the 2 and 1 seeds respectively.
"""

ROUND_NAMES = {1: ["Final"], 2: ["Semifinals", "Final"], 3: ["Quarterfinals", "Semifinals", "Final"]}


def _slot(team=None, label=None, seed=None, score=None, pens=None) -> dict:
    return {"team": team, "label": label, "seed": seed, "score": score, "pens": pens}


def _match(day: str | None, home: dict, away: dict) -> dict:
    return {"id": None, "date": day, "start_time": None, "start_utc": None, "time_tba": True, "status": "tbd",
            "home": home, "away": away, "winner": None, "result_note": None}


def _from_game(g: dict, shootout: dict | None, advanced_ids: set) -> dict:
    m = {
        "id": g["id"], "date": g["start_time"][:10], "start_time": g["start_time"], "start_utc": g["start_utc"],
        "time_tba": g["time_tba"], "status": g["status"], "result_note": g["result_note"], "winner": None,
        "home": _slot(g["home"], score=g["home_score"], pens=shootout["home"] if shootout else None),
        "away": _slot(g["away"], score=g["away_score"], pens=shootout["away"] if shootout else None),
    }
    if g["status"] == "final":
        if g["winner"]:
            m["winner"] = g["winner"]
        elif shootout and shootout["home"] != shootout["away"]:
            m["winner"] = "home" if shootout["home"] > shootout["away"] else "away"
        else:  # a draw with no shootout data: whoever shows up in the next round advanced
            for side in ("home", "away"):
                if g[side]["id"] in advanced_ids:
                    m["winner"] = side
    return m


def winner_team(m: dict | None) -> dict | None:
    return m[m["winner"]]["team"] if m and m["winner"] else None


def _ids(m: dict) -> set:
    return {s["team"]["id"] for s in (m["home"], m["away"]) if s["team"]}


def _advance(m: dict, label: str, seeds: dict) -> dict:
    t = winner_team(m)
    return _slot(t, seed=seeds.get(t["id"])) if t else _slot(label=label)


def _order_feeders(prev: list[dict], nxt: list[dict]) -> list[dict]:
    """Reorder earlier-round matches so each sits beside the match its winner reached."""
    ordered = []
    for m in nxt:
        for p in prev:
            t = winner_team(p)
            if p not in ordered and t and t["id"] in _ids(m):
                ordered.append(p)
    return ordered + [p for p in prev if p not in ordered]


def build(games: list[dict], table: list[dict], dates: list[str], shootouts: dict[int, dict],
          projected_ok: bool) -> dict:
    """
    games:      shaped OAC-tournament games (both sides OAC teams), any order
    table:      standings rows in rank order (each with "team" and "rank")
    dates:      posted OAC postseason dates still waiting for matchups (YYYY-MM-DD)
    shootouts:  game id -> {"home": made, "away": made}
    projected_ok: allow a projection from the table when no games are known yet
    """
    games = sorted(games, key=lambda g: g["start_time"])
    days = sorted({g["start_time"][:10] for g in games} | set(dates))[-3:]
    if not days or (not games and not projected_ok):
        return {"status": "none", "rounds": [], "champion": None, "size": None}

    n_rounds = len(days)
    teams_by_rank = [r["team"] for r in table]
    rank_of = {r["team"]["id"]: r["rank"] for r in table}
    by_day = [[g for g in games if g["start_time"][:10] == d] for d in days]
    later_ids = [{t for rnd in by_day[i + 1:] for g in rnd for t in (g["home"]["id"], g["away"]["id"])}
                 for i in range(n_rounds)]
    played = [[_from_game(g, shootouts.get(g["id"]), later_ids[i]) for g in rnd] for i, rnd in enumerate(by_day)]
    projected = not games
    seeds = rank_of if projected else {}

    def seeded(i):
        t = teams_by_rank[i] if i < len(teams_by_rank) else None
        return _slot(t, seed=i + 1) if t else _slot(label=f"#{i + 1} seed")

    rounds: list[list[dict]] = []
    if n_rounds == 3:
        qf = played[0] or [_match(days[0], seeded(3), seeded(4)), _match(days[0], seeded(2), seeded(5))]
        sf = played[1]
        if sf:
            qf = _order_feeders(qf, sf)
        else:
            qf_ids = set().union(*(_ids(m) for m in qf))
            if len(qf) >= 4:  # eight-team format, no byes
                sf = [_match(days[1], _advance(qf[0], "QF1 winner", seeds), _advance(qf[1], "QF2 winner", seeds)),
                      _match(days[1], _advance(qf[2], "QF3 winner", seeds), _advance(qf[3], "QF4 winner", seeds))]
            else:
                byes = [t for t in teams_by_rank if t["id"] not in qf_ids][:2]
                # The quarterfinal holding the best-ranked team is 3 v 6; its winner meets the 2 seed.
                def best_rank(m):
                    return min((rank_of.get(i, 99) for i in _ids(m)), default=99)
                qf = sorted(qf, key=best_rank, reverse=True)
                bye_slot = [_slot(byes[i], seed=seeds.get(byes[i]["id"])) if i < len(byes)
                            else _slot(label=f"#{i + 1} seed") for i in range(2)]
                sf = [_match(days[1], bye_slot[i], _advance(qf[i], f"QF{i + 1} winner", seeds))
                      for i in range(min(2, len(qf)))]
        rounds = [qf, sf]
    elif n_rounds == 2:
        sf = played[0] or [_match(days[0], seeded(0), seeded(3)), _match(days[0], seeded(1), seeded(2))]
        rounds = [sf]

    if n_rounds >= 2:
        semis = rounds[-1]
        final = played[-1] or [_match(days[-1], _advance(semis[0], "SF1 winner", seeds),
                                      _advance(semis[1], "SF2 winner", seeds) if len(semis) > 1
                                      else _slot(label="SF2 winner"))]
        if played[-1]:
            rounds[-1] = _order_feeders(semis, final)
            if n_rounds == 3 and rounds[0]:
                rounds[0] = _order_feeders(rounds[0], rounds[-1])
        rounds.append(final)
    else:
        rounds = [played[0] or [_match(days[0], seeded(0), seeded(1))]]

    final_match = rounds[-1][0] if rounds[-1] else None
    champion = winner_team(final_match)
    all_matches = [m for r in rounds for m in r]
    if champion:
        status = "complete"
    elif projected:
        status = "projected"
    elif any(m["status"] in ("final", "live") for m in all_matches):
        status = "in_progress"
    else:
        status = "upcoming"
    first_round_teams = 2 * len(rounds[0]) if rounds else 0
    size = first_round_teams + (2 if n_rounds == 3 and len(rounds[0]) == 2 else 0)
    return {
        "status": status,
        "size": size,
        "champion": champion,
        "rounds": [{"name": name, "date": days[i], "matches": rounds[i]}
                   for i, name in enumerate(ROUND_NAMES[n_rounds])],
    }
