import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { MatchRow } from '@/components/match-row';
import { SeasonPicker } from '@/components/season-picker';
import { StandingsTable } from '@/components/standings-table';
import {
  Card, Divider, EmptyState, ErrorState, FormBadges, Loading, PlayerPhoto, Row, SectionHeader, Segmented, StatTile,
  TeamLogo, Txt,
} from '@/components/ui';
import { spacing, useTheme } from '@/constants/theme';
import { api, LeaderMini, SportId, SquadPlayer, TeamOverview, TeamRecord } from '@/lib/api';
import { useAppState } from '@/lib/app-state';
import { useFollows } from '@/lib/follows';
import { num, pct, recordText, seasonLabel } from '@/lib/format';
import { usePullToRefresh } from '@/lib/hooks';

type Tab = 'overview' | 'matches' | 'squad' | 'stats' | 'history';

export default function TeamScreen() {
  const params = useLocalSearchParams<{ id: string; season?: string; sport?: SportId }>();
  const id = params.id;
  const { colors } = useTheme();
  const app = useAppState();
  const sport = params.sport ?? app.sport;
  const [season, setSeason] = useState<number | undefined>(params.season ? Number(params.season) : undefined);
  const [tab, setTab] = useState<Tab>('overview');

  const overview = useQuery({ queryKey: ['team', id, sport, season ?? 'latest'], queryFn: () => api.team(id, sport, season) });
  const activeSeason = season ?? overview.data?.season;
  const { refreshing, onRefresh } = usePullToRefresh(overview.refetch);
  const isFavorite = app.favoriteTeam === id;
  const follows = useFollows();
  const following = follows.isFollowingTeam(id);

  if (overview.isLoading) return <Loading />;
  if (overview.isError || !overview.data) return <ErrorState onRetry={() => overview.refetch()} />;
  const data = overview.data;
  const team = data.team;

  return (
    <>
      <Stack.Screen
        options={{
          title: team.name,
          headerRight: () => (
            <Row style={{ gap: 4 }}>
              <Pressable onPress={() => follows.toggleTeam(id)} hitSlop={8} style={{ paddingHorizontal: 8 }}
                accessibilityLabel={following ? 'Stop score alerts for this team' : 'Get score alerts for this team'}>
                <Ionicons name={following ? 'notifications' : 'notifications-outline'} size={22}
                  color={following ? colors.accent : colors.text} />
              </Pressable>
              <Pressable onPress={() => app.setFavoriteTeam(isFavorite ? null : id)} hitSlop={8} style={{ paddingHorizontal: 8 }}
                accessibilityLabel={isFavorite ? 'Remove favorite team' : 'Set as favorite team'}>
                <Ionicons name={isFavorite ? 'star' : 'star-outline'} size={22} color={isFavorite ? colors.yellow : colors.text} />
              </Pressable>
            </Row>
          ),
        }}
      />
      <ScrollView
        contentContainerStyle={{ paddingBottom: spacing.xl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}>
        <View style={[styles.hero, { backgroundColor: team.color ?? colors.header }]}>
          <View style={styles.heroLogo}><TeamLogo team={team} size={64} /></View>
          <View style={{ flex: 1 }}>
            <Txt variant="title" style={{ color: team.text_color ?? '#fff' }} numberOfLines={1}>{team.name}</Txt>
            <Txt variant="caption" style={{ color: team.text_color ?? '#fff', opacity: 0.85 }}>{team.location ?? team.full_name}</Txt>
            <Txt variant="label" style={{ color: team.text_color ?? '#fff', marginTop: 6 }}>
              {data.standing && data.conference ? `${ordinal(data.standing.rank)} in ${data.conference.short} · ` : ''}
              {recordText(data.record.overall)} overall
            </Txt>
          </View>
        </View>
        <SeasonPicker value={activeSeason!} onChange={setSeason} seasons={data.seasons} />
        <View style={{ paddingHorizontal: spacing.lg }}>
          <Segmented scrollable value={tab} onChange={setTab} options={[
            { value: 'overview', label: 'Overview' }, { value: 'matches', label: 'Matches' },
            { value: 'squad', label: 'Squad' }, { value: 'stats', label: 'Stats' }, { value: 'history', label: 'History' },
          ]} />
        </View>
        {tab === 'overview' && <Overview data={data} />}
        {tab === 'matches' && <Matches teamId={id} sport={sport} season={activeSeason!} />}
        {tab === 'squad' && <Squad teamId={id} sport={sport} season={activeSeason!} />}
        {tab === 'stats' && <TeamStatsTab data={data} teamId={id} season={activeSeason!} />}
        {tab === 'history' && <History teamId={id} sport={sport} onSelect={(s) => { setSeason(s); setTab('overview'); }} />}
      </ScrollView>
    </>
  );
}

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function Overview({ data }: { data: TeamOverview }) {
  const league = { sport: data.sport, conference: data.conference?.id ?? 'oac' } as const;
  const standings = useQuery({
    queryKey: ['standings', league, data.season],
    queryFn: () => api.standings(league, data.season),
    enabled: !!data.conference,
  });
  const r = data.record;
  return (
    <>
      {data.next_game && (
        <>
          <SectionHeader title="Next match" />
          <Card padded={false} style={styles.card}><MatchRow game={data.next_game} focusTeam={data.team.id} showDate showCompetition /></Card>
        </>
      )}
      {data.last_game && (
        <>
          <SectionHeader title="Last match" />
          <Card padded={false} style={styles.card}><MatchRow game={data.last_game} focusTeam={data.team.id} showDate showCompetition /></Card>
        </>
      )}
      <SectionHeader title="Season" />
      <Card style={styles.card}>
        {data.form.length > 0 && (
          <Row style={{ justifyContent: 'space-between', marginBottom: spacing.md }}>
            <Txt variant="label" tone="muted">Form</Txt>
            <FormBadges form={data.form} />
          </Row>
        )}
        <View style={styles.tiles}>
          <StatTile label="Overall" value={recordText(r.overall)} />
          <StatTile label={data.conference?.short ?? 'Conference'} value={recordText(r.conference)} sub={data.standing ? `${data.standing.points} pts` : undefined} />
          <StatTile label="Goals for" value={num(r.overall.goals_for)} sub={perGame(r.overall.goals_for, r.overall)} />
          <StatTile label="Goals against" value={num(r.overall.goals_against)} sub={perGame(r.overall.goals_against, r.overall)} />
          <StatTile label="Home" value={recordText(r.home)} />
          <StatTile label="Away" value={recordText(r.away)} />
        </View>
      </Card>
      <LeaderBlock title="Top scorers" items={data.leaders.goals} />
      <LeaderBlock title="Most assists" items={data.leaders.assists} />
      {standings.data?.table.length ? (
        <>
          <SectionHeader title={`${data.conference?.short} table`} />
          <Card padded={false} style={styles.card}>
            <StandingsTable rows={standings.data.table} season={data.season} highlight={data.team.id} variant="compact"
              tournamentSpots={standings.data.tournament_spots} />
          </Card>
        </>
      ) : null}
    </>
  );
}

function perGame(total: number, rec: TeamRecord) {
  return rec.played ? `${(total / rec.played).toFixed(2)} per game` : undefined;
}

function LeaderBlock({ title, items }: { title: string; items: LeaderMini[] }) {
  const router = useRouter();
  if (!items.length) return null;
  return (
    <>
      <SectionHeader title={title} />
      <Card padded={false} style={styles.card}>
        {items.map((p, i) => (
          <View key={p.id}>
            {i > 0 && <Divider inset={68} />}
            <Pressable onPress={() => router.push(`/player/${p.id}`)} style={styles.playerRow}>
              <PlayerPhoto name={p.name} uri={p.photo_url} size={40} />
              <Txt variant="body" style={{ flex: 1 }} numberOfLines={1}>{p.name}</Txt>
              <Txt variant="heading">{p.value}</Txt>
            </Pressable>
          </View>
        ))}
      </Card>
    </>
  );
}

function Matches({ teamId, sport, season }: { teamId: string; sport: SportId; season: number }) {
  const query = useQuery({ queryKey: ['teamGames', teamId, sport, season], queryFn: () => api.teamGames(teamId, sport, season) });
  if (query.isLoading) return <Loading />;
  if (query.isError) return <ErrorState onRetry={() => query.refetch()} />;
  const games = query.data ?? [];
  if (!games.length) return <EmptyState title="No matches this season" />;
  const upcoming = games.filter((g) => g.status === 'scheduled' || g.status === 'live');
  const played = games.filter((g) => !upcoming.includes(g)).reverse();
  const block = (title: string, list: typeof games) => list.length > 0 && (
    <>
      <SectionHeader title={title} />
      <Card padded={false} style={styles.card}>
        {list.map((g, i) => (
          <View key={g.id}>
            {i > 0 && <Divider />}
            <MatchRow game={g} focusTeam={teamId} showDate showCompetition />
          </View>
        ))}
      </Card>
    </>
  );
  return <>{block('Upcoming', upcoming)}{block('Results', played)}</>;
}

const POSITION_GROUPS: [string, RegExp][] = [
  ['Goalkeepers', /^(GK|G)\b/],
  ['Defenders', /^(D|DF|DEF|B|CB|FB|LB|RB)\b/],
  ['Midfielders', /^(M|MF|MID|CM|DM|AM)\b/],
  ['Forwards', /^(F|FW|FWD|ST|A|W)\b/],
];

function positionGroup(p: SquadPlayer) {
  if (p.is_keeper) return 'Goalkeepers';
  const pos = (p.position ?? '').toUpperCase().split(/[/\s,-]/)[0];
  return POSITION_GROUPS.find(([, re]) => re.test(pos))?.[0] ?? 'Squad';
}

function Squad({ teamId, sport, season }: { teamId: string; sport: SportId; season: number }) {
  const router = useRouter();
  const query = useQuery({ queryKey: ['squad', teamId, sport, season], queryFn: () => api.squad(teamId, sport, season) });
  const groups = useMemo(() => {
    const map = new Map<string, SquadPlayer[]>();
    for (const p of query.data?.players ?? []) {
      if (!p.on_roster && !p.games_played && !p.gk_games_played) continue;
      const g = positionGroup(p);
      map.set(g, [...(map.get(g) ?? []), p]);
    }
    const order = [...POSITION_GROUPS.map(([n]) => n), 'Squad'];
    return order.filter((n) => map.has(n)).map((n) => ({ name: n, players: map.get(n)! }));
  }, [query.data]);

  if (query.isLoading) return <Loading />;
  if (query.isError) return <ErrorState onRetry={() => query.refetch()} />;
  if (!groups.length) return <EmptyState icon="people-outline" title="Roster not available" />;
  return (
    <>
      {groups.map((g) => (
        <View key={g.name}>
          <SectionHeader title={`${g.name} (${g.players.length})`} />
          <Card padded={false} style={styles.card}>
            {g.players.map((p, i) => (
              <View key={p.id}>
                {i > 0 && <Divider inset={68} />}
                <Pressable onPress={() => router.push(`/player/${p.id}`)} style={styles.playerRow}>
                  <PlayerPhoto name={p.name} uri={p.photo_url} size={40} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="body" numberOfLines={1}>{p.name}</Txt>
                    <Txt variant="caption" tone="muted" numberOfLines={1}>
                      {[p.jersey ? `#${p.jersey}` : null, p.position, p.class_year, p.hometown].filter(Boolean).join(' · ')}
                    </Txt>
                  </View>
                  <Txt variant="label" tone="muted">
                    {p.is_keeper && p.gk_games_played ? `${p.saves ?? 0} SV` :
                      p.games_played ? `${p.goals ?? 0}G ${p.assists ?? 0}A` : ''}
                  </Txt>
                </Pressable>
              </View>
            ))}
          </Card>
        </View>
      ))}
    </>
  );
}

type SortKey = 'points' | 'goals' | 'assists' | 'shots' | 'games_played' | 'minutes';

function TeamStatsTab({ data, teamId, season }: { data: TeamOverview; teamId: string; season: number }) {
  const router = useRouter();
  const { colors } = useTheme();
  const squad = useQuery({ queryKey: ['squad', teamId, data.sport, season], queryFn: () => api.squad(teamId, data.sport, season) });
  const [sort, setSort] = useState<SortKey>('points');
  const s = data.stats;
  const r = data.record.overall;
  const players = (squad.data?.players ?? []).filter((p) => p.games_played)
    .sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1) || a.name.localeCompare(b.name));
  const cols: { key: SortKey; label: string }[] = [
    { key: 'games_played', label: 'GP' }, { key: 'goals', label: 'G' }, { key: 'assists', label: 'A' },
    { key: 'points', label: 'PTS' }, { key: 'shots', label: 'SH' },
  ];

  return (
    <>
      <SectionHeader title="Team" />
      <Card style={styles.card}>
        <View style={styles.tiles}>
          <StatTile label="Goals" value={num(r.goals_for)} sub={perGame(r.goals_for, r)} />
          <StatTile label="Conceded" value={num(r.goals_against)} sub={perGame(r.goals_against, r)} />
          <StatTile label="Clean sheets" value={num(r.clean_sheets)} />
          <StatTile label="Shots" value={num(s?.shots)} sub={s?.shots_against != null ? `${s.shots_against} against` : undefined} />
          <StatTile label="On target" value={num(s?.shots_on_goal)}
            sub={s?.shots && s.shots_on_goal != null ? pct(s.shots_on_goal / s.shots, 0) : undefined} />
          <StatTile label="Corners" value={num(s?.corners)} />
          <StatTile label="Saves" value={num(s?.saves)} />
          <StatTile label="Yellow cards" value={num(s?.yellow_cards)} />
          <StatTile label="Red cards" value={num(s?.red_cards)} />
        </View>
      </Card>
      <SectionHeader title="Players" />
      <Card padded={false} style={styles.card}>
        <Row style={[styles.tableRow, { paddingVertical: 8 }]}>
          <Txt variant="caption" tone="faint" style={{ flex: 1 }}>Player</Txt>
          {cols.map((c) => (
            <Pressable key={c.key} onPress={() => setSort(c.key)} style={styles.tableCell} hitSlop={6}>
              <Txt variant="caption" tone={sort === c.key ? 'accent' : 'faint'} style={{ fontWeight: '700' }}>{c.label}</Txt>
            </Pressable>
          ))}
        </Row>
        <Divider />
        {squad.isLoading ? <Loading /> : players.map((p, i) => (
          <View key={p.id}>
            {i > 0 && <Divider inset={spacing.lg} />}
            <Pressable onPress={() => router.push(`/player/${p.id}`)}
              style={({ pressed }) => [styles.tableRow, pressed && { backgroundColor: colors.surfaceAlt }]}>
              <Txt variant="body" numberOfLines={1} style={{ flex: 1 }}>{p.name}</Txt>
              {cols.map((c) => (
                <Txt key={c.key} variant="label" tone={sort === c.key ? 'default' : 'muted'} style={styles.tableCell}>
                  {p[c.key] ?? '–'}
                </Txt>
              ))}
            </Pressable>
          </View>
        ))}
      </Card>
    </>
  );
}

function History({ teamId, sport, onSelect }: { teamId: string; sport: SportId; onSelect: (season: number) => void }) {
  const { colors } = useTheme();
  const query = useQuery({ queryKey: ['teamHistory', teamId, sport], queryFn: () => api.teamHistory(teamId, sport) });
  if (query.isLoading) return <Loading />;
  if (query.isError) return <ErrorState onRetry={() => query.refetch()} />;
  return (
    <Card padded={false} style={[styles.card, { marginTop: spacing.lg }]}>
      <Row style={[styles.tableRow, { paddingVertical: 8 }]}>
        <Txt variant="caption" tone="faint" style={{ width: 64 }}>Season</Txt>
        <Txt variant="caption" tone="faint" style={{ width: 36, textAlign: 'center' }}>Pos</Txt>
        <Txt variant="caption" tone="faint" style={{ width: 40 }}>Conf</Txt>
        <Txt variant="caption" tone="faint" style={{ width: 70, textAlign: 'center' }}>Overall</Txt>
        <Txt variant="caption" tone="faint" style={{ flex: 1 }}>Top scorer</Txt>
      </Row>
      <Divider />
      {query.data?.seasons.map((s, i) => (
        <View key={s.season}>
          {i > 0 && <Divider inset={spacing.lg} />}
          <Pressable onPress={() => onSelect(s.season)}
            style={({ pressed }) => [styles.tableRow, pressed && { backgroundColor: colors.surfaceAlt }]}>
            <Txt variant="label" style={{ width: 64 }}>{seasonLabel(s.season)}</Txt>
            <Txt variant="label" tone={s.rank === 1 ? 'accent' : 'default'} style={{ width: 36, textAlign: 'center' }}>
              {s.rank ?? '–'}
            </Txt>
            <Txt variant="caption" tone="faint" style={{ width: 40 }}>{s.conference?.short ?? ''}</Txt>
            <Txt variant="label" tone="muted" style={{ width: 70, textAlign: 'center' }}>{recordText(s.overall)}</Txt>
            <Txt variant="caption" tone="muted" style={{ flex: 1 }} numberOfLines={1}>
              {s.top_scorer ? `${s.top_scorer.name} (${s.top_scorer.goals})` : '–'}
            </Txt>
          </Pressable>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, padding: spacing.lg, paddingVertical: spacing.xl },
  heroLogo: { width: 80, height: 80, borderRadius: 40, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  card: { marginHorizontal: spacing.lg },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  playerRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: spacing.lg, paddingVertical: 10 },
  tableRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: 11 },
  tableCell: { width: 38, alignItems: 'center', textAlign: 'center' },
});
