import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';

import { AwardsView, RecordsView, TeamOfWeekView } from '@/components/insights';
import { LeaderRow } from '@/components/leader-row';
import { LeaguePicker } from '@/components/league-picker';
import { SeasonPicker } from '@/components/season-picker';
import { Card, Divider, Loading, SectionHeader, Segmented, Txt } from '@/components/ui';
import { spacing, useTheme } from '@/constants/theme';
import { api } from '@/lib/api';
import { useAppState, useLeague } from '@/lib/app-state';
import { usePullToRefresh } from '@/lib/hooks';
import { FIELD_CATEGORIES, KEEPER_CATEGORIES, LeaderCategory } from '@/lib/stats';

export default function StatsScreen() {
  const { colors } = useTheme();
  const { season, setSeason } = useAppState();
  const [allTime, setAllTime] = useState(false);
  const [group, setGroup] = useState<'players' | 'keepers'>('players');
  const [section, setSection] = useState<'leaders' | 'awards' | 'totw' | 'records'>('leaders');
  const client = useQueryClient();
  const { refreshing, onRefresh } = usePullToRefresh(() => client.refetchQueries({ queryKey: ['leaders'] }));
  const categories = group === 'players' ? FIELD_CATEGORIES : KEEPER_CATEGORIES;

  return (
    <ScrollView
      contentContainerStyle={{ paddingBottom: spacing.xl }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}>
      <LeaguePicker />
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md }}>
        <Segmented scrollable value={section} onChange={setSection} options={[
          { value: 'leaders', label: 'Leaders' }, { value: 'awards', label: 'Awards' },
          { value: 'totw', label: 'Team of the Week' }, { value: 'records', label: 'Records' },
        ]} />
      </View>
      {(section === 'leaders' || section === 'awards') && (
        <SeasonPicker
          value={season}
          onChange={(s) => { setAllTime(false); setSeason(s); }}
          extra={section === 'leaders' ? { label: 'All-time', active: allTime, onPress: () => setAllTime(true) } : undefined}
        />
      )}
      {section === 'leaders' && (
        <>
          <View style={{ paddingHorizontal: spacing.lg }}>
            <Segmented
              value={group}
              onChange={setGroup}
              options={[{ value: 'players', label: 'Players' }, { value: 'keepers', label: 'Goalkeepers' }]}
            />
          </View>
          {categories.map((c) => <LeaderCard key={c.stat} category={c} season={season} allTime={allTime} />)}
          <Txt variant="caption" tone="faint" style={{ padding: spacing.lg }}>
            {group === 'keepers' ? 'Save percentage and goals against average require at least 450 minutes in goal.'
              : 'Per-90 stats require 450 minutes; some schools don’t publish minutes played.'}
          </Txt>
        </>
      )}
      {section === 'awards' && <AwardsView season={season} />}
      {section === 'totw' && <View style={{ paddingTop: spacing.sm }}><TeamOfWeekView /></View>}
      {section === 'records' && <View style={{ paddingTop: spacing.md }}><RecordsView /></View>}
    </ScrollView>
  );
}

function LeaderCard({ category, season, allTime }: { category: LeaderCategory; season: number; allTime: boolean }) {
  const router = useRouter();
  const league = useLeague();
  const query = useQuery({
    queryKey: ['leaders', league, category.stat, allTime ? 'all' : season, 5],
    queryFn: () => api.leaders(category.stat, { ...league, season, allTime, limit: 5 }),
  });
  const leaders = query.data?.leaders ?? [];
  return (
    <>
      <SectionHeader
        title={category.label}
        action="See all"
        onAction={() => router.push({ pathname: '/leaders/[stat]', params: { stat: category.stat, season, allTime: allTime ? '1' : '0' } })}
      />
      <Card padded={false} style={{ marginHorizontal: spacing.lg }}>
        {query.isLoading ? <Loading /> : leaders.length === 0 ? (
          <Txt tone="muted" style={{ padding: spacing.lg }}>No data yet.</Txt>
        ) : leaders.map((l, i) => (
          <View key={`${l.player.id}-${l.season}`}>
            {i > 0 && <Divider inset={spacing.lg} />}
            <LeaderRow entry={l} rank={i + 1} value={category.format(l.value)} allTime={allTime} />
          </View>
        ))}
      </Card>
    </>
  );
}
