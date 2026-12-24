import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, Share, StyleSheet, TextInput, View } from 'react-native';

import { SportSwitch } from '@/components/league-picker';
import { Button, Card, Chip, ChipRow, Divider, EmptyState, ErrorState, Loading, Row, SectionHeader, Segmented, TeamLogo, Txt } from '@/components/ui';
import { radius, spacing, useTheme } from '@/constants/theme';
import { api, Game } from '@/lib/api';
import { useAppState } from '@/lib/app-state';
import { formatDayLong, formatTime, isoDay, kickoff, parseDay } from '@/lib/format';
import { usePullToRefresh } from '@/lib/hooks';
import { PickemAccount, pickemApi, Prediction, recoveryCode, usePickemAccount } from '@/lib/pickem';

type Section = 'picks' | 'leaderboard' | 'groups';

export default function PickemScreen() {
  const { account, ready, create, restore, remove } = usePickemAccount();
  const [section, setSection] = useState<Section>('picks');
  const { colors } = useTheme();
  const client = useQueryClient();
  const { refreshing, onRefresh } = usePullToRefresh(() =>
    client.refetchQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('pickem') }));
  if (!ready) return <Loading />;
  if (!account) return <Welcome onCreate={create} onRestore={restore} />;
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl }} keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}>
      <SportSwitch />
      <View style={{ paddingHorizontal: spacing.lg }}>
        <Segmented value={section} onChange={setSection} options={[
          { value: 'picks', label: 'My picks' }, { value: 'leaderboard', label: 'Leaderboard' }, { value: 'groups', label: 'Groups' },
        ]} />
      </View>
      {section === 'picks' && <Picks account={account} />}
      {section === 'leaderboard' && <Leaderboard account={account} />}
      {section === 'groups' && <Groups account={account} />}
      <AccountCard account={account} onDelete={remove} />
    </ScrollView>
  );
}

// ── onboarding ───────────────────────────────────────────────────────────────

function Welcome({ onCreate, onRestore }: { onCreate: (n: string) => Promise<void>; onRestore: (c: string) => Promise<void> }) {
  const { colors } = useTheme();
  const [nickname, setNickname] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { Alert.alert("Pick'em", e instanceof Error ? e.message : 'Something went wrong.'); }
    finally { setBusy(false); }
  };
  return (
    <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }} keyboardShouldPersistTaps="handled">
      <View style={{ alignItems: 'center', gap: spacing.sm, paddingTop: spacing.xl }}>
        <Ionicons name="trophy" size={48} color={colors.accent} />
        <Txt variant="title">Pick&apos;em</Txt>
        <Txt tone="muted" style={{ textAlign: 'center' }}>
          Predict the score of every match. 3 points for the exact score, 1 for the right result. Beat your friends in a
          private group.
        </Txt>
      </View>
      <Card>
        <Txt variant="label" tone="muted">Choose a nickname</Txt>
        <TextInput value={nickname} onChangeText={setNickname} placeholder="e.g. PurpleRaider22" maxLength={20}
          autoCapitalize="none" autoCorrect={false} placeholderTextColor={colors.textFaint}
          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceAlt }]} />
        <Button label={busy ? 'Joining…' : "Join Pick'em"} onPress={() => run(() => onCreate(nickname))} />
        <Txt variant="caption" tone="faint" style={{ marginTop: spacing.sm }}>
          No email or sign-up. Your nickname appears on leaderboards.
        </Txt>
      </Card>
      <Card>
        <Txt variant="label" tone="muted">Played before on another phone?</Txt>
        <TextInput value={code} onChangeText={setCode} placeholder="Recovery code" autoCapitalize="none"
          autoCorrect={false} placeholderTextColor={colors.textFaint}
          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceAlt }]} />
        <Button label="Restore account" variant="secondary" onPress={() => run(() => onRestore(code))} />
      </Card>
    </ScrollView>
  );
}

// ── picks ────────────────────────────────────────────────────────────────────

function Picks({ account }: { account: PickemAccount }) {
  const { sport, conference, conferenceShort } = useAppState();
  const [scope, setScope] = useState<'conference' | 'all'>('conference');
  const today = new Date();
  const start = new Date(today); start.setDate(start.getDate() - 3);
  const end = new Date(today); end.setDate(end.getDate() + 7);
  const games = useQuery({
    queryKey: ['pickem-games', sport, scope, conference, isoDay(today)],
    queryFn: () => api.games({ sport, start: isoDay(start), end: isoDay(end), conference: scope === 'conference' ? conference : undefined }),
  });
  const picks = useQuery({ queryKey: ['pickem-picks', account.id, sport], queryFn: () => pickemApi.predictions(account, sport) });

  const byDay = useMemo(() => {
    const map = new Map<string, Game[]>();
    for (const g of games.data ?? []) {
      if (g.status === 'canceled' || g.status === 'postponed') continue;
      if (g.status !== 'scheduled' && !picks.data?.[g.id]) continue; // past games only if you picked them
      const day = g.start_time.slice(0, 10);
      map.set(day, [...(map.get(day) ?? []), g]);
    }
    return [...map.entries()];
  }, [games.data, picks.data]);

  if (games.isLoading || picks.isLoading) return <Loading />;
  if (games.isError) return <ErrorState onRetry={() => games.refetch()} />;
  return (
    <View>
      <ChipRow>
        <Chip label={`${conferenceShort(conference)} only`} active={scope === 'conference'} onPress={() => setScope('conference')} />
        <Chip label="All conferences" active={scope === 'all'} onPress={() => setScope('all')} />
      </ChipRow>
      {byDay.length === 0 ? <EmptyState icon="calendar-outline" title="No upcoming matches this week" /> :
        byDay.map(([day, list]) => (
          <View key={day}>
            <SectionHeader title={formatDayLong(parseDay(day))} />
            <Card padded={false} style={{ marginHorizontal: spacing.lg }}>
              {list.map((g, i) => (
                <View key={g.id}>
                  {i > 0 && <Divider />}
                  <PickRow game={g} account={account} saved={picks.data?.[g.id]} />
                </View>
              ))}
            </Card>
          </View>
        ))}
    </View>
  );
}

function PickRow({ game, account, saved }: { game: Game; account: PickemAccount; saved?: Prediction }) {
  const { colors } = useTheme();
  const client = useQueryClient();
  const open = game.status === 'scheduled' && (!game.start_utc || new Date(game.start_utc) > new Date());
  const [home, setHome] = useState(saved?.home ?? 0);
  const [away, setAway] = useState(saved?.away ?? 0);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>(saved ? 'saved' : 'idle');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const touched = useRef(false);

  // Save shortly after the last tap, so stepping 0→3 sends one request.
  useEffect(() => {
    if (!touched.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setState('saving');
      try {
        await pickemApi.predict(account, game.id, home, away);
        setState('saved');
        client.invalidateQueries({ queryKey: ['pickem-picks'] });
      } catch (e) {
        setState('error');
        Alert.alert("Pick'em", e instanceof Error ? e.message : 'Could not save your pick.');
      }
    }, 600);
    return () => clearTimeout(timer.current);
  }, [home, away, account, game.id, client]);

  const step = (side: 'home' | 'away', delta: number) => {
    touched.current = true;
    (side === 'home' ? setHome : setAway)((v) => Math.max(0, Math.min(15, v + delta)));
  };

  const side = (s: 'home' | 'away') => (
    <View style={{ flex: 1, alignItems: 'center', gap: 6 }}>
      <TeamLogo team={game[s]} size={28} />
      <Txt variant="label" numberOfLines={1} style={{ textAlign: 'center' }}>{game[s].name}</Txt>
      {open ? (
        <Row style={{ gap: 8 }}>
          <Pressable onPress={() => step(s, -1)} hitSlop={6} style={[styles.stepper, { borderColor: colors.border }]}
            accessibilityLabel={`Fewer goals for ${game[s].name}`}>
            <Ionicons name="remove" size={16} color={colors.text} />
          </Pressable>
          <Txt variant="title" style={{ minWidth: 22, textAlign: 'center' }}>{s === 'home' ? home : away}</Txt>
          <Pressable onPress={() => step(s, 1)} hitSlop={6} style={[styles.stepper, { borderColor: colors.border }]}
            accessibilityLabel={`More goals for ${game[s].name}`}>
            <Ionicons name="add" size={16} color={colors.text} />
          </Pressable>
        </Row>
      ) : <Txt variant="title">{s === 'home' ? saved?.home : saved?.away}</Txt>}
    </View>
  );

  const status = open
    ? { saving: 'Saving…', saved: 'Pick saved', error: 'Not saved', idle: 'Make your pick' }[state]
    : game.status === 'final' ? `Final ${game.home_score}-${game.away_score} · ${saved?.points ?? 0} pts`
    : 'Locked';
  return (
    <View style={{ padding: spacing.md }}>
      <Row style={{ alignItems: 'flex-start' }}>
        {side('home')}
        <View style={{ width: 70, alignItems: 'center', paddingTop: 8 }}>
          <Txt variant="caption" tone="muted">{game.time_tba ? 'TBA' : formatTime(kickoff(game))}</Txt>
        </View>
        {side('away')}
      </Row>
      <Txt variant="caption" tone={state === 'saved' || (saved?.points ?? 0) > 0 ? 'accent' : 'faint'}
        style={{ textAlign: 'center', marginTop: 8 }}>{status}</Txt>
    </View>
  );
}

// ── leaderboard ──────────────────────────────────────────────────────────────

function Leaderboard({ account }: { account: PickemAccount }) {
  const { sport } = useAppState();
  const { colors } = useTheme();
  const [scope, setScope] = useState<'season' | 'week'>('season');
  const [group, setGroup] = useState<number | undefined>();
  const groups = useQuery({ queryKey: ['pickem-groups', account.id], queryFn: () => pickemApi.groups(account) });
  const board = useQuery({
    queryKey: ['pickem-board', sport, scope, group],
    queryFn: () => pickemApi.leaderboard(account, sport, scope, group),
  });
  const report = (userId: string, nickname: string) => Alert.alert(nickname, 'Report this nickname as offensive?', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Report', style: 'destructive', onPress: () => pickemApi.report(account, userId).catch(() => {}) },
  ]);

  return (
    <View>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md }}>
        <Segmented value={scope} onChange={setScope}
          options={[{ value: 'season', label: 'This season' }, { value: 'week', label: 'This week' }]} />
      </View>
      <ChipRow>
        <Chip label="Everyone" active={group === undefined} onPress={() => setGroup(undefined)} />
        {(groups.data ?? []).map((g) => <Chip key={g.id} label={g.name} active={group === g.id} onPress={() => setGroup(g.id)} />)}
      </ChipRow>
      {board.isLoading ? <Loading /> : !board.data?.rows.length ? (
        <EmptyState icon="podium-outline" title="No points yet" message="Points arrive when matches finish." />
      ) : (
        <Card padded={false} style={{ marginHorizontal: spacing.lg }}>
          {board.data.rows.map((r, i) => {
            const me = r.user_id === account.id;
            return (
              <View key={r.user_id}>
                {i > 0 && <Divider inset={spacing.lg} />}
                <Pressable onLongPress={() => !me && report(r.user_id, r.nickname)}
                  style={[styles.boardRow, me && { backgroundColor: colors.accentSoft }]}>
                  <Txt variant="label" tone="muted" style={{ width: 28 }}>{r.rank}</Txt>
                  <Txt variant="body" style={{ flex: 1, fontWeight: me ? '800' : '500' }} numberOfLines={1}>{r.nickname}</Txt>
                  <Txt variant="caption" tone="faint" style={{ width: 70, textAlign: 'right' }}>{r.exact} exact</Txt>
                  <Txt variant="heading" style={{ width: 44, textAlign: 'right' }}>{r.points}</Txt>
                </Pressable>
              </View>
            );
          })}
        </Card>
      )}
      {board.data?.me && !board.data.rows.some((r) => r.user_id === account.id) && (
        <Txt variant="label" style={{ padding: spacing.lg }}>You: #{board.data.me.rank} with {board.data.me.points} pts</Txt>
      )}
      <Txt variant="caption" tone="faint" style={{ padding: spacing.lg }}>Press and hold a nickname to report it.</Txt>
    </View>
  );
}

// ── groups ───────────────────────────────────────────────────────────────────

function Groups({ account }: { account: PickemAccount }) {
  const { colors } = useTheme();
  const client = useQueryClient();
  const groups = useQuery({ queryKey: ['pickem-groups', account.id], queryFn: () => pickemApi.groups(account) });
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const refresh = () => client.invalidateQueries({ queryKey: ['pickem-groups'] });
  const run = async (fn: () => Promise<unknown>) => {
    try { await fn(); refresh(); } catch (e) { Alert.alert('Groups', e instanceof Error ? e.message : 'Something went wrong.'); }
  };
  const inputStyle = [styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceAlt }];

  return (
    <View>
      <SectionHeader title="Your groups" />
      <Card padded={false} style={{ marginHorizontal: spacing.lg }}>
        {groups.isLoading ? <Loading /> : !(groups.data ?? []).length ? (
          <Txt tone="muted" style={{ padding: spacing.lg }}>Create a group and send the code to your friends or team.</Txt>
        ) : (groups.data ?? []).map((g, i) => (
          <View key={g.id}>
            {i > 0 && <Divider inset={spacing.lg} />}
            <Row style={styles.boardRow}>
              <View style={{ flex: 1 }}>
                <Txt variant="body">{g.name}</Txt>
                <Txt variant="caption" tone="muted">{g.members} member{g.members === 1 ? '' : 's'} · code {g.code}</Txt>
              </View>
              <Pressable hitSlop={8} accessibilityLabel={`Share ${g.name} invite`}
                onPress={() => Share.share({ message: `Join my Pick'em group "${g.name}" in Ohio D3 Soccer. Code: ${g.code}` })}>
                <Ionicons name="share-outline" size={20} color={colors.accent} />
              </Pressable>
              <Pressable hitSlop={8} accessibilityLabel={`Leave ${g.name}`} style={{ marginLeft: spacing.md }}
                onPress={() => Alert.alert(g.name, 'Leave this group?', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Leave', style: 'destructive', onPress: () => run(() => pickemApi.leaveGroup(account, g.id)) },
                ])}>
                <Ionicons name="exit-outline" size={20} color={colors.textFaint} />
              </Pressable>
            </Row>
          </View>
        ))}
      </Card>
      <SectionHeader title="Create a group" />
      <Card style={{ marginHorizontal: spacing.lg, gap: spacing.sm }}>
        <TextInput value={name} onChangeText={setName} placeholder="Group name" maxLength={30} style={inputStyle}
          placeholderTextColor={colors.textFaint} />
        <Button label="Create" onPress={() => run(async () => { await pickemApi.createGroup(account, name); setName(''); })} />
      </Card>
      <SectionHeader title="Join with a code" />
      <Card style={{ marginHorizontal: spacing.lg, gap: spacing.sm }}>
        <TextInput value={code} onChangeText={(v) => setCode(v.toUpperCase())} placeholder="6-letter code" maxLength={6}
          autoCapitalize="characters" autoCorrect={false} style={inputStyle} placeholderTextColor={colors.textFaint} />
        <Button label="Join" variant="secondary" onPress={() => run(async () => { await pickemApi.joinGroup(account, code); setCode(''); })} />
      </Card>
    </View>
  );
}

function AccountCard({ account, onDelete }: { account: PickemAccount; onDelete: () => Promise<void> }) {
  return (
    <>
      <SectionHeader title="Your Pick'em account" />
      <Card style={{ marginHorizontal: spacing.lg, gap: spacing.sm }}>
        <Txt variant="body">Playing as <Txt variant="heading">{account.nickname}</Txt></Txt>
        <Button label="Save recovery code" icon="key-outline" variant="secondary"
          onPress={() => Share.share({ message: `My Ohio D3 Soccer Pick'em recovery code: ${recoveryCode(account)}` })} />
        <Pressable onPress={() => Alert.alert('Delete account', 'This deletes your picks, points and groups for good.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: () => onDelete().catch(() => {}) },
        ])}>
          <Txt variant="label" tone="live" style={{ textAlign: 'center', paddingVertical: spacing.sm }}>Delete account</Txt>
        </Pressable>
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10,
    fontSize: 16, marginVertical: spacing.sm },
  stepper: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  boardRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: 12 },
});
