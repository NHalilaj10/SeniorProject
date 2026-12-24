import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { spacing, useTheme } from '@/constants/theme';
import type { Game, TeamRef } from '@/lib/api';
import { competitionLabel, formatDayShort, kickoff, statusLabel } from '@/lib/format';
import { LiveDot, Row, TeamLogo, Txt } from './ui';

type Props = {
  game: Game;
  /** Highlight this team (favorite, or the team whose page we're on). */
  focusTeam?: string | null;
  showDate?: boolean;
  showCompetition?: boolean;
};

export function MatchRow({ game, focusTeam, showDate, showCompetition }: Props) {
  const router = useRouter();
  const { colors } = useTheme();
  const live = game.status === 'live';
  const hasScore = game.home_score != null && game.away_score != null &&
    (game.status === 'final' || live);

  const side = (team: TeamRef, align: 'left' | 'right', won: boolean) => (
    <Row style={[styles.side, align === 'left' ? { justifyContent: 'flex-end' } : null]}>
      {align === 'right' ? <TeamLogo team={team} size={24} /> : null}
      <Txt
        variant="body"
        numberOfLines={1}
        tone={game.status === 'final' && !won && game.winner ? 'muted' : 'default'}
        style={[styles.name, { textAlign: align === 'left' ? 'right' : 'left' },
          team.id && team.id === focusTeam && { fontWeight: '800' }]}>
        {team.name}
      </Txt>
      {align === 'left' ? <TeamLogo team={team} size={24} /> : null}
    </Row>
  );

  return (
    <Pressable
      onPress={() => router.push(`/match/${game.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${game.home.name} versus ${game.away.name}, ${statusLabel(game)}`}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceAlt }]}>
      {(showDate || showCompetition) && (
        <Row style={styles.meta}>
          {showDate ? <Txt variant="caption" tone="faint">{formatDayShort(kickoff(game))}</Txt> : null}
          {showCompetition ? <Txt variant="caption" tone="faint">{competitionLabel(game)}</Txt> : null}
        </Row>
      )}
      <Row>
        {side(game.home, 'left', game.winner === 'home')}
        <View style={styles.center}>
          {hasScore ? (
            <View style={[styles.scoreBox, live && { backgroundColor: colors.liveSoft }]}>
              <Txt variant="heading" tone={live ? 'live' : 'default'}>
                {game.home_score} - {game.away_score}
              </Txt>
            </View>
          ) : (
            <Txt variant="label" tone={live ? 'live' : game.status === 'scheduled' ? 'default' : 'muted'}
              style={{ textAlign: 'center' }} numberOfLines={1}>
              {live ? 'LIVE' : statusLabel(game)}
            </Txt>
          )}
          {hasScore ? (
            <Row style={{ gap: 4, marginTop: 2 }}>
              {live ? <LiveDot /> : null}
              <Txt variant="caption" tone={live ? 'live' : 'faint'}>{statusLabel(game)}</Txt>
            </Row>
          ) : null}
        </View>
        {side(game.away, 'right', game.winner === 'away')}
      </Row>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: spacing.md, paddingHorizontal: spacing.md },
  meta: { justifyContent: 'space-between', marginBottom: 6, paddingHorizontal: 4 },
  side: { flex: 1, gap: 8 },
  name: { flexShrink: 1 },
  center: { width: 84, alignItems: 'center' },
  scoreBox: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
});
