import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { SportSwitch } from '@/components/league-picker';
import { MatchRow } from '@/components/match-row';
import { Card, Divider, EmptyState, ErrorState, Loading, LiveDot, Row, SectionHeader, Txt } from '@/components/ui';
import { radius, spacing, useTheme } from '@/constants/theme';
import { api, ConferenceId, Game } from '@/lib/api';
import { useAppState } from '@/lib/app-state';
import { formatDayLong, isoDay, parseDay, relativeDayLabel } from '@/lib/format';
import { usePullToRefresh } from '@/lib/hooks';

const DAY_WIDTH = 64;
const LIVE_POLL = 30_000;

function pickInitialDay(days: string[]): string | undefined {
  if (!days.length) return undefined;
  const today = isoDay(new Date());
  return days.find((d) => d >= today) ?? days[days.length - 1];
}

/** One section per competition, like a scores app groups by league; the user's conference first. */
function groupGames(games: Game[], first: ConferenceId) {
  const groups = new Map<string, { title: string; order: number; games: Game[] }>();
  const add = (key: string, title: string, order: number, g: Game) => {
    if (!groups.has(key)) groups.set(key, { title, order, games: [] });
    groups.get(key)!.games.push(g);
  };
  for (const g of games) {
    const conf = g.conference;
    if (g.is_postseason && conf) add(`${conf.id}-post`, `${conf.short} Tournament`, conf.id === first ? 0 : 1, g);
    else if (g.is_postseason) add('ncaa', 'NCAA Tournament', 2, g);
    else if (conf) add(conf.id, conf.short, conf.id === first ? 3 : 4, g);
    else add('nonconf', 'Non-conference', 5, g);
  }
  return [...groups.values()].sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
}

export default function MatchesScreen() {
  const { colors } = useTheme();
  const { meta, favoriteTeam, sport, conference } = useAppState();
  const season = meta?.current_season;

  const datesQuery = useQuery({
    queryKey: ['gameDates', sport, season],
    queryFn: () => api.gameDates(sport, season!),
    enabled: !!season,
  });
  const days = useMemo(() => (datesQuery.data ?? []).map((d) => d.day), [datesQuery.data]);
  const [selected, setSelected] = useState<string>();
  useEffect(() => {
    if (days.length && (!selected || !days.includes(selected))) setSelected(pickInitialDay(days));
  }, [days, selected]);

  const liveQuery = useQuery({ queryKey: ['live', sport], queryFn: () => api.liveGames(sport), refetchInterval: LIVE_POLL });
  const live = liveQuery.data ?? [];

  const dayQuery = useQuery({
    queryKey: ['games', 'day', sport, selected],
    queryFn: () => api.games({ sport, date: selected }),
    enabled: !!selected,
    refetchInterval: (q) =>
      (q.state.data ?? []).some((g) => g.status === 'live' || g.status === 'awaiting_result') ? LIVE_POLL : 5 * 60_000,
  });

  const favoriteQuery = useQuery({
    queryKey: ['team', favoriteTeam, sport, season],
    queryFn: () => api.team(favoriteTeam!, sport, season),
    enabled: !!favoriteTeam && !!season,
  });

  const { refreshing, onRefresh } = usePullToRefresh(() =>
    Promise.all([datesQuery.refetch(), liveQuery.refetch(), dayQuery.refetch(), favoriteQuery.refetch()]));

  if (datesQuery.isError) return <ErrorState onRetry={() => datesQuery.refetch()} />;
  if (!selected) {
    return (
      <View style={{ flex: 1 }}>
        <SportSwitch />
        {datesQuery.isLoading || !season ? <Loading /> :
          <EmptyState title="No matches scheduled" message="The schedule for this season hasn't been posted yet." />}
      </View>
    );
  }

  const groups = groupGames(dayQuery.data ?? [], conference);
  const favorite = favoriteQuery.data;
  const favoriteGame = favorite?.next_game ?? favorite?.last_game;

  return (
    <View style={{ flex: 1 }}>
      <View style={{ backgroundColor: colors.surface }}><SportSwitch /></View>
      <DateStrip days={days} counts={datesQuery.data ?? []} selected={selected} onSelect={setSelected} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: spacing.xl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}>
        {live.length > 0 && (
          <>
            <Row style={styles.liveHeader}>
              <LiveDot />
              <Txt variant="heading" tone="live">Live now</Txt>
            </Row>
            <Card padded={false} style={styles.card}>
              {live.map((g, i) => (
                <View key={g.id}>
                  {i > 0 && <Divider />}
                  <MatchRow game={g} focusTeam={favoriteTeam} showCompetition />
                </View>
              ))}
            </Card>
          </>
        )}

        {favorite && favoriteGame && (
          <>
            <SectionHeader title={`${favorite.team.name} · ${favorite.next_game ? 'Next match' : 'Last match'}`} />
            <Card padded={false} style={styles.card}>
              <MatchRow game={favoriteGame} focusTeam={favoriteTeam} showDate showCompetition />
            </Card>
          </>
        )}

        <SectionHeader title={formatDayLong(parseDay(selected))} />
        {dayQuery.isLoading ? <Loading /> : dayQuery.isError ? (
          <ErrorState onRetry={() => dayQuery.refetch()} />
        ) : groups.length === 0 ? (
          <EmptyState title="No matches on this day" />
        ) : (
          groups.map((group) => (
            <View key={group.title}>
              <Txt variant="label" tone="muted" style={styles.groupTitle}>{group.title}</Txt>
              <Card padded={false} style={styles.card}>
                {group.games.map((g, i) => (
                  <View key={g.id}>
                    {i > 0 && <Divider />}
                    <MatchRow game={g} focusTeam={favoriteTeam} />
                  </View>
                ))}
              </Card>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

function DateStrip({ days, counts, selected, onSelect }: {
  days: string[]; counts: { day: string; games: number }[]; selected: string; onSelect: (d: string) => void;
}) {
  const { colors } = useTheme();
  const listRef = useRef<FlatList<string>>(null);
  const index = Math.max(0, days.indexOf(selected));
  const countFor = useMemo(() => new Map(counts.map((c) => [c.day, c.games])), [counts]);
  const today = isoDay(new Date());

  useEffect(() => {
    const t = setTimeout(() => listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true }), 50);
    return () => clearTimeout(t);
  }, [index]);

  return (
    <View style={{ backgroundColor: colors.surface, borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }}>
      <FlatList
        ref={listRef}
        horizontal
        data={days}
        keyExtractor={(d) => d}
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={index}
        getItemLayout={(_, i) => ({ length: DAY_WIDTH, offset: DAY_WIDTH * i, index: i })}
        onScrollToIndexFailed={() => {}}
        contentContainerStyle={{ paddingHorizontal: spacing.sm, paddingVertical: spacing.sm }}
        renderItem={({ item }) => {
          const active = item === selected;
          const d = parseDay(item);
          const label = relativeDayLabel(item);
          const short = ['Today', 'Yesterday', 'Tomorrow'].includes(label);
          return (
            <Pressable
              onPress={() => onSelect(item)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${formatDayLong(d)}, ${countFor.get(item)} matches`}
              style={[styles.day, active && { backgroundColor: colors.accent }]}>
              <Txt variant="caption" tone={active ? 'onAccent' : item === today ? 'accent' : 'muted'} numberOfLines={1}>
                {short ? label : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]}
              </Txt>
              <Txt variant="heading" tone={active ? 'onAccent' : 'default'}>{d.getDate()}</Txt>
              <Txt variant="caption" tone={active ? 'onAccent' : 'faint'}>
                {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]}
              </Txt>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: spacing.lg },
  liveHeader: { gap: 8, paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.sm },
  groupTitle: { paddingHorizontal: spacing.lg + 4, paddingTop: spacing.sm, paddingBottom: 6, textTransform: 'uppercase', letterSpacing: 0.6 },
  day: { width: DAY_WIDTH - 6, marginHorizontal: 3, alignItems: 'center', paddingVertical: 6, borderRadius: radius.md },
});
