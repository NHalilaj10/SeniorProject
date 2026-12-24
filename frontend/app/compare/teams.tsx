import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { TeamPicker } from '@/components/pickers';
import { Card, Chip, ChipRow, CompareBar, EmptyState, Loading, Row, TeamLogo, Txt } from '@/components/ui';
import { radius, spacing, useTheme } from '@/constants/theme';
import { api, TeamOverview } from '@/lib/api';
import { useAppState } from '@/lib/app-state';
import { pct, seasonLabel } from '@/lib/format';

type Slot = { id: string; season: number } | null;

type Metric = { label: string; get: (t: TeamOverview) => number | null; fmt?: (v: number) => string; lower?: boolean };

const perGame = (v: number, played: number) => (played ? v / played : null);

const METRICS: Metric[] = [
  { label: 'Conference position', get: (t) => t.standing?.rank ?? null, lower: true },
  { label: 'Conference points', get: (t) => t.standing?.points ?? null },
  { label: 'Wins', get: (t) => t.record.overall.wins },
  { label: 'Losses', get: (t) => t.record.overall.losses, lower: true },
  { label: 'Ties', get: (t) => t.record.overall.ties },
  {
    label: 'Win %',
    get: (t) => (t.record.overall.played ? (t.record.overall.wins + t.record.overall.ties / 2) / t.record.overall.played : null),
    fmt: (v) => pct(v, 0),
  },
  { label: 'Goals scored', get: (t) => t.record.overall.goals_for },
  { label: 'Goals conceded', get: (t) => t.record.overall.goals_against, lower: true },
  { label: 'Goals per game', get: (t) => perGame(t.record.overall.goals_for, t.record.overall.played), fmt: (v) => v.toFixed(2) },
  { label: 'Conceded per game', get: (t) => perGame(t.record.overall.goals_against, t.record.overall.played), fmt: (v) => v.toFixed(2), lower: true },
  { label: 'Clean sheets', get: (t) => t.record.overall.clean_sheets },
  { label: 'Shots', get: (t) => t.stats?.shots ?? null },
  { label: 'Shots on goal', get: (t) => t.stats?.shots_on_goal ?? null },
  { label: 'Corners', get: (t) => t.stats?.corners ?? null },
  { label: 'Yellow cards', get: (t) => t.stats?.yellow_cards ?? null, lower: true },
];

export default function CompareTeamsScreen() {
  const params = useLocalSearchParams<{ a?: string; b?: string }>();
  const { season, sport } = useAppState();
  const [slots, setSlots] = useState<[Slot, Slot]>([
    params.a ? { id: params.a, season } : null,
    params.b ? { id: params.b, season } : null,
  ]);
  const [picking, setPicking] = useState<0 | 1 | null>(null);

  const qa = useQuery({ queryKey: ['team', slots[0]?.id, sport, slots[0]?.season], queryFn: () => api.team(slots[0]!.id, sport, slots[0]!.season), enabled: !!slots[0] });
  const qb = useQuery({ queryKey: ['team', slots[1]?.id, sport, slots[1]?.season], queryFn: () => api.team(slots[1]!.id, sport, slots[1]!.season), enabled: !!slots[1] });
  const teams = [qa.data, qb.data] as const;

  const setSeason = (i: 0 | 1, s: number) =>
    setSlots((prev) => prev.map((x, j) => (j === i && x ? { ...x, season: s } : x)) as [Slot, Slot]);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl }}>
      <Row style={{ padding: spacing.lg, gap: spacing.md, alignItems: 'stretch' }}>
        {[0, 1].map((i) => (
          <SlotCard key={i} data={teams[i as 0 | 1]} loading={(i === 0 ? qa : qb).isLoading && !!slots[i]}
            onPress={() => setPicking(i as 0 | 1)} />
        ))}
      </Row>

      {[0, 1].map((i) => {
        const t = teams[i as 0 | 1];
        const slot = slots[i];
        if (!t || !slot) return null;
        return (
          <View key={i}>
            <Txt variant="caption" tone="muted" style={{ paddingHorizontal: spacing.lg }}>{t.team.name} season</Txt>
            <ChipRow>
              {t.seasons.map((s) => (
                <Chip key={s} label={seasonLabel(s)} active={slot.season === s} onPress={() => setSeason(i as 0 | 1, s)} />
              ))}
            </ChipRow>
          </View>
        );
      })}

      {!slots[0] || !slots[1] ? (
        <EmptyState icon="shield-outline" title="Pick two teams"
          message="Compare two teams in the same season, or one program across different seasons." />
      ) : !teams[0] || !teams[1] ? <Loading /> : (
        <Card style={{ marginHorizontal: spacing.lg }}>
          {METRICS.map((m) => {
            const va = m.get(teams[0]!);
            const vb = m.get(teams[1]!);
            const f = (v: number | null) => (v == null ? '–' : m.fmt ? m.fmt(v) : String(v));
            return <CompareBar key={m.label} label={m.label} left={va} right={vb} leftLabel={f(va)} rightLabel={f(vb)}
              lowerIsBetter={m.lower} />;
          })}
        </Card>
      )}

      <TeamPicker
        visible={picking !== null}
        onClose={() => setPicking(null)}
        onPick={(t) => {
          setSlots((prev) => prev.map((s, j) => (j === picking ? { id: t.id!, season: s?.season ?? season } : s)) as [Slot, Slot]);
          setPicking(null);
        }}
      />
    </ScrollView>
  );
}

function SlotCard({ data, loading, onPress }: { data: TeamOverview | undefined; loading: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => [styles.slot, { borderColor: data?.team.color ?? colors.border, backgroundColor: colors.surface },
        pressed && { opacity: 0.85 }]}>
      {loading ? <Loading /> : data ? (
        <>
          <TeamLogo team={data.team} size={56} />
          <Txt variant="heading" numberOfLines={1} style={{ marginTop: spacing.sm }}>{data.team.name}</Txt>
          <Txt variant="caption" tone="muted">{seasonLabel(data.season)}</Txt>
          <Txt variant="caption" tone="accent" style={{ marginTop: 4 }}>Change</Txt>
        </>
      ) : (
        <>
          <View style={[styles.plus, { borderColor: colors.border }]}><Txt variant="title" tone="faint">+</Txt></View>
          <Txt variant="label" tone="muted" style={{ marginTop: spacing.sm }}>Choose team</Txt>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  slot: { flex: 1, alignItems: 'center', padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1.5, minHeight: 160 },
  plus: { width: 56, height: 56, borderRadius: 28, borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
});
