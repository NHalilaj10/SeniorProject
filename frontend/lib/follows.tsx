import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { API_URL } from './api';

const STORAGE_KEY = 'follows.v1';

export type AlertPrefs = { kickoff: boolean; goal: boolean; final: boolean };
export type FollowedPlayer = { id: number; name: string };

type Stored = {
  teams: string[];
  players: FollowedPlayer[];
  prefs: AlertPrefs;
  /** Expo push token once the user has turned alerts on. */
  token: string | null;
};

type Follows = Stored & {
  ready: boolean;
  isFollowingTeam: (id: string) => boolean;
  isFollowingPlayer: (id: number) => boolean;
  toggleTeam: (id: string) => void;
  togglePlayer: (player: FollowedPlayer) => void;
  setPref: (key: keyof AlertPrefs, value: boolean) => void;
  /** Ask for permission and register this device. Returns an error message on failure. */
  enableAlerts: () => Promise<string | null>;
  disableAlerts: () => Promise<void>;
};

const DEFAULTS: Stored = { teams: [], players: [], prefs: { kickoff: true, goal: true, final: true }, token: null };

const FollowsContext = createContext<Follows | null>(null);

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
  }),
});

async function getPushToken(): Promise<string> {
  if (Platform.OS === 'web') throw new Error('Score alerts work in the iOS and Android apps.');
  if (!Device.isDevice) throw new Error('Score alerts need a real phone, not a simulator.');
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('scores', {
      name: 'Scores', importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  const status = current.granted ? 'granted' : (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') throw new Error('Notifications are turned off for this app in Settings.');
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) throw new Error('This build is missing its EAS project id (run `eas init`).');
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
}

async function sync(state: Stored) {
  if (!state.token) return;
  await fetch(`${API_URL}/devices`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: state.token, prefs: state.prefs, teams: state.teams, players: state.players.map((p) => p.id) }),
  });
}

export function FollowsProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Stored>(DEFAULTS);
  const [ready, setReady] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => raw && setState({ ...DEFAULTS, ...JSON.parse(raw) }))
      .catch(() => {})
      .finally(() => { loaded.current = true; setReady(true); });
  }, []);

  // Persist locally and keep the server's copy in step whenever anything changes.
  useEffect(() => {
    if (!loaded.current) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => {});
    sync(state).catch(() => {});
  }, [state]);

  const toggleTeam = useCallback((id: string) => setState((s) => ({
    ...s, teams: s.teams.includes(id) ? s.teams.filter((t) => t !== id) : [...s.teams, id],
  })), []);
  const togglePlayer = useCallback((player: FollowedPlayer) => setState((s) => ({
    ...s,
    players: s.players.some((p) => p.id === player.id) ? s.players.filter((p) => p.id !== player.id) : [...s.players, player],
  })), []);
  const setPref = useCallback((key: keyof AlertPrefs, value: boolean) =>
    setState((s) => ({ ...s, prefs: { ...s.prefs, [key]: value } })), []);

  const enableAlerts = useCallback(async () => {
    try {
      const token = await getPushToken();
      setState((s) => ({ ...s, token }));
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : 'Could not turn on alerts.';
    }
  }, []);
  const disableAlerts = useCallback(async () => {
    const token = state.token;
    setState((s) => ({ ...s, token: null }));
    if (token) await fetch(`${API_URL}/devices/${encodeURIComponent(token)}`, { method: 'DELETE' }).catch(() => {});
  }, [state.token]);

  const value = useMemo<Follows>(() => ({
    ...state,
    ready,
    isFollowingTeam: (id) => state.teams.includes(id),
    isFollowingPlayer: (id) => state.players.some((p) => p.id === id),
    toggleTeam, togglePlayer, setPref, enableAlerts, disableAlerts,
  }), [state, ready, toggleTeam, togglePlayer, setPref, enableAlerts, disableAlerts]);

  return <FollowsContext.Provider value={value}>{children}</FollowsContext.Provider>;
}

export function useFollows() {
  const ctx = useContext(FollowsContext);
  if (!ctx) throw new Error('useFollows must be used inside FollowsProvider');
  return ctx;
}
