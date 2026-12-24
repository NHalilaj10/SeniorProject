import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { api, ConferenceId, ConferenceRef, Meta, SportId } from './api';

const STORAGE_KEYS = { favorite: 'favoriteTeam', sport: 'sport', conference: 'conference' } as const;

export const SPORT_LABELS: Record<SportId, string> = { msoc: "Men's", wsoc: "Women's" };

const FALLBACK_CONFERENCES: ConferenceRef[] = [
  { id: 'oac', name: 'Ohio Athletic Conference', short: 'OAC' },
  { id: 'ncac', name: 'North Coast Athletic Conference', short: 'NCAC' },
  { id: 'hcac', name: 'Heartland Collegiate Athletic Conference', short: 'HCAC' },
  { id: 'pac', name: "Presidents' Athletic Conference", short: 'PAC' },
  { id: 'uaa', name: 'University Athletic Association', short: 'UAA' },
];

type AppState = {
  meta: Meta | undefined;
  /** Season shown on the table, stats and teams tabs. */
  season: number;
  setSeason: (season: number) => void;
  seasons: number[];
  sport: SportId;
  setSport: (sport: SportId) => void;
  /** Conference shown on the table, stats and teams tabs. */
  conference: ConferenceId;
  setConference: (conference: ConferenceId) => void;
  conferences: ConferenceRef[];
  conferenceShort: (id: ConferenceId | null | undefined) => string;
  favoriteTeam: string | null;
  setFavoriteTeam: (teamId: string | null) => void;
};

const AppStateContext = createContext<AppState | null>(null);

function fallbackSeason() {
  const now = new Date();
  return now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
}

function remember(key: string, value: string | null) {
  (value ? AsyncStorage.setItem(key, value) : AsyncStorage.removeItem(key)).catch(() => {});
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const { data: meta } = useQuery({ queryKey: ['meta'], queryFn: api.meta, staleTime: 60_000, refetchInterval: 60_000 });
  const [chosenSeason, setSeason] = useState<number | null>(null);
  const [favoriteTeam, setFavoriteState] = useState<string | null>(null);
  const [sport, setSportState] = useState<SportId>('msoc');
  const [conference, setConferenceState] = useState<ConferenceId>('oac');

  useEffect(() => {
    AsyncStorage.multiGet(Object.values(STORAGE_KEYS))
      .then((pairs) => {
        const stored = Object.fromEntries(pairs);
        if (stored[STORAGE_KEYS.favorite]) setFavoriteState(stored[STORAGE_KEYS.favorite]);
        if (stored[STORAGE_KEYS.sport]) setSportState(stored[STORAGE_KEYS.sport] as SportId);
        if (stored[STORAGE_KEYS.conference]) setConferenceState(stored[STORAGE_KEYS.conference] as ConferenceId);
      })
      .catch(() => {});
  }, []);

  const setFavoriteTeam = useCallback((teamId: string | null) => {
    setFavoriteState(teamId);
    remember(STORAGE_KEYS.favorite, teamId);
  }, []);
  const setSport = useCallback((value: SportId) => {
    setSportState(value);
    remember(STORAGE_KEYS.sport, value);
  }, []);
  const setConference = useCallback((value: ConferenceId) => {
    setConferenceState(value);
    remember(STORAGE_KEYS.conference, value);
  }, []);

  const value = useMemo<AppState>(() => {
    const conferences = meta?.conferences ?? FALLBACK_CONFERENCES;
    return {
      meta,
      season: chosenSeason ?? meta?.current_season ?? fallbackSeason(),
      setSeason,
      seasons: meta?.seasons ?? [fallbackSeason()],
      sport,
      setSport,
      conference,
      setConference,
      conferences,
      conferenceShort: (id) => conferences.find((c) => c.id === id)?.short ?? '',
      favoriteTeam,
      setFavoriteTeam,
    };
  }, [meta, chosenSeason, sport, setSport, conference, setConference, favoriteTeam, setFavoriteTeam]);

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState() {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used inside AppStateProvider');
  return ctx;
}

/** The sport + conference pair most screens query with. */
export function useLeague() {
  const { sport, conference } = useAppState();
  return useMemo(() => ({ sport, conference }), [sport, conference]);
}
