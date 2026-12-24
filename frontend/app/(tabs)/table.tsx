import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';

import { BracketView } from '@/components/bracket';
import { LeaguePicker } from '@/components/league-picker';
import { SeasonPicker } from '@/components/season-picker';
import { StandingsLegend, StandingsTable } from '@/components/standings-table';
import { Card, EmptyState, ErrorState, Loading, Segmented, Txt } from '@/components/ui';
import { spacing, useTheme } from '@/constants/theme';
import { api } from '@/lib/api';
import { useAppState, useLeague } from '@/lib/app-state';
import { usePullToRefresh } from '@/lib/hooks';

export default function TableScreen() {
  const { colors } = useTheme();
  const { season, setSeason, favoriteTeam } = useAppState();
  const league = useLeague();
  const [view, setView] = useState<'standings' | 'playoffs'>('standings');
  const standings = useQuery({ queryKey: ['standings', league, season], queryFn: () => api.standings(league, season) });
  const bracket = useQuery({
    queryKey: ['bracket', league, season],
    queryFn: () => api.bracket(league, season),
    enabled: view === 'playoffs',
    refetchInterval: (q) => (q.state.data?.status === 'in_progress' ? 30_000 : false),
  });
  const active = view === 'standings' ? standings : bracket;
  const { refreshing, onRefresh } = usePullToRefresh(active.refetch);

  return (
    <ScrollView
      contentContainerStyle={{ paddingBottom: spacing.xl }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}>
      <LeaguePicker />
      <SeasonPicker value={season} onChange={setSeason} />
      <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.md }}>
        <Segmented value={view} onChange={setView}
          options={[{ value: 'standings', label: 'Standings' }, { value: 'playoffs', label: 'Playoffs' }]} />
      </View>

      {active.isLoading ? <Loading /> : active.isError ? <ErrorState onRetry={() => active.refetch()} /> :
        view === 'playoffs' ? (bracket.data ? <BracketView data={bracket.data} /> : null) :
        !standings.data?.table.length ? <EmptyState icon="podium-outline" title="No standings yet" /> : (
          <>
            <Card padded={false} style={{ marginHorizontal: spacing.lg }}>
              <StandingsTable rows={standings.data.table} season={season} highlight={favoriteTeam}
                tournamentSpots={standings.data.tournament_spots} />
            </Card>
            {standings.data.tournament_spots ? <StandingsLegend /> : null}
            <Txt variant="caption" tone="faint" style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
              Conference games only. 3 points for a win, 1 for a tie. Form shows the last five matches in all competitions.
            </Txt>
          </>
        )}
    </ScrollView>
  );
}
