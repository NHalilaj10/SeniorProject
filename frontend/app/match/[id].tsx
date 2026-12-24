import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { MatchRow } from '@/components/match-row';
import { MatchCard, ShareButton } from '@/components/share-cards';
import {
  Card, CompareBar, Divider, EmptyState, ErrorState, LiveDot, Loading, Row, Segmented, TeamLogo, Txt,
} from '@/components/ui';
import { radius, spacing, useTheme } from '@/constants/theme';
import { api, GameDetail, LineupPlayer, Side, TeamRef } from '@/lib/api';
import { competitionLabel, formatDayLong, formatTime, kickoff, statusLabel } from '@/lib/format';
import { usePullToRefresh } from '@/lib/hooks';

type Tab = 'summary' | 'stats' | 'lineups' | 'h2h';

export default function MatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const query = useQuery({
    queryKey: ['game', id],
    queryFn: () => api.game(id),
    refetchInterval: (q) => (q.state.data?.status === 'live' ? 30_000 : false),
  });
  const { refreshing, onRefresh } = usePullToRefresh(query.refetch);
  const [tab, setTab] = useState<Tab>('summary');

  if (query.isLoading) return <Loading />;
  if (query.isError || !query.data) return <ErrorState onRetry={() => query.refetch()} />;
  const game = query.data;
  const d = game.details;

  const tabs: { value: Tab; label: string }[] = [{ value: 'summary', label: 'Summary' }];
  if (d?.team_stats.length) tabs.push({ value: 'stats', label: 'Stats' });
  if (d && (d.lineups.home.starters.length || d.lineups.away.starters.length)) tabs.push({ value: 'lineups', label: 'Lineups' });
  if (game.head_to_head.length) tabs.push({ value: 'h2h', label: 'H2H' });
  const activeTab = tabs.some((t) => t.value === tab) ? tab : 'summary';

  return (
    <>
      <Stack.Screen options={{
        title: `${game.home.abbreviation ?? game.home.name} vs ${game.away.abbreviation ?? game.away.name}`,
        headerRight: () => <ShareButton card={<MatchCard game={game} />} label="Share this match" />,
      }} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: spacing.xl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}>
        <Header game={game} />
        {tabs.length > 1 && (
          <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.lg }}>
            <Segmented options={tabs} value={activeTab} onChange={setTab} />
          </View>
        )}
        {activeTab === 'summary' && <Summary game={game} />}
        {activeTab === 'stats' && d && (
          <Card style={styles.card}>
            {d.home.periods.length > 0 && (
              <CompareBar label="Half-time" left={d.home.periods[0]} right={d.away.periods[0]} />
            )}
            {d.team_stats.map((s) => (
              <CompareBar key={s.label} label={s.label} left={s.home} right={s.away}
                lowerIsBetter={/foul|offside/i.test(s.label)} />
            ))}
          </Card>
        )}
        {activeTab === 'lineups' && d && <Lineups game={game} />}
        {activeTab === 'h2h' && <HeadToHead game={game} />}
      </ScrollView>
    </>
  );
}

function Header({ game }: { game: GameDetail }) {
  const router = useRouter();
  const { colors } = useTheme();
  const live = game.status === 'live';
  const showScore = game.home_score != null && (game.status === 'final' || live);
  const date = kickoff(game);

  const team = (t: TeamRef) => (
    <Pressable
      style={styles.headerTeam}
      disabled={!t.id}
      onPress={() => t.id && router.push({ pathname: '/team/[id]', params: { id: t.id, season: game.season, sport: game.sport } })}>
      <TeamLogo team={t} size={56} />
      <Txt variant="heading" numberOfLines={2} style={{ textAlign: 'center', marginTop: spacing.sm }}>{t.name}</Txt>
    </Pressable>
  );

  return (
    <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
      <Txt variant="caption" tone="muted" style={{ textAlign: 'center' }}>
        {competitionLabel(game)} · {formatDayLong(date)}
      </Txt>
      <Row style={{ marginTop: spacing.lg, alignItems: 'flex-start' }}>
        {team(game.home)}
        <View style={styles.headerCenter}>
          {showScore ? (
            <Txt variant="display" tone={live ? 'live' : 'default'}>{game.home_score} - {game.away_score}</Txt>
          ) : (
            <Txt variant="title">{game.time_tba ? 'TBA' : formatTime(date)}</Txt>
          )}
          <Row style={{ gap: 6, marginTop: 4 }}>
            {live ? <LiveDot /> : null}
            <Txt variant="label" tone={live ? 'live' : 'muted'}>
              {game.status === 'scheduled' ? (game.time_tba ? 'Time to be announced' : 'Kickoff') : statusLabel(game)}
            </Txt>
          </Row>
          {game.result_note ? (
            <Txt variant="caption" tone="muted" style={{ textAlign: 'center', marginTop: 4 }}>{game.result_note}</Txt>
          ) : null}
        </View>
        {team(game.away)}
      </Row>
      {game.details?.goals.length ? <GoalScorers game={game} /> : null}
    </View>
  );
}

function GoalScorers({ game }: { game: GameDetail }) {
  const { colors } = useTheme();
  const goals = game.details!.goals;
  const col = (side: Side) => (
    <View style={{ flex: 1, alignItems: side === 'home' ? 'flex-end' : 'flex-start', gap: 2 }}>
      {goals.filter((g) => g.side === side).map((g, i) => (
        <Txt key={i} variant="caption" tone="muted" numberOfLines={1}>
          {g.scorer ?? 'Goal'} {g.minute ? `${g.minute}'` : ''}{g.penalty ? ' (P)' : ''}{g.own_goal ? ' (OG)' : ''}
        </Txt>
      ))}
    </View>
  );
  return (
    <Row style={{ marginTop: spacing.md, alignItems: 'flex-start', gap: spacing.md }}>
      {col('home')}
      <Ionicons name="football-outline" size={14} color={colors.textFaint} />
      {col('away')}
    </Row>
  );
}

function Summary({ game }: { game: GameDetail }) {
  const { colors } = useTheme();
  const d = game.details;
  const events = [
    ...(d?.goals ?? []).map((g) => ({ kind: 'goal' as const, minute: g.minute ?? 0, side: g.side, goal: g })),
    ...(d?.cards ?? []).map((c) => ({ kind: 'card' as const, minute: c.minute ?? 0, side: c.side, card: c })),
  ].sort((a, b) => a.minute - b.minute);

  const links: { key: keyof GameDetail['links']; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { key: 'livestats', label: game.status === 'final' ? 'Official stats' : 'Live stats', icon: 'pulse-outline' },
    { key: 'video', label: 'Watch', icon: 'play-circle-outline' },
    { key: 'recap', label: 'Recap', icon: 'newspaper-outline' },
    { key: 'boxscore', label: 'Box score', icon: 'document-text-outline' },
  ];
  const available = links.filter((l) => game.links[l.key]);

  return (
    <>
      {events.length > 0 && (
        <Card padded={false} style={styles.card}>
          {events.map((e, i) => (
            <View key={i}>
              {i > 0 && <Divider />}
              <Row style={[styles.event, e.side === 'away' && { flexDirection: 'row-reverse' }]}>
                <Txt variant="label" tone="muted" style={{ width: 36, textAlign: 'center' }}>{e.minute ? `${e.minute}'` : ''}</Txt>
                {e.kind === 'goal' ? (
                  <Ionicons name="football" size={18} color={colors.text} />
                ) : (
                  <View style={[styles.card_icon, { backgroundColor: e.card.type === 'red' ? colors.red : colors.yellow }]} />
                )}
                <View style={{ flexShrink: 1, alignItems: e.side === 'away' ? 'flex-end' : 'flex-start' }}>
                  <Txt variant="body" numberOfLines={1}>
                    {e.kind === 'goal' ? e.goal.scorer ?? 'Goal' : e.card.player ?? 'Card'}
                    {e.kind === 'goal' && e.goal.penalty ? ' (pen.)' : ''}
                    {e.kind === 'goal' && e.goal.own_goal ? ' (o.g.)' : ''}
                  </Txt>
                  {e.kind === 'goal' && e.goal.assists.length > 0 && (
                    <Txt variant="caption" tone="muted" numberOfLines={1}>Assist: {e.goal.assists.join(', ')}</Txt>
                  )}
                </View>
              </Row>
            </View>
          ))}
        </Card>
      )}

      {available.length > 0 && (
        <Row style={[styles.card, { gap: spacing.sm, flexWrap: 'wrap' }]}>
          {available.map((l) => (
            <Pressable
              key={l.key}
              onPress={() => WebBrowser.openBrowserAsync(game.links[l.key]!)}
              style={({ pressed }) => [styles.link, { backgroundColor: colors.surface, borderColor: colors.border },
                pressed && { opacity: 0.8 }]}>
              <Ionicons name={l.icon} size={18} color={colors.accent} />
              <Txt variant="label">{l.label}</Txt>
            </Pressable>
          ))}
        </Row>
      )}

      <Card padded={false} style={styles.card}>
        <InfoRow icon="calendar-outline" label={`${formatDayLong(kickoff(game))}${game.time_tba ? '' : ` · ${formatTime(kickoff(game))}`}`} />
        {game.location ? <><Divider inset={48} /><InfoRow icon="location-outline" label={game.location} /></> : null}
        <Divider inset={48} />
        <InfoRow icon="trophy-outline" label={game.tournament ?? competitionLabel(game)} />
      </Card>

      {!d && game.status === 'final' && (
        <Txt variant="caption" tone="faint" style={{ padding: spacing.lg, textAlign: 'center' }}>
          Detailed match events aren’t available for this game.
        </Txt>
      )}
    </>
  );
}

function InfoRow({ icon, label }: { icon: keyof typeof Ionicons.glyphMap; label: string }) {
  const { colors } = useTheme();
  return (
    <Row style={{ gap: 14, paddingHorizontal: spacing.lg, paddingVertical: 12 }}>
      <Ionicons name={icon} size={18} color={colors.textMuted} />
      <Txt variant="body" style={{ flex: 1 }}>{label}</Txt>
    </Row>
  );
}

function Lineups({ game }: { game: GameDetail }) {
  const [side, setSide] = useState<Side>('home');
  const lineup = game.details!.lineups[side];
  const list = (title: string, players: LineupPlayer[]) => players.length > 0 && (
    <>
      <Txt variant="label" tone="muted" style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: 4 }}>{title}</Txt>
      {players.map((p, i) => (
        <View key={`${p.number}-${p.name}`}>
          {i > 0 && <Divider inset={spacing.lg} />}
          <Row style={{ paddingHorizontal: spacing.lg, paddingVertical: 10, gap: 12 }}>
            <Txt variant="label" tone="muted" style={{ width: 26, textAlign: 'right' }}>{p.number}</Txt>
            <Txt variant="body" style={{ flex: 1 }} numberOfLines={1}>{p.name}</Txt>
            {p.goals ? <Txt variant="caption">⚽ {p.goals > 1 ? `×${p.goals}` : ''}</Txt> : null}
            {p.assists ? <Txt variant="caption" tone="muted">A{p.assists > 1 ? `×${p.assists}` : ''}</Txt> : null}
            <Txt variant="caption" tone="faint" style={{ width: 34, textAlign: 'right' }}>{p.position ?? ''}</Txt>
          </Row>
        </View>
      ))}
    </>
  );
  return (
    <>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.lg }}>
        <Segmented value={side} onChange={setSide}
          options={[{ value: 'home', label: game.home.name }, { value: 'away', label: game.away.name }]} />
      </View>
      <Card padded={false} style={styles.card}>
        {list('Starting XI', lineup.starters)}
        {list('Substitutes', lineup.subs)}
        {!lineup.starters.length && <EmptyState icon="people-outline" title="Lineup not available" />}
      </Card>
    </>
  );
}

function HeadToHead({ game }: { game: GameDetail }) {
  const homeId = game.home.id;
  const tally = { home: 0, away: 0, draws: 0 };
  for (const g of game.head_to_head) {
    if (!g.winner) tally.draws += 1;
    else if ((g.winner === 'home' ? g.home.id : g.away.id) === homeId) tally.home += 1;
    else tally.away += 1;
  }
  return (
    <>
      <Card style={styles.card}>
        <Row style={{ justifyContent: 'space-around' }}>
          {[[tally.home, `${game.home.name} wins`], [tally.draws, 'Draws'], [tally.away, `${game.away.name} wins`]].map(([n, label]) => (
            <View key={label as string} style={{ alignItems: 'center', flex: 1 }}>
              <Txt variant="title">{n}</Txt>
              <Txt variant="caption" tone="muted" numberOfLines={1}>{label}</Txt>
            </View>
          ))}
        </Row>
      </Card>
      <Card padded={false} style={styles.card}>
        {game.head_to_head.map((g, i) => (
          <View key={g.id}>
            {i > 0 && <Divider />}
            <MatchRow game={g} showDate showCompetition />
          </View>
        ))}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.xl, borderBottomWidth: StyleSheet.hairlineWidth },
  headerTeam: { flex: 1, alignItems: 'center' },
  headerCenter: { width: 130, alignItems: 'center', paddingTop: 8 },
  card: { marginHorizontal: spacing.lg, marginTop: spacing.lg },
  event: { gap: 10, paddingHorizontal: spacing.md, paddingVertical: 12 },
  card_icon: { width: 12, height: 16, borderRadius: 2 },
  link: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10,
    borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth,
  },
});
