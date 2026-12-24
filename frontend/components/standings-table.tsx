import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { spacing, useTheme } from '@/constants/theme';
import type { StandingRow } from '@/lib/api';
import { recordText } from '@/lib/format';
import { Divider, FormBadges, Row, TeamLogo, Txt } from './ui';

type Props = {
  rows: StandingRow[];
  season: number;
  highlight?: string | null;
  variant?: 'full' | 'compact';
  /** How many teams make the conference tournament (marked with a bar); none when unknown. */
  tournamentSpots?: number | null;
};

export function StandingsTable({ rows, season, highlight, variant = 'full', tournamentSpots }: Props) {
  const router = useRouter();
  const { colors } = useTheme();
  const full = variant === 'full';

  return (
    <View>
      <Row style={styles.header}>
        <Txt variant="caption" tone="faint" style={styles.rank}>#</Txt>
        <Txt variant="caption" tone="faint" style={{ flex: 1 }}>Team</Txt>
        <Txt variant="caption" tone="faint" style={styles.num}>P</Txt>
        {full ? <Txt variant="caption" tone="faint" style={styles.rec}>W-L-T</Txt> : null}
        <Txt variant="caption" tone="faint" style={styles.num}>GD</Txt>
        <Txt variant="caption" tone="faint" style={[styles.num, styles.pts]}>PTS</Txt>
      </Row>
      <Divider />
      {rows.map((r, i) => {
        const mine = r.team.id === highlight;
        return (
          <View key={r.team.id ?? r.team.name}>
            <Pressable
              onPress={() => router.push({ pathname: '/team/[id]', params: { id: r.team.id!, season } })}
              style={({ pressed }) => [styles.row, mine && { backgroundColor: colors.accentSoft },
                pressed && { backgroundColor: colors.surfaceAlt }]}>
              <View style={[styles.qualifier, { backgroundColor: tournamentSpots && r.rank <= tournamentSpots ? colors.accent : 'transparent' }]} />
              <Txt variant="label" tone="muted" style={styles.rank}>{r.rank}</Txt>
              <Row style={{ flex: 1, gap: 10 }}>
                <TeamLogo team={r.team} size={22} />
                <View style={{ flex: 1 }}>
                  <Txt variant="body" numberOfLines={1} style={mine ? { fontWeight: '800' } : undefined}>{r.team.name}</Txt>
                  {full && r.form.length ? <View style={{ marginTop: 4 }}><FormBadges form={r.form} size={14} /></View> : null}
                </View>
              </Row>
              <Txt variant="label" style={styles.num}>{r.played}</Txt>
              {full ? <Txt variant="label" tone="muted" style={styles.rec}>{recordText(r)}</Txt> : null}
              <Txt variant="label" tone="muted" style={styles.num}>{r.goal_diff > 0 ? `+${r.goal_diff}` : r.goal_diff}</Txt>
              <Txt variant="heading" style={[styles.num, styles.pts]}>{r.points}</Txt>
            </Pressable>
            {i < rows.length - 1 ? <Divider inset={spacing.lg} /> : null}
          </View>
        );
      })}
    </View>
  );
}

export function StandingsLegend() {
  const { colors } = useTheme();
  return (
    <Row style={{ gap: 8, paddingHorizontal: spacing.lg, paddingVertical: spacing.md }}>
      <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: colors.accent }} />
      <Txt variant="caption" tone="muted">Conference tournament qualification</Txt>
    </Row>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: 11 },
  qualifier: { position: 'absolute', left: 0, top: 8, bottom: 8, width: 3, borderRadius: 2 },
  rank: { width: 24 },
  num: { width: 34, textAlign: 'center' },
  rec: { width: 62, textAlign: 'center' },
  pts: { width: 38 },
});
