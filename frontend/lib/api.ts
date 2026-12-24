import Constants from 'expo-constants';

/**
 * API base URL. Set EXPO_PUBLIC_API_URL (see .env.example) to your deployed
 * backend; in development it falls back to the machine running Metro.
 */
function resolveBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return host ? `http://${host}:8000` : 'http://localhost:8000';
}

export const API_URL = resolveBaseUrl();

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function get<T>(path: string, params?: Record<string, string | number | boolean | undefined | null>): Promise<T> {
  const query = params
    ? Object.entries(params)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join('&')
    : '';
  const url = `${API_URL}${path}${query ? `?${query}` : ''}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new ApiError(res.status, `Request failed (${res.status})`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

// ── types ────────────────────────────────────────────────────────────────────

export type SportId = 'msoc' | 'wsoc';
export type ConferenceId = 'oac' | 'ncac' | 'hcac' | 'pac' | 'uaa';
export type ConferenceRef = { id: ConferenceId; name: string; short: string };

export type TeamRef = {
  id: string | null;
  name: string;
  full_name: string;
  abbreviation: string | null;
  color: string | null;
  text_color: string | null;
  logo_url: string | null;
  /** Present on /teams results: the conference the team played in that season. */
  conference?: ConferenceRef | null;
};

export type GameStatus = 'scheduled' | 'live' | 'final' | 'awaiting_result' | 'canceled' | 'postponed';

export type Game = {
  id: string;
  sport: SportId;
  season: number;
  /** Set for conference games and conference tournament games. */
  conference: ConferenceRef | null;
  start_time: string;
  start_utc: string | null;
  time_tba: boolean;
  status: GameStatus;
  minute: number | null;
  period: number | null;
  home: TeamRef;
  away: TeamRef;
  home_score: number | null;
  away_score: number | null;
  winner: 'home' | 'away' | null;
  result_note: string | null;
  neutral: boolean;
  location: string | null;
  is_conference: boolean;
  is_postseason: boolean;
  is_exhibition: boolean;
  tournament: string | null;
  links: Partial<Record<'boxscore' | 'livestats' | 'recap' | 'video', string>>;
};

export type Side = 'home' | 'away';

export type GameDetail = Game & {
  details: {
    home: { name: string; periods: number[]; score: number };
    away: { name: string; periods: number[]; score: number };
    goals: { clock: string; minute: number | null; side: Side | null; scorer: string | null; assists: string[];
             penalty: boolean; own_goal: boolean }[];
    cards: { clock: string; minute: number | null; side: Side | null; type: 'yellow' | 'red'; player: string | null;
             number: string | null }[];
    team_stats: { label: string; home: number | null; away: number | null }[];
    lineups: Record<Side, Record<'starters' | 'subs', LineupPlayer[]>>;
  } | null;
  head_to_head: Game[];
};

export type LineupPlayer = {
  position: string | null; number: string | null; name: string | null;
  shots: number | null; shots_on_goal: number | null; goals: number | null; assists: number | null;
};

export type Meta = {
  current_season: number;
  seasons: number[];
  sports: { id: SportId; name: string; short: string }[];
  conferences: ConferenceRef[];
  last_updated: string | null;
  live_count: number;
};

export type Record3 = { wins: number; losses: number; ties: number };

export type StandingRow = {
  rank: number;
  team: TeamRef;
  played: number;
  wins: number; losses: number; ties: number;
  points: number;
  goals_for: number; goals_against: number; goal_diff: number;
  overall: Record3 | { wins: null; losses: null; ties: null };
  form: FormResult[];
};

export type FormResult = 'W' | 'D' | 'L';

export type TeamRecord = Record3 & { played: number; goals_for: number; goals_against: number; clean_sheets: number };

export type LeaderMini = { id: number; name: string; photo_url: string | null; value: number };

export type TeamStats = {
  shots: number | null; shots_against: number | null; shots_on_goal: number | null;
  shots_on_goal_against: number | null; corners: number | null; corners_against: number | null;
  fouls: number | null; fouls_against: number | null; yellow_cards: number | null; red_cards: number | null;
  saves: number | null;
};

export type TeamOverview = {
  team: TeamRef & { location: string | null; site: string };
  sport: SportId;
  season: number;
  conference: ConferenceRef | null;
  seasons: number[];
  standing: { rank: number; points: number; conf_wins: number; conf_losses: number; conf_ties: number } | null;
  record: { overall: TeamRecord; conference: TeamRecord; home: TeamRecord; away: TeamRecord };
  form: FormResult[];
  next_game: Game | null;
  last_game: Game | null;
  stats: TeamStats | null;
  leaders: { goals: LeaderMini[]; assists: LeaderMini[]; points: LeaderMini[] };
};

export type SquadPlayer = {
  id: number; name: string; jersey: string | null; position: string | null; class_year: string | null;
  height: string | null; hometown: string | null; photo_url: string | null; on_roster: number;
  games_played: number | null; games_started: number | null; minutes: number | null; goals: number | null;
  assists: number | null; points: number | null; shots: number | null; shots_on_goal: number | null;
  yellow_cards: number | null; red_cards: number | null; game_winners: number | null;
  gk_games_played: number | null; gk_minutes: number | null; goals_against: number | null; saves: number | null;
  shutouts: number | null; gk_wins: number | null; gk_losses: number | null; gk_ties: number | null;
  is_keeper: boolean;
};

export type TeamHistory = {
  team: TeamRef;
  seasons: {
    season: number; conference: ConferenceRef | null; overall: TeamRecord; conference_record: TeamRecord;
    rank: number | null; points: number | null;
    top_scorer: { id: number; name: string; goals: number } | null;
  }[];
};

export type FieldStats = {
  games_played: number | null; games_started: number | null; minutes: number | null; goals: number | null;
  assists: number | null; points: number | null; shots: number | null; shots_on_goal: number | null;
  yellow_cards: number | null; red_cards: number | null; game_winners: number | null;
  pk_goals: number | null; pk_attempts: number | null;
};

export type KeeperStats = {
  games_played: number | null; games_started: number | null; minutes: number | null;
  goals_against: number | null; saves: number | null; shots_faced: number | null; wins: number | null;
  losses: number | null; ties: number | null; shutouts: number | null; save_pct: number | null; gaa: number | null;
};

export type PlayerSeason = {
  season: number; team: TeamRef; jersey: string | null; position: string | null; class_year: string | null;
  stats: FieldStats | null; keeper: KeeperStats | null;
};

export type Player = {
  id: number;
  name: string;
  sport: SportId;
  team: TeamRef;
  is_keeper: boolean;
  bio: {
    jersey: string | null; position: string | null; class_year: string | null; height: string | null;
    weight: string | null; hometown: string | null; high_school: string | null; bio_url: string | null; season: number;
  } | null;
  photo_url: string | null;
  seasons: PlayerSeason[];
  career: { stats: FieldStats | null; keeper: KeeperStats | null };
};

export type PlayerSearchResult = {
  id: number; name: string; team: TeamRef; sport: SportId; first_season: number; last_season: number;
  position: string | null; photo_url: string | null;
};

export type BracketSlot = {
  team: TeamRef | null;
  /** Shown when the team isn't known yet, e.g. "QF1 winner". */
  label: string | null;
  seed: number | null;
  score: number | null;
  /** Penalty shootout goals, when the match went to penalties. */
  pens: number | null;
};

export type BracketMatch = {
  id: string | null;
  date: string | null;
  start_time: string | null;
  start_utc: string | null;
  time_tba: boolean;
  status: GameStatus | 'tbd';
  home: BracketSlot;
  away: BracketSlot;
  winner: Side | null;
  result_note: string | null;
};

export type Bracket = {
  season: number;
  conference: ConferenceRef;
  status: 'none' | 'projected' | 'upcoming' | 'in_progress' | 'complete';
  size: number | null;
  champion: TeamRef | null;
  rounds: { name: string; date: string; matches: BracketMatch[] }[];
  ncaa: Game[];
  ncaa_dates: { day: string; label: string }[];
};

export type LeaderStat =
  | 'goals' | 'assists' | 'points' | 'shots' | 'shots_on_goal' | 'game_winners' | 'goals_per_90' | 'points_per_90'
  | 'saves' | 'save_pct' | 'gaa' | 'shutouts' | 'wins';

export type Leaders = {
  stat: LeaderStat;
  season: number | null;
  all_time: boolean;
  leaders: {
    player: { id: number; name: string; photo_url: string | null };
    team: TeamRef; season: number; seasons: number; value: number; games_played: number | null;
  }[];
};

export type TotwPlayer = {
  name: string; player_id: number | null; team: TeamRef; pos: 'GK' | 'DEF' | 'MID' | 'FWD' | null; rating: number;
  goals: number; assists: number; sog: number; saves: number; clean_sheets: number; games: number;
};

export type TeamOfWeek = {
  week_start: string | null; week_end?: string; games?: number; games_with_box_scores?: number;
  lines: Partial<Record<'GK' | 'DEF' | 'MID' | 'FWD', TotwPlayer[]>>;
  player_of_the_week: TotwPlayer | null;
};

export type AwardEntry = {
  id: number; name: string; team: TeamRef; photo_url: string | null; class_year: string | null; score: number;
  games_played: number | null; goals?: number; assists?: number; points?: number;
  save_pct?: number | null; gaa?: number | null; shutouts?: number;
};

export type Awards = { season: number; player: AwardEntry[]; goalkeeper: AwardEntry[]; rookie: AwardEntry[] };

export type Records = {
  biggest_wins: Game[]; highest_scoring: Game[];
  best_seasons: { season: number; team: TeamRef; overall_wins: number; overall_losses: number; overall_ties: number;
    points: number | null }[];
};

// ── endpoints ────────────────────────────────────────────────────────────────

type League = { sport: SportId; conference: ConferenceId };

export const api = {
  meta: () => get<Meta>('/meta'),
  standings: ({ sport, conference }: League, season: number) =>
    get<{ season: number; table: StandingRow[]; tournament_spots: number | null }>('/standings', { sport, conference, season }),
  bracket: ({ sport, conference }: League, season: number) => get<Bracket>('/bracket', { sport, conference, season }),
  games: (params: { sport?: SportId; season?: number; team?: string; date?: string; start?: string; end?: string;
    conference?: ConferenceId }) =>
    get<Game[]>('/games', params),
  gameDates: (sport: SportId, season: number) => get<{ day: string; games: number }[]>('/games/dates', { sport, season }),
  liveGames: (sport?: SportId) => get<Game[]>('/games/live', { sport }),
  game: (id: string) => get<GameDetail>(`/games/${encodeURIComponent(id)}`),
  teams: (sport: SportId, season: number, conference?: ConferenceId) =>
    get<TeamRef[]>('/teams', { sport, season, conference }),
  team: (id: string, sport: SportId, season?: number) => get<TeamOverview>(`/teams/${id}`, { sport, season }),
  teamGames: (id: string, sport: SportId, season: number) => get<Game[]>(`/teams/${id}/games`, { sport, season }),
  squad: (id: string, sport: SportId, season: number) =>
    get<{ season: number; players: SquadPlayer[] }>(`/teams/${id}/squad`, { sport, season }),
  teamHistory: (id: string, sport: SportId) => get<TeamHistory>(`/teams/${id}/history`, { sport }),
  player: (id: number) => get<Player>(`/players/${id}`),
  searchPlayers: (q: string, sport?: SportId) => get<PlayerSearchResult[]>('/players/search', { q, sport }),
  leaders: (stat: LeaderStat, opts: { sport: SportId; conference?: ConferenceId; season?: number; allTime?: boolean;
    bestSeasons?: boolean; limit?: number; team?: string }) =>
    get<Leaders>('/leaders', { stat, sport: opts.sport, conference: opts.conference, season: opts.season,
      all_time: opts.allTime, best_seasons: opts.bestSeasons, limit: opts.limit, team: opts.team }),
  teamOfWeek: ({ sport, conference }: League, week?: string) => get<TeamOfWeek>('/team-of-week', { sport, conference, week }),
  awards: ({ sport, conference }: League, season: number) => get<Awards>('/awards', { sport, conference, season }),
  records: ({ sport, conference }: League) => get<Records>('/records', { sport, conference }),
};
