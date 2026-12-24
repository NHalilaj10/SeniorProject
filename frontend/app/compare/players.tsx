import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { PlayerPicker } from '@/components/pickers';
import { Card, Chip, ChipRow, CompareBar, EmptyState, Loading, PlayerPhoto, Row, Txt } from '@/components/ui';
import { radius, spacing, useTheme } from '@/constants/theme';
import { api, FieldStats, KeeperStats, Player } from '@/lib/api';
import { num, pct, seasonLabel } from '@/lib/format';

/** season null = the player's most recent season with stats. */
type Slot = { id: number; season: number | 'career' | null } | null;

function statsFor(p: Player, season: number | 'career') {
  if (season === 'career') return { field: p.career.stats, keeper: p.career.keeper };
  const s = p.seasons.find((x) => x.season === season);
  return { field: s?.stats ?? null, keeper: s?.keeper ?? null };
}

function defaultSeason(p: Player): number | 'career' {
  return p.seasons.find((s) => s.stats || s.keeper)?.season ?? 'career';
}

type Metric<T> = { label: string; get: (s: T) => number | null; fmt?: (v: number) => string; lower?: boolean };

const per90 = (v: number | null, mins: number | null) => (v != null && mins ? (v * 90) / mins : null);

const FIELD: Metric<FieldStats>[] = [
  { label: 'Appearances', get: (s) => s.games_played },
  { label: 'Starts', get: (s) => s.games_started },
  { label: 'Goals', get: (s) => s.goals },
  { label: 'Assists', get: (s) => s.assists },
  { label: 'Points', get: (s) => s.points },
  { label: 'Goals per 90', get: (s) => per90(s.goals, s.minutes), fmt: (v) => v.toFixed(2) },
  { label: 'Shots', get: (s) => s.shots },
  { label: 'Shots on goal', get: (s) => s.shots_on_goal },
  { label: 'Conversion', get: (s) => (s.shots ? (s.goals ?? 0) / s.shots : null), fmt: (v) => pct(v, 0) },
  { label: 'Game-winning goals', get: (s) => s.game_winners },
  { label: 'Minutes', get: (s) => s.minutes },
  { label: 'Yellow cards', get: (s) => s.yellow_cards, lower: true },
];

const KEEPER: Metric<KeeperStats>[] = [
  { label: 'Appearances', get: (s) => s.games_played },
  { label: 'Minutes', get: (s) => s.minutes, fmt: (v) => num(v) },
  { label: 'Save %', get: (s) => s.save_pct, fmt: (v) => pct(v) },
  { label: 'Goals against avg', get: (s) => s.gaa, fmt: (v) => v.toFixed(2), lower: true },
  { label: 'Saves', get: (s) => s.saves },
  { label: 'Clean sheets', get: (s) => s.shutouts },
  { label: 'Wins', get: (s) => s.wins },
  { label: 'Goals against', get: (s) => s.goals_against, lower: true },
];

export default function ComparePlayersScreen() {
  const params = useLocalSearchParams<{ a?: string; b?: string }>();
  const [slots, setSlots] = useState<[Slot, Slot]>([
    params.a ? { id: Number(params.a), season: null } : null,
    params.b ? { id: Number(params.b), season: null } : null,
  ]);
  const [picking, setPicking] = useState<0 | 1 | null>(null);

  const a = useQuery({ queryKey: ['player', String(slots[0]?.id)], queryFn: () => api.player(slots[0]!.id), enabled: !!slots[0] });
  const b = useQuery({ queryKey: ['player', String(slots[1]?.id)], queryFn: () => api.player(slots[1]!.id), enabled: !!slots[1] });
  const players = [a.data, b.data] as const;

  const setSeason = (i: 0 | 1, season: number | 'career') =>
    setSlots((prev) => prev.map((s, j) => (j === i && s ? { ...s, season } : s)) as [Slot, Slot]);
  const seasonOf = (i: 0 | 1) => slots[i]?.season ?? (players[i] ? defaultSeason(players[i]!) : 'career');

  const ready = players[0] && players[1] && slots[0] && slots[1];
  const sa = ready ? statsFor(players[0]!, seasonOf(0)) : null;
  const sb = ready ? statsFor(players[1]!, seasonOf(1)) : null;
  const keepers = !!(players[0]?.is_keeper && players[1]?.is_keeper && sa?.keeper && sb?.keeper);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl }}>
      <Row style={{ padding: spacing.lg, gap: spacing.md, alignItems: 'stretch' }}>
        {[0, 1].map((i) => (
          <SlotCard key={i} player={players[i as 0 | 1]} loading={(i === 0 ? a : b).isLoading && !!slots[i]}
            onPress={() => setPicking(i as 0 | 1)} />
        ))}
      </Row>

      {[0, 1].map((i) => {
        const p = players[i as 0 | 1];
        const slot = slots[i];
        if (!p || !slot) return null;
        return (
          <View key={i}>
            <Txt variant="caption" tone="muted" style={{ paddingHorizontal: spacing.lg }}>{p.name}</Txt>
            <ChipRow>
              <Chip label="Career" active={seasonOf(i as 0 | 1) === 'career'} onPress={() => setSeason(i as 0 | 1, 'career')} />
              {p.seasons.filter((s) => s.stats || s.keeper).map((s) => (
                <Chip key={s.season} label={seasonLabel(s.season)} active={seasonOf(i as 0 | 1) === s.season}
                  onPress={() => setSeason(i as 0 | 1, s.season)} />
              ))}
            </ChipRow>
          </View>
        );
      })}

      {!slots[0] || !slots[1] ? (
        <EmptyState icon="people-outline" title="Pick two players" message="Compare any two players from any seasons since 2020." />
      ) : !ready ? <Loading /> : (
        <Card style={{ marginHorizontal: spacing.lg }}>
          {keepers
            ? KEEPER.map((m) => <MetricRow key={m.label} m={m} a={sa!.keeper} b={sb!.keeper} />)
            : FIELD.map((m) => <MetricRow key={m.label} m={m} a={sa!.field} b={sb!.field} />)}
        </Card>
      )}

      <PlayerPicker
        visible={picking !== null}
        onClose={() => setPicking(null)}
        onPick={(p) => {
          setSlots((prev) => prev.map((s, j) => (j === picking ? { id: p.id, season: null } : s)) as [Slot, Slot]);
          setPicking(null);
        }}
      />
    </ScrollView>
  );
}

function MetricRow<T>({ m, a, b }: { m: Metric<T>; a: T | null; b: T | null }) {
  const va = a ? m.get(a) : null;
  const vb = b ? m.get(b) : null;
  const f = (v: number | null) => (v == null ? '–' : m.fmt ? m.fmt(v) : String(v));
  return <CompareBar label={m.label} left={va} right={vb} leftLabel={f(va)} rightLabel={f(vb)} lowerIsBetter={m.lower} />;
}

function SlotCard({ player, loading, onPress }: { player: Player | undefined; loading: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => [styles.slot, { borderColor: player ? player.team.color ?? colors.accent : colors.border,
        backgroundColor: colors.surface }, pressed && { opacity: 0.85 }]}>
      {loading ? <Loading /> : player ? (
        <>
          <PlayerPhoto name={player.name} uri={player.photo_url} size={64} />
          <Txt variant="heading" numberOfLines={2} style={{ textAlign: 'center', marginTop: spacing.sm }}>{player.name}</Txt>
          <Txt variant="caption" tone="muted">{player.team.name}</Txt>
          <Txt variant="caption" tone="accent" style={{ marginTop: 4 }}>Change</Txt>
        </>
      ) : (
        <>
          <View style={[styles.plus, { borderColor: colors.border }]}><Txt variant="title" tone="faint">+</Txt></View>
          <Txt variant="label" tone="muted" style={{ marginTop: spacing.sm }}>Choose player</Txt>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  slot: { flex: 1, alignItems: 'center', padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1.5, minHeight: 170 },
  plus: { width: 64, height: 64, borderRadius: 32, borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
});
