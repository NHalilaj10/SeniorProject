import type { Game } from './api';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Kickoff as a Date in the viewer's timezone (falls back to the Eastern local time). */
export function kickoff(game: Pick<Game, 'start_utc' | 'start_time'>): Date {
  return new Date(game.start_utc ?? game.start_time);
}

/** "2026-10-28" for a Date, in the device's local time. */
export function isoDay(d: Date): string {
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Parse "2026-10-28" as a local date (not UTC midnight). */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatTime(d: Date): string {
  const h = d.getHours();
  const m = `${d.getMinutes()}`.padStart(2, '0');
  return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}

export function formatDayShort(d: Date): string {
  return `${WEEKDAYS[d.getDay()]} ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function formatDayLong(d: Date): string {
  return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function relativeDayLabel(day: string, today = new Date()): string {
  const d = parseDay(day);
  const diff = Math.round((d.getTime() - parseDay(isoDay(today)).getTime()) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';
  return formatDayShort(d);
}

export function seasonLabel(season: number): string {
  return season === 2020 ? '2020-21' : `${season}`;
}

export function pct(value: number | null | undefined, digits = 1): string {
  if (value == null) return '–';
  return `${(value * 100).toFixed(digits)}%`;
}

export function num(value: number | null | undefined, digits = 0): string {
  if (value == null) return '–';
  return digits ? value.toFixed(digits) : `${Math.round(value)}`;
}

export function recordText(r: { wins: number | null; losses: number | null; ties: number | null } | null | undefined) {
  if (!r || r.wins == null) return '–';
  return `${r.wins}-${r.losses}-${r.ties}`;
}

export function statusLabel(game: Game): string {
  switch (game.status) {
    case 'live':
      return game.minute ? `${Math.min(game.minute, 90)}'${game.minute > 90 ? '+' : ''}` : 'LIVE';
    case 'final':
      return game.result_note && /ot|pk/i.test(game.result_note) ? 'FT*' : 'FT';
    case 'awaiting_result':
      return 'Result pending';
    case 'canceled':
      return 'Canceled';
    case 'postponed':
      return 'Postponed';
    default:
      return game.time_tba ? 'TBA' : formatTime(kickoff(game));
  }
}

export function competitionLabel(game: Game): string {
  if (game.tournament) return game.tournament.replace(/^\d{4}\s+/, '');
  if (game.is_postseason) return 'Postseason';
  if (game.is_exhibition) return 'Exhibition';
  return game.conference ? game.conference.short : 'Non-conference';
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
}
