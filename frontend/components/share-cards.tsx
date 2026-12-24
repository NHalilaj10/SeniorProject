import { Ionicons } from '@expo/vector-icons';
import * as Sharing from 'expo-sharing';
import { ReactNode, useRef, useState } from 'react';
import { Alert, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

import { radius, spacing, useTheme } from '@/constants/theme';
import type { FieldStats, GameDetail, KeeperStats, Player, TeamRef } from '@/lib/api';
import { SPORT_LABELS } from '@/lib/app-state';
import { competitionLabel, formatDayLong, kickoff, pct, seasonLabel } from '@/lib/format';
import { Button, PlayerPhoto, Row, TeamLogo, Txt } from './ui';

// Cards are laid out at 360x450 and exported at 3x: 1080x1350, Instagram's 4:5 portrait.
const W = 360;
const H = 450;
const INK = '#FFFFFF';

/** A share button that opens a preview of `card` and hands the image to the system share sheet. */
export function ShareButton({ card, label = 'Share' }: { card: ReactNode; label?: string }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<View>(null);
  const [busy, setBusy] = useState(false);

  const share = async () => {
    if (Platform.OS === 'web') {
      Alert.alert('Share', 'Sharing images works in the iOS and Android apps.');
      return;
    }
    setBusy(true);
    try {
      const uri = await captureRef(ref, { format: 'png', quality: 1, width: W * 3, height: H * 3 });
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share' });
    } catch {
      Alert.alert('Share', 'Could not create the image.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Pressable onPress={() => setOpen(true)} hitSlop={10} style={{ paddingHorizontal: 8 }} accessibilityLabel={label}>
        <Ionicons name="share-outline" size={22} color={colors.text} />
      </Pressable>
      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
          <Row style={{ padding: spacing.lg }}>
            <Txt variant="title" style={{ flex: 1 }}>Share</Txt>
            <Pressable onPress={() => setOpen(false)} hitSlop={12} accessibilityLabel="Close">
              <Ionicons name="close" size={24} color={colors.text} />
            </Pressable>
          </Row>
          <View style={{ alignItems: 'center', paddingTop: spacing.md }}>
            {/* collapsable={false} keeps Android from flattening the view before capture */}
            <View ref={ref} collapsable={false} style={styles.capture}>{card}</View>
          </View>
          <View style={{ padding: spacing.lg }}>
            <Button label={busy ? 'Preparing…' : 'Share image'} icon="share-social-outline" onPress={share} />
          </View>
        </SafeAreaView>
      </Modal>
    </>
  );
}

function Frame({ color, children }: { color: string | null | undefined; children: ReactNode }) {
  return (
    <View style={[styles.frame, { backgroundColor: color ?? '#0B3B26' }]}>
      <View style={styles.shade} />
      {children}
      <View style={styles.footer}>
        <Ionicons name="football" size={14} color={INK} />
        <Text style={styles.brand}>Ohio D3 Soccer</Text>
      </View>
    </View>
  );
}

function T({ size, weight = '700', opacity = 1, children, center, lines }: {
  size: number; weight?: '500' | '700' | '800' | '900'; opacity?: number; children: ReactNode; center?: boolean; lines?: number;
}) {
  return (
    <Text numberOfLines={lines} style={{ color: INK, fontSize: size, fontWeight: weight, opacity,
      textAlign: center ? 'center' : 'left', fontVariant: ['tabular-nums'] }}>{children}</Text>
  );
}

function Crest({ team, size }: { team: TeamRef; size: number }) {
  return (
    <View style={[styles.crest, { width: size + 20, height: size + 20, borderRadius: (size + 20) / 2 }]}>
      <TeamLogo team={team} size={size} />
    </View>
  );
}

export function MatchCard({ game }: { game: GameDetail }) {
  const winner = game.winner === 'home' ? game.home : game.winner === 'away' ? game.away : null;
  const goals = game.details?.goals ?? [];
  const scorers = (side: 'home' | 'away') => goals.filter((g) => g.side === side)
    .map((g) => `${g.scorer ?? 'Goal'}${g.minute ? ` ${g.minute}'` : ''}`).slice(0, 4);
  const done = game.status === 'final';
  return (
    <Frame color={(winner ?? game.home).color}>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <T size={13} weight="800" opacity={0.85}>{competitionLabel(game).toUpperCase()} · {SPORT_LABELS[game.sport].toUpperCase()}</T>
        <T size={12} weight="500" opacity={0.75}>{formatDayLong(kickoff(game))}</T>
      </View>
      <Row style={{ marginTop: 28, alignItems: 'flex-start' }}>
        {(['home', 'away'] as const).map((side) => (
          <View key={side} style={{ flex: 1, alignItems: 'center', gap: 8 }}>
            <Crest team={game[side]} size={56} />
            <T size={15} weight="800" center lines={2}>{game[side].name}</T>
          </View>
        ))}
      </Row>
      <View style={{ alignItems: 'center', marginTop: 18 }}>
        <T size={64} weight="900">{done || game.status === 'live' ? `${game.home_score}–${game.away_score}` : 'vs'}</T>
        <T size={13} weight="800" opacity={0.85}>{done ? (game.result_note ?? 'FULL TIME') : game.status === 'live' ? 'LIVE' : 'UPCOMING'}</T>
      </View>
      <Row style={{ marginTop: 18, alignItems: 'flex-start', gap: 16 }}>
        {(['home', 'away'] as const).map((side) => (
          <View key={side} style={{ flex: 1, alignItems: side === 'home' ? 'flex-end' : 'flex-start', gap: 2 }}>
            {scorers(side).map((s, i) => <T key={i} size={12} weight="500" opacity={0.9} lines={1}>{s}</T>)}
          </View>
        ))}
      </Row>
    </Frame>
  );
}

export function PlayerCard({ player, season }: { player: Player; season: number | 'career' }) {
  const row = season === 'career' ? null : player.seasons.find((s) => s.season === season);
  const team = row?.team ?? player.team;
  const field: FieldStats | null = season === 'career' ? player.career.stats : row?.stats ?? null;
  const keeper: KeeperStats | null = season === 'career' ? player.career.keeper : row?.keeper ?? null;
  const tiles: [string, string][] = player.is_keeper && keeper
    ? [['Save %', pct(keeper.save_pct)], ['GAA', keeper.gaa?.toFixed(2) ?? '–'], ['Saves', `${keeper.saves ?? 0}`],
       ['Clean sheets', `${keeper.shutouts ?? 0}`]]
    : [['Goals', `${field?.goals ?? 0}`], ['Assists', `${field?.assists ?? 0}`], ['Points', `${field?.points ?? 0}`],
       ['Apps', `${field?.games_played ?? 0}`]];
  return (
    <Frame color={team.color}>
      <Row style={{ gap: 16 }}>
        <View style={styles.photoRing}><PlayerPhoto name={player.name} uri={player.photo_url} size={96} /></View>
        <View style={{ flex: 1, gap: 4 }}>
          <T size={24} weight="900" lines={2}>{player.name}</T>
          <Row style={{ gap: 6 }}>
            <TeamLogo team={team} size={18} />
            <T size={14} weight="700" opacity={0.9}>{team.name}</T>
          </Row>
          <T size={12} weight="700" opacity={0.75}>
            {season === 'career' ? 'CAREER' : `${seasonLabel(season)} SEASON`} · {SPORT_LABELS[player.sport].toUpperCase()}
          </T>
        </View>
      </Row>
      <View style={styles.tileGrid}>
        {tiles.map(([label, value]) => (
          <View key={label} style={styles.tile}>
            <T size={40} weight="900">{value}</T>
            <T size={12} weight="700" opacity={0.85}>{label.toUpperCase()}</T>
          </View>
        ))}
      </View>
    </Frame>
  );
}

const styles = StyleSheet.create({
  capture: { width: W, height: H, borderRadius: radius.lg, overflow: 'hidden' },
  frame: { width: W, height: H, padding: 24, paddingBottom: 48 },
  shade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.28)' },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 16, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  brand: { color: INK, fontSize: 13, fontWeight: '800', letterSpacing: 0.4 },
  crest: { backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  photoRing: { padding: 3, borderRadius: 60, backgroundColor: 'rgba(255,255,255,0.9)' },
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 28 },
  tile: { flexBasis: '46%', flexGrow: 1, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: radius.md, padding: 14, gap: 2 },
});
