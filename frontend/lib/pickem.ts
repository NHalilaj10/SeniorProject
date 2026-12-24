import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

import { API_URL, ApiError, SportId } from './api';

const STORAGE_KEY = 'pickem.account';

export type PickemAccount = { id: string; secret: string; nickname: string };
export type Prediction = { home: number; away: number; points: number | null };
export type LeaderboardRow = { user_id: string; nickname: string; points: number; exact: number; picks: number; rank: number };
export type PickemGroup = { id: number; name: string; code: string; members: number };

async function call<T>(path: string, account: PickemAccount | null, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_URL}/pickem${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(account ? { 'X-User-Id': account.id, 'X-User-Secret': account.secret } : {}),
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) {
    const detail = await res.json().then((b) => (typeof b.detail === 'string' ? b.detail : null)).catch(() => null);
    throw new ApiError(res.status, detail ?? `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

/** Recovery codes are "<id>.<secret>"; they move an account to a new phone. */
export function recoveryCode(a: PickemAccount) {
  return `${a.id}.${a.secret}`;
}

export function usePickemAccount() {
  const [account, setAccount] = useState<PickemAccount | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => raw && setAccount(JSON.parse(raw)))
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  const save = useCallback((a: PickemAccount | null) => {
    setAccount(a);
    (a ? AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(a)) : AsyncStorage.removeItem(STORAGE_KEY)).catch(() => {});
  }, []);

  const create = useCallback(async (nickname: string) => {
    save(await call<PickemAccount>('/users', null, { method: 'POST', body: JSON.stringify({ nickname }) }));
  }, [save]);

  const restore = useCallback(async (code: string) => {
    const [id, secret] = code.trim().split('.');
    if (!id || !secret) throw new ApiError(400, 'That recovery code doesn’t look right.');
    const me = await call<{ id: string; nickname: string }>('/me', { id, secret, nickname: '' });
    save({ id, secret, nickname: me.nickname });
  }, [save]);

  const rename = useCallback(async (nickname: string) => {
    if (!account) return;
    const me = await call<{ nickname: string }>('/me', account, { method: 'PATCH', body: JSON.stringify({ nickname }) });
    save({ ...account, nickname: me.nickname });
  }, [account, save]);

  const remove = useCallback(async () => {
    if (account) await call('/me', account, { method: 'DELETE' });
    save(null);
  }, [account, save]);

  return { account, ready, create, restore, rename, remove };
}

export const pickemApi = {
  predictions: (a: PickemAccount, sport: SportId) => call<Record<string, Prediction>>(`/predictions?sport=${sport}`, a),
  predict: (a: PickemAccount, gameId: string, home: number, away: number) =>
    call(`/predictions/${encodeURIComponent(gameId)}`, a, { method: 'PUT', body: JSON.stringify({ home, away }) }),
  leaderboard: (a: PickemAccount | null, sport: SportId, scope: 'season' | 'week', group?: number) =>
    call<{ rows: LeaderboardRow[]; me: LeaderboardRow | null }>(
      `/leaderboard?sport=${sport}&scope=${scope}${group != null ? `&group=${group}` : ''}`, a),
  groups: (a: PickemAccount) => call<PickemGroup[]>('/groups', a),
  createGroup: (a: PickemAccount, name: string) =>
    call<PickemGroup>('/groups', a, { method: 'POST', body: JSON.stringify({ name }) }),
  joinGroup: (a: PickemAccount, code: string) =>
    call<PickemGroup>('/groups/join', a, { method: 'POST', body: JSON.stringify({ code }) }),
  leaveGroup: (a: PickemAccount, id: number) => call(`/groups/${id}`, a, { method: 'DELETE' }),
  report: (a: PickemAccount, userId: string) =>
    call('/reports', a, { method: 'POST', body: JSON.stringify({ user_id: userId, reason: 'nickname' }) }),
};
