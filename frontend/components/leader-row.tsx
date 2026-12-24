import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { spacing, useTheme } from '@/constants/theme';
import type { Leaders } from '@/lib/api';
import { seasonLabel } from '@/lib/format';
import { PlayerPhoto, Row, TeamLogo, Txt } from './ui';

type Entry = Leaders['leaders'][number];

export function LeaderRow({ entry, rank, value, allTime }: { entry: Entry; rank: number; value: string; allTime?: boolean }) {
  const router = useRouter();
  const { colors } = useTheme();
  const top = rank === 1;
  return (
    <Pressable
      onPress={() => router.push(`/player/${entry.player.id}`)}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceAlt }]}>
      <Txt variant="label" tone="faint" style={styles.rank}>{rank}</Txt>
      <PlayerPhoto name={entry.player.name} uri={entry.player.photo_url} size={top ? 44 : 36} />
      <View style={{ flex: 1 }}>
        <Txt variant={top ? 'heading' : 'body'} numberOfLines={1}>{entry.player.name}</Txt>
        <Row style={{ gap: 6, marginTop: 2 }}>
          <TeamLogo team={entry.team} size={14} />
          <Txt variant="caption" tone="muted" numberOfLines={1}>
            {entry.team.name}
            {allTime ? ` · ${entry.seasons} season${entry.seasons > 1 ? 's' : ''}` : ''}
            {!allTime && entry.games_played ? ` · ${entry.games_played} GP` : ''}
          </Txt>
        </Row>
      </View>
      <Txt variant={top ? 'title' : 'heading'} tone={top ? 'accent' : 'default'}>{value}</Txt>
    </Pressable>
  );
}

export function seasonText(allTime: boolean, season: number) {
  return allTime ? 'All-time (since 2020)' : `${seasonLabel(season)} season`;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing.lg, paddingVertical: 10 },
  rank: { width: 18, textAlign: 'center' },
});
