import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { LeaguePicker } from '@/components/league-picker';
import { SeasonPicker } from '@/components/season-picker';
import { Button, EmptyState, ErrorState, Loading, Row, TeamLogo, Txt } from '@/components/ui';
import { radius, spacing, useTheme } from '@/constants/theme';
import { api } from '@/lib/api';
import { useAppState, useLeague } from '@/lib/app-state';
import { recordText } from '@/lib/format';
import { usePullToRefresh } from '@/lib/hooks';

export default function TeamsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { season, setSeason, favoriteTeam } = useAppState();
  const league = useLeague();
  const teams = useQuery({ queryKey: ['teams', league, season], queryFn: () => api.teams(league.sport, season, league.conference) });
  const standings = useQuery({ queryKey: ['standings', league, season], queryFn: () => api.standings(league, season) });
  const { refreshing, onRefresh } = usePullToRefresh(() => Promise.all([teams.refetch(), standings.refetch()]));
  const byTeam = new Map((standings.data?.table ?? []).map((r) => [r.team.id, r]));

  return (
    <ScrollView
      contentContainerStyle={{ paddingBottom: spacing.xl }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}>
      <LeaguePicker />
      <SeasonPicker value={season} onChange={setSeason} />
      {teams.isLoading ? <Loading /> : teams.isError ? <ErrorState onRetry={() => teams.refetch()} /> :
        !teams.data?.length ? <EmptyState icon="shield-outline" title="No teams" /> : (
          <View style={styles.grid}>
            {teams.data.map((t) => {
              const s = byTeam.get(t.id);
              return (
                <Pressable
                  key={t.id}
                  onPress={() => router.push({ pathname: '/team/[id]', params: { id: t.id!, season } })}
                  style={({ pressed }) => [styles.tile, { backgroundColor: colors.surface, borderColor: colors.border },
                    pressed && { opacity: 0.85 }]}>
                  <View style={[styles.stripe, { backgroundColor: t.color ?? colors.accent }]} />
                  {t.id === favoriteTeam ? (
                    <Ionicons name="star" size={14} color={colors.yellow} style={styles.star} />
                  ) : null}
                  <TeamLogo team={t} size={52} />
                  <Txt variant="heading" numberOfLines={1} style={{ marginTop: spacing.sm }}>{t.name}</Txt>
                  {s ? (
                    <Txt variant="caption" tone="muted">#{s.rank} · {s.points} pts · {recordText(s.overall)}</Txt>
                  ) : <Txt variant="caption" tone="faint"> </Txt>}
                </Pressable>
              );
            })}
          </View>
        )}
      <Row style={{ paddingHorizontal: spacing.lg, gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Button label="Compare teams" icon="git-compare-outline" variant="secondary" onPress={() => router.push('/compare/teams')} />
        </View>
      </Row>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, padding: spacing.lg, paddingTop: spacing.xs },
  tile: {
    flexBasis: '47%', flexGrow: 1, alignItems: 'center', paddingTop: spacing.xl, paddingBottom: spacing.lg,
    paddingHorizontal: spacing.md, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden',
  },
  stripe: { position: 'absolute', top: 0, left: 0, right: 0, height: 4 },
  star: { position: 'absolute', top: 10, right: 10 },
});
