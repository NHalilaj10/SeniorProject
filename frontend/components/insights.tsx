import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { radius, spacing, useTheme } from '@/constants/theme';
import { api, AwardEntry, LeaderStat, TeamOfWeek, TotwPlayer } from '@/lib/api';
import { useLeague } from '@/lib/app-state';
import { formatDayShort, isoDay, num, parseDay, pct, seasonLabel } from '@/lib/format';
import { LeaderRow } from './leader-row';
import { MatchRow } from './match-row';
import { ShareButton } from './share-cards';
import { Card, Divider, EmptyState, ErrorState, Loading, PlayerPhoto, Row, SectionHeader, Segmented, TeamLogo, Txt } from './ui';

// ── Team of the Week ─────────────────────────────────────────────────────────

const PITCH = '#1F7A45';
const LINES: ('FWD' | 'MID' | 'DEF' | 'GK')[] = ['FWD', 'MID', 'DEF', 'GK'];

function shiftWeek(start: string, weeks: number) {
  const d = parseDay(start);
  d.setDate(d.getDate() + weeks * 7);
  return isoDay(d);
}

export function TeamOfWeekView() {
  const { colors } = useTheme();
  const league = useLeague();
  const [week, setWeek] = useState<string | undefined>();
  const query = useQuery({ queryKey: ['totw', league, week ?? 'latest'], queryFn: () => api.teamOfWeek(league, week) });
  const data = query.data;

  if (query.isLoading) return <Loading />;
  if (query.isError) return <ErrorState onRetry={() => query.refetch()} />;
  if (!data?.week_start) return <EmptyState icon="shirt-outline" title="No matches played yet" />;
  const start = data.week_start;
  const empty = !Object.values(data.lines).some((l) => l && l.length);

  return (
    <View>
      <Row style={styles.weekNav}>
        <Pressable onPress={() => setWeek(shiftWeek(start, -1))} hitSlop={12} accessibilityLabel="Previous week">
          <Ionicons name="chevron-back" size={22} color={colors.textMuted} />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Txt variant="heading">Week of {formatDayShort(parseDay(start))}</Txt>
          <Txt variant="caption" tone="muted">
            {data.games_with_box_scores} of {data.games} matches with box scores
          </Txt>
        </View>
        <Pressable onPress={() => setWeek(shiftWeek(start, 1))} hitSlop={12} accessibilityLabel="Next week">
          <Ionicons name="chevron-forward" size={22} color={colors.textMuted} />
        </Pressable>
        {!empty && <ShareButton card={<TotwShareCard data={data} />} label="Share Team of the Week" />}
      </Row>
      {empty ? <EmptyState icon="shirt-outline" title="Not enough box scores this week" /> : (
        <>
          <Pitch data={data} />
          {data.player_of_the_week && <PlayerOfWeek p={data.player_of_the_week} />}
          <Txt variant="caption" tone="faint" style={{ padding: spacing.lg }}>
            Picked from box scores: goals, assists, shots on target, wins, and clean sheets for defenders and keepers.
            Some schools don&apos;t publish box scores in a readable format, so their home games aren&apos;t counted.
          </Txt>
        </>
      )}
    </View>
  );
}

function Pitch({ data, compact }: { data: TeamOfWeek; compact?: boolean }) {
  return (
    <View style={[styles.pitch, compact && { marginHorizontal: 0, borderRadius: 0, paddingVertical: 10 }]}>
      <View style={styles.halfway} />
      <View style={styles.circle} />
      {LINES.map((pos) => (
        <Row key={pos} style={styles.pitchRow}>
          {(data.lines[pos] ?? []).map((p) => <PitchPlayer key={`${p.name}-${p.team.id}`} p={p} compact={compact} />)}
        </Row>
      ))}
    </View>
  );
}

function PitchPlayer({ p, compact }: { p: TotwPlayer; compact?: boolean }) {
  const router = useRouter();
  const stat = p.pos === 'GK' ? `${p.saves} SV${p.clean_sheets ? ' · CS' : ''}`
    : [p.goals ? `${p.goals}G` : '', p.assists ? `${p.assists}A` : ''].filter(Boolean).join(' ') || `${p.sog} SOG`;
  return (
    <Pressable disabled={!p.player_id || compact} onPress={() => p.player_id && router.push(`/player/${p.player_id}`)}
      style={{ alignItems: 'center', width: compact ? 74 : 82 }}>
      <View style={styles.crestBubble}><TeamLogo team={p.team} size={compact ? 22 : 26} /></View>
      <Text numberOfLines={1} style={styles.pitchName}>{p.name.split(' ').slice(-1)[0]}</Text>
      <Text style={styles.pitchStat}>{stat}</Text>
    </Pressable>
  );
}

function PlayerOfWeek({ p }: { p: TotwPlayer }) {
  const router = useRouter();
  return (
    <>
      <SectionHeader title="Player of the Week" />
      <Card padded={false} style={{ marginHorizontal: spacing.lg }}>
        <Pressable disabled={!p.player_id} onPress={() => p.player_id && router.push(`/player/${p.player_id}`)}
          style={styles.row}>
          <TeamLogo team={p.team} size={36} />
          <View style={{ flex: 1 }}>
            <Txt variant="heading">{p.name}</Txt>
            <Txt variant="caption" tone="muted">
              {p.team.name} · {p.pos === 'GK' ? `${p.saves} saves, ${p.clean_sheets} clean sheet(s)`
                : `${p.goals} G, ${p.assists} A in ${p.games} match${p.games > 1 ? 'es' : ''}`}
            </Txt>
          </View>
          <Ionicons name="trophy" size={22} color="#F5C518" />
        </Pressable>
      </Card>
    </>
  );
}

function TotwShareCard({ data }: { data: TeamOfWeek }) {
  return (
    <View style={{ width: 360, height: 450, backgroundColor: PITCH }}>
      <View style={{ alignItems: 'center', paddingTop: 16 }}>
        <Text style={[styles.pitchName, { fontSize: 18 }]}>TEAM OF THE WEEK</Text>
        <Text style={styles.pitchStat}>Week of {formatDayShort(parseDay(data.week_start!))}</Text>
      </View>
      <Pitch data={data} compact />
      <Text style={[styles.pitchStat, { position: 'absolute', bottom: 12, alignSelf: 'center', fontWeight: '800' }]}>
        ⚽ Ohio D3 Soccer
      </Text>
    </View>
  );
}

// ── Awards ───────────────────────────────────────────────────────────────────

export function AwardsView({ season }: { season: number }) {
  const league = useLeague();
  const query = useQuery({ queryKey: ['awards', league, season], queryFn: () => api.awards(league, season) });
  if (query.isLoading) return <Loading />;
  if (query.isError || !query.data) return <ErrorState onRetry={() => query.refetch()} />;
  const races: { key: 'player' | 'goalkeeper' | 'rookie'; title: string; detail: (e: AwardEntry) => string }[] = [
    { key: 'player', title: 'Player of the Year', detail: (e) => `${e.goals} G · ${e.assists} A · ${e.games_played} GP` },
    { key: 'goalkeeper', title: 'Goalkeeper of the Year', detail: (e) => `${pct(e.save_pct ?? null)} saves · ${num(e.gaa, 2)} GAA · ${e.shutouts} CS` },
    { key: 'rookie', title: 'Rookie of the Year', detail: (e) => `${e.goals} G · ${e.assists} A · ${e.games_played} GP` },
  ];
  return (
    <View>
      <Txt variant="caption" tone="faint" style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
        Unofficial {seasonLabel(season)} races based on stats: points (goals count double) for players; save
        percentage, goals against, clean sheets and wins for keepers (450+ minutes); first-years for rookies.
      </Txt>
      {races.map((race) => (
        <View key={race.key}>
          <SectionHeader title={race.title} />
          <Card padded={false} style={{ marginHorizontal: spacing.lg }}>
            {query.data[race.key].length === 0 ? <Txt tone="muted" style={{ padding: spacing.lg }}>No qualifiers yet.</Txt> :
              query.data[race.key].slice(0, 5).map((e, i) => (
                <View key={e.id}>
                  {i > 0 && <Divider inset={spacing.lg} />}
                  <AwardRow entry={e} rank={i + 1} detail={race.detail(e)} />
                </View>
              ))}
          </Card>
        </View>
      ))}
    </View>
  );
}

function AwardRow({ entry, rank, detail }: { entry: AwardEntry; rank: number; detail: string }) {
  const router = useRouter();
  return (
    <Pressable onPress={() => router.push(`/player/${entry.id}`)} style={styles.row}>
      <Txt variant="label" tone="faint" style={{ width: 16, textAlign: 'center' }}>{rank}</Txt>
      <PlayerPhoto name={entry.name} uri={entry.photo_url} size={40} />
      <View style={{ flex: 1 }}>
        <Txt variant="body" numberOfLines={1}>{entry.name}</Txt>
        <Row style={{ gap: 6 }}>
          <TeamLogo team={entry.team} size={14} />
          <Txt variant="caption" tone="muted" numberOfLines={1}>{detail}</Txt>
        </Row>
      </View>
      {rank === 1 ? <Ionicons name="trophy" size={18} color="#F5C518" /> : null}
    </Pressable>
  );
}

// ── Records ──────────────────────────────────────────────────────────────────

const RECORD_STATS: { stat: LeaderStat; label: string }[] = [
  { stat: 'goals', label: 'Goals' }, { stat: 'assists', label: 'Assists' }, { stat: 'points', label: 'Points' },
  { stat: 'saves', label: 'Saves' }, { stat: 'shutouts', label: 'Clean sheets' },
];

export function RecordsView() {
  const league = useLeague();
  const [scope, setScope] = useState<'season' | 'career'>('season');
  const [stat, setStat] = useState<LeaderStat>('goals');
  const leaders = useQuery({
    queryKey: ['records-leaders', league, stat, scope],
    queryFn: () => api.leaders(stat, { ...league, allTime: scope === 'career', bestSeasons: scope === 'season', limit: 10 }),
  });
  const teams = useQuery({ queryKey: ['records', league], queryFn: () => api.records(league) });

  return (
    <View>
      <View style={{ paddingHorizontal: spacing.lg, gap: spacing.sm }}>
        <Segmented value={scope} onChange={setScope}
          options={[{ value: 'season', label: 'Best single season' }, { value: 'career', label: 'Career' }]} />
        <Segmented scrollable value={stat} onChange={setStat}
          options={RECORD_STATS.map((s) => ({ value: s.stat, label: s.label }))} />
      </View>
      <Card padded={false} style={{ marginHorizontal: spacing.lg, marginTop: spacing.md }}>
        {leaders.isLoading ? <Loading /> : (leaders.data?.leaders ?? []).map((l, i) => (
          <View key={`${l.player.id}-${l.season}`}>
            {i > 0 && <Divider inset={spacing.lg} />}
            <LeaderRow entry={l} rank={i + 1} allTime={scope === 'career'}
              value={`${l.value}${scope === 'season' ? ` (${seasonLabel(l.season)})` : ''}`} />
          </View>
        ))}
      </Card>

      {teams.data && (
        <>
          <SectionHeader title="Biggest wins" />
          <Card padded={false} style={{ marginHorizontal: spacing.lg }}>
            {teams.data.biggest_wins.slice(0, 5).map((g, i) => (
              <View key={g.id}>{i > 0 && <Divider />}<MatchRow game={g} showDate showCompetition /></View>
            ))}
          </Card>
          <SectionHeader title="Highest-scoring matches" />
          <Card padded={false} style={{ marginHorizontal: spacing.lg }}>
            {teams.data.highest_scoring.slice(0, 5).map((g, i) => (
              <View key={g.id}>{i > 0 && <Divider />}<MatchRow game={g} showDate showCompetition /></View>
            ))}
          </Card>
          <SectionHeader title="Best seasons" />
          <Card padded={false} style={{ marginHorizontal: spacing.lg }}>
            {teams.data.best_seasons.slice(0, 8).map((s, i) => (
              <View key={`${s.team.id}-${s.season}`}>
                {i > 0 && <Divider inset={spacing.lg} />}
                <Row style={styles.row}>
                  <TeamLogo team={s.team} size={24} />
                  <Txt variant="body" style={{ flex: 1 }}>{s.team.name} · {seasonLabel(s.season)}</Txt>
                  <Txt variant="heading">{s.overall_wins}-{s.overall_losses}-{s.overall_ties}</Txt>
                </Row>
              </View>
            ))}
          </Card>
          <Txt variant="caption" tone="faint" style={{ padding: spacing.lg }}>Records cover 2020 onward.</Txt>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  weekNav: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, gap: spacing.sm },
  pitch: {
    marginHorizontal: spacing.lg, borderRadius: radius.lg, backgroundColor: PITCH, paddingVertical: 18, gap: 18,
    overflow: 'hidden',
  },
  halfway: { position: 'absolute', left: 0, right: 0, top: '50%', height: 2, backgroundColor: 'rgba(255,255,255,0.18)' },
  circle: {
    position: 'absolute', alignSelf: 'center', top: '50%', marginTop: -50, width: 100, height: 100, borderRadius: 50,
    borderWidth: 2, borderColor: 'rgba(255,255,255,0.18)',
  },
  pitchRow: { justifyContent: 'space-evenly' },
  crestBubble: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  pitchName: { color: '#fff', fontWeight: '800', fontSize: 12, marginTop: 4 },
  pitchStat: { color: 'rgba(255,255,255,0.85)', fontSize: 11, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing.lg, paddingVertical: 11 },
});
