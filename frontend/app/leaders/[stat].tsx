import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { FlatList, RefreshControl } from 'react-native';

import { LeaderRow, seasonText } from '@/components/leader-row';
import { Divider, EmptyState, ErrorState, Loading, Txt } from '@/components/ui';
import { spacing, useTheme } from '@/constants/theme';
import { api } from '@/lib/api';
import { useLeague } from '@/lib/app-state';
import { usePullToRefresh } from '@/lib/hooks';
import { categoryFor } from '@/lib/stats';

export default function LeadersScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ stat: string; season: string; allTime?: string }>();
  const category = categoryFor(params.stat);
  const season = Number(params.season);
  const allTime = params.allTime === '1';
  const league = useLeague();
  const query = useQuery({
    queryKey: ['leaders', league, category.stat, allTime ? 'all' : season, 100],
    queryFn: () => api.leaders(category.stat, { ...league, season, allTime, limit: 100 }),
  });
  const { refreshing, onRefresh } = usePullToRefresh(query.refetch);

  return (
    <>
      <Stack.Screen options={{ title: category.label }} />
      {query.isLoading ? <Loading /> : query.isError ? <ErrorState onRetry={() => query.refetch()} /> : (
        <FlatList
          data={query.data?.leaders ?? []}
          keyExtractor={(l) => `${l.player.id}-${l.season}`}
          ListHeaderComponent={
            <Txt variant="label" tone="muted" style={{ padding: spacing.lg }}>{seasonText(allTime, season)}</Txt>
          }
          ListEmptyComponent={<EmptyState icon="stats-chart-outline" title="No data yet" />}
          ItemSeparatorComponent={() => <Divider inset={spacing.lg} />}
          renderItem={({ item, index }) => (
            <LeaderRow entry={item} rank={index + 1} value={category.format(item.value)} allTime={allTime} />
          )}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
          style={{ backgroundColor: colors.surface }}
        />
      )}
    </>
  );
}
