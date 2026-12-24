import type { LeaderStat } from './api';
import { num, pct } from './format';

export type LeaderCategory = { stat: LeaderStat; label: string; short: string; format: (v: number) => string };

const int = (v: number) => num(v);

export const FIELD_CATEGORIES: LeaderCategory[] = [
  { stat: 'goals', label: 'Goals', short: 'G', format: int },
  { stat: 'assists', label: 'Assists', short: 'A', format: int },
  { stat: 'points', label: 'Points', short: 'PTS', format: int },
  { stat: 'shots', label: 'Shots', short: 'SH', format: int },
  { stat: 'shots_on_goal', label: 'Shots on goal', short: 'SOG', format: int },
  { stat: 'game_winners', label: 'Game-winning goals', short: 'GW', format: int },
  { stat: 'goals_per_90', label: 'Goals per 90 minutes', short: 'G/90', format: (v) => num(v, 2) },
  { stat: 'points_per_90', label: 'Points per 90 minutes', short: 'P/90', format: (v) => num(v, 2) },
];

export const KEEPER_CATEGORIES: LeaderCategory[] = [
  { stat: 'saves', label: 'Saves', short: 'SV', format: int },
  { stat: 'save_pct', label: 'Save percentage', short: 'SV%', format: (v) => pct(v) },
  { stat: 'gaa', label: 'Goals against average', short: 'GAA', format: (v) => num(v, 2) },
  { stat: 'shutouts', label: 'Clean sheets', short: 'CS', format: int },
  { stat: 'wins', label: 'Wins (goalkeeper)', short: 'W', format: int },
];

export const ALL_CATEGORIES = [...FIELD_CATEGORIES, ...KEEPER_CATEGORIES];

export function categoryFor(stat: string): LeaderCategory {
  return ALL_CATEGORIES.find((c) => c.stat === stat) ?? FIELD_CATEGORIES[0];
}
