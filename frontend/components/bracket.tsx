import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { radius, spacing, useTheme } from '@/constants/theme';
import type { Bracket, BracketMatch, BracketSlot } from '@/lib/api';
import { formatDayShort, formatTime, parseDay, seasonLabel } from '@/lib/format';
import { MatchRow } from './match-row';
import { Card, Divider, EmptyState, LiveDot, Row, SectionHeader, TeamLogo, Txt } from './ui';

const CARD_WIDTH = 200;
const CARD_HEIGHT = 84;
const SLOT_HEIGHT = 112;   // vertical room per match in the busiest round
const LINK_WIDTH = 28;     // space between round columns, where connectors are drawn

export function BracketView({ data }: { data: Bracket }) {
  const { colors } = useTheme();
  if (data.status === 'none' && !data.ncaa.length) {
    return <EmptyState icon="trophy-outline" title="No tournament data" message="This season's postseason isn't available." />;
  }
  const rows = Math.max(1, ...data.rounds.map((r) => r.matches.length));
  const height = rows * SLOT_HEIGHT;

  return (
    <View>
      <StatusBanner data={data} />
      {data.rounds.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.md }}>
          {data.rounds.map((round, i) => (
            <Row key={round.name} style={{ alignItems: 'flex-start' }}>
              <View style={{ width: CARD_WIDTH }}>
                <View style={styles.roundHeader}>
                  <Txt variant="label">{round.name}</Txt>
                  <Txt variant="caption" tone="faint">{formatDayShort(parseDay(round.date))}</Txt>
                </View>
                <View style={{ height }}>
                  {round.matches.map((m, j) => (
                    <View key={m.id ?? `${round.name}-${j}`}
                      style={{ position: 'absolute', top: centerOf(j, round.matches.length, height) - CARD_HEIGHT / 2 }}>
                      <MatchCard match={m} />
                    </View>
                  ))}
                </View>
              </View>
              {i < data.rounds.length - 1 && (
                <Connectors from={round.matches.length} to={data.rounds[i + 1].matches.length} height={height}
                  color={colors.border} />
              )}
            </Row>
          ))}
        </ScrollView>
      )}

      {(data.ncaa.length > 0 || data.ncaa_dates.length > 0) && (
        <>
          <SectionHeader title="NCAA Tournament" />
          <Card padded={false} style={{ marginHorizontal: spacing.lg }}>
            {data.ncaa.map((g, i) => (
              <View key={g.id}>
                {i > 0 && <Divider />}
                <MatchRow game={g} showDate />
              </View>
            ))}
            {data.ncaa_dates.map((d, i) => (
              <View key={d.day}>
                {(i > 0 || data.ncaa.length > 0) && <Divider />}
                <Row style={{ justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingVertical: 12 }}>
                  <Txt variant="body">{d.label.replace(/^NCAA\s*/, '')}</Txt>
                  <Txt variant="label" tone="muted">{formatDayShort(parseDay(d.day))}</Txt>
                </Row>
              </View>
            ))}
          </Card>
        </>
      )}
    </View>
  );
}

function centerOf(index: number, count: number, height: number) {
  return ((index + 0.5) * height) / count;
}

/** Lines joining one round to the next: straight across, or two matches merging into one. */
function Connectors({ from, to, height, color }: { from: number; to: number; height: number; color: string }) {
  const lines: React.ReactNode[] = [];
  const top = 44; // round header height
  const line = (key: string, style: object) => <View key={key} style={[{ position: 'absolute', backgroundColor: color }, style]} />;
  if (from === to) {
    for (let i = 0; i < from; i++) {
      lines.push(line(`h${i}`, { left: 0, width: LINK_WIDTH, height: 2, top: top + centerOf(i, from, height) - 1 }));
    }
  } else {
    for (let k = 0; k < to; k++) {
      const a = top + centerOf(2 * k, from, height);
      const b = top + centerOf(Math.min(2 * k + 1, from - 1), from, height);
      const mid = LINK_WIDTH / 2;
      lines.push(line(`a${k}`, { left: 0, width: mid, height: 2, top: a - 1 }));
      lines.push(line(`b${k}`, { left: 0, width: mid, height: 2, top: b - 1 }));
      lines.push(line(`v${k}`, { left: mid - 1, width: 2, top: a - 1, height: b - a + 2 }));
      lines.push(line(`o${k}`, { left: mid, width: mid, height: 2, top: (a + b) / 2 - 1 }));
    }
  }
  return <View style={{ width: LINK_WIDTH, height: height + top }}>{lines}</View>;
}

function MatchCard({ match }: { match: BracketMatch }) {
  const router = useRouter();
  const { colors } = useTheme();
  const live = match.status === 'live';
  const decided = match.status === 'final';
  const footer = live ? 'LIVE' : decided ? (match.home.pens != null ? 'FT · pens' : 'FT')
    : match.start_utc && !match.time_tba ? formatTime(new Date(match.start_utc)) : 'TBD';

  return (
    <Pressable
      disabled={!match.id}
      onPress={() => match.id && router.push(`/match/${match.id}`)}
      style={({ pressed }) => [styles.card, { backgroundColor: colors.surface, borderColor: live ? colors.live : colors.border },
        pressed && { opacity: 0.85 }]}>
      <SlotRow slot={match.home} won={match.winner === 'home'} lost={decided && match.winner === 'away'} />
      <SlotRow slot={match.away} won={match.winner === 'away'} lost={decided && match.winner === 'home'} />
      <Row style={{ gap: 4, marginTop: 2 }}>
        {live ? <LiveDot /> : null}
        <Txt variant="caption" tone={live ? 'live' : 'faint'}>{footer}</Txt>
      </Row>
    </Pressable>
  );
}

function SlotRow({ slot, won, lost }: { slot: BracketSlot; won: boolean; lost: boolean }) {
  const name = slot.team?.name ?? slot.label ?? 'TBD';
  return (
    <Row style={{ gap: 8, height: 24 }}>
      {slot.team ? <TeamLogo team={slot.team} size={18} /> : <View style={{ width: 18 }} />}
      <Txt variant="label" numberOfLines={1} tone={!slot.team ? 'faint' : lost ? 'muted' : 'default'}
        style={[{ flex: 1 }, won && { fontWeight: '800' }]}>
        {slot.seed ? <Txt variant="caption" tone="faint">{slot.seed} </Txt> : null}{name}
      </Txt>
      {slot.score != null ? (
        <Txt variant="label" tone={lost ? 'muted' : 'default'} style={won && { fontWeight: '800' }}>
          {slot.score}{slot.pens != null ? <Txt variant="caption" tone="faint"> ({slot.pens})</Txt> : null}
        </Txt>
      ) : null}
    </Row>
  );
}

function StatusBanner({ data }: { data: Bracket }) {
  const { colors } = useTheme();
  if (data.status === 'complete' && data.champion) {
    const c = data.champion;
    return (
      <View style={[styles.banner, { backgroundColor: c.color ?? colors.header }]}>
        <Ionicons name="trophy" size={28} color={colors.yellow} />
        <TeamLogo team={c} size={40} />
        <View style={{ flex: 1 }}>
          <Txt variant="caption" style={{ color: c.text_color ?? '#fff', opacity: 0.85 }}>
            {seasonLabel(data.season)} {data.conference.short} Tournament champion
          </Txt>
          <Txt variant="title" style={{ color: c.text_color ?? '#fff' }} numberOfLines={1}>{c.name}</Txt>
        </View>
      </View>
    );
  }
  const text = {
    projected: 'Projected: how the bracket would look if the regular season ended today.',
    upcoming: 'Matchups are set. Tap a match for details.',
    in_progress: 'Tournament in progress. Scores update live.',
    none: '',
    complete: '',
  }[data.status];
  if (!text) return null;
  return (
    <Row style={[styles.note, { backgroundColor: colors.accentSoft }]}>
      <Ionicons name={data.status === 'projected' ? 'information-circle-outline' : 'trophy-outline'} size={18} color={colors.accent} />
      <Txt variant="caption" style={{ flex: 1 }}>{text}</Txt>
    </Row>
  );
}

const styles = StyleSheet.create({
  roundHeader: { height: 44, justifyContent: 'center' },
  card: {
    width: CARD_WIDTH, height: CARD_HEIGHT, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10, paddingVertical: 6, justifyContent: 'center',
  },
  banner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginHorizontal: spacing.lg, marginTop: spacing.sm,
    padding: spacing.lg, borderRadius: radius.lg,
  },
  note: { gap: 8, marginHorizontal: spacing.lg, marginTop: spacing.sm, padding: spacing.md, borderRadius: radius.md },
});
