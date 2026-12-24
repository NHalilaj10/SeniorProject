import { useQuery } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import {
  Button, Card, Chip, ChipRow, Divider, ErrorState, Loading, PlayerPhoto, Row, SectionHeader, StatTile, TeamLogo, Txt,
} from '@/components/ui';
import { spacing, useTheme } from '@/constants/theme';
import { api, FieldStats, KeeperStats, Player } from '@/lib/api';
import { num, pct, seasonLabel } from '@/lib/format';
import { PlayerCard, ShareButton } from '@/components/share-cards';
import { useFollows } from '@/lib/follows';
import { usePullToRefresh } from '@/lib/hooks';

export default function PlayerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const query = useQuery({ queryKey: ['player', id], queryFn: () => api.player(Number(id)) });
  const { refreshing, onRefresh } = usePullToRefresh(query.refetch);
  const [selected, setSelected] = useState<number | 'career' | null>(null);
  const follows = useFollows();

  if (query.isLoading) return <Loading />;
  if (query.isError || !query.data) return <ErrorState onRetry={() => query.refetch()} />;
  const p = query.data;
  const withStats = p.seasons.filter((s) => s.stats || s.keeper);
  const choice = selected ?? (withStats[0]?.season ?? 'career');
  const current = choice === 'career' ? null : p.seasons.find((s) => s.season === choice);
  const field = choice === 'career' ? p.career.stats : current?.stats ?? null;
  const keeper = choice === 'career' ? p.career.keeper : current?.keeper ?? null;
  const team = current?.team ?? p.team;
  const bio = p.bio;

  return (
    <>
      <Stack.Screen options={{
        title: p.name,
        headerRight: () => <ShareButton card={<PlayerCard player={p} season={choice} />} label="Share this player's stats" />,
      }} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: spacing.xl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}>
        <View style={[styles.hero, { backgroundColor: team.color ?? colors.header }]}>
          <View style={styles.photoRing}><PlayerPhoto name={p.name} uri={p.photo_url} size={88} /></View>
          <View style={{ flex: 1 }}>
            <Txt variant="title" style={{ color: team.text_color ?? '#fff' }} numberOfLines={2}>{p.name}</Txt>
            <Pressable onPress={() => team.id && router.push({ pathname: '/team/[id]', params: { id: team.id, sport: p.sport } })}>
              <Row style={{ gap: 6, marginTop: 4 }}>
                <TeamLogo team={team} size={18} />
                <Txt variant="label" style={{ color: team.text_color ?? '#fff' }}>{team.name}</Txt>
              </Row>
            </Pressable>
            <Txt variant="caption" style={{ color: team.text_color ?? '#fff', opacity: 0.85, marginTop: 4 }}>
              {[bio?.jersey ? `#${bio.jersey}` : null, positionName(bio?.position, p.is_keeper), bio?.class_year]
                .filter(Boolean).join(' · ')}
            </Txt>
          </View>
        </View>

        {bio && (bio.height || bio.hometown || bio.high_school) ? (
          <Card style={styles.card}>
            <Row style={{ justifyContent: 'space-around' }}>
              {bio.height ? <BioItem label="Height" value={bio.height} /> : null}
              {bio.weight ? <BioItem label="Weight" value={bio.weight.replace(/\s*lbs?/i, '') + ' lb'} /> : null}
              {bio.hometown ? <BioItem label="Hometown" value={bio.hometown} /> : null}
            </Row>
            {bio.high_school ? (
              <Txt variant="caption" tone="muted" style={{ textAlign: 'center', marginTop: spacing.md }}>
                Previous school: {bio.high_school}
              </Txt>
            ) : null}
          </Card>
        ) : null}

        <ChipRow>
          {withStats.length > 1 && <Chip label="Career" active={choice === 'career'} onPress={() => setSelected('career')} />}
          {withStats.map((s) => (
            <Chip key={s.season} label={seasonLabel(s.season)} active={choice === s.season} onPress={() => setSelected(s.season)} />
          ))}
        </ChipRow>

        {!field && !keeper ? (
          <Txt tone="muted" style={{ paddingHorizontal: spacing.lg }}>No appearances recorded.</Txt>
        ) : (
          <>
            {keeper && (keeper.minutes ?? 0) > 0 && <KeeperGrid k={keeper} />}
            {field && (field.games_played ?? 0) > 0 && <FieldGrid s={field} keeper={p.is_keeper} />}
          </>
        )}

        {p.seasons.length > 1 && <CareerTable player={p} onSelect={setSelected} />}

        <View style={{ paddingHorizontal: spacing.lg, marginTop: spacing.xl }}>
          <Button
            label={follows.isFollowingPlayer(p.id) ? 'Following' : 'Follow: alert me when they score'}
            icon={follows.isFollowingPlayer(p.id) ? 'notifications' : 'notifications-outline'}
            variant={follows.isFollowingPlayer(p.id) ? 'secondary' : 'primary'}
            onPress={() => follows.togglePlayer({ id: p.id, name: p.name })}
          />
        </View>
        <Row style={{ gap: spacing.sm, paddingHorizontal: spacing.lg, marginTop: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Button label="Compare" variant="secondary" icon="git-compare-outline"
              onPress={() => router.push({ pathname: '/compare/players', params: { a: p.id } })} />
          </View>
          {bio?.bio_url ? (
            <View style={{ flex: 1 }}>
              <Button label="Official bio" icon="open-outline" variant="secondary"
                onPress={() => WebBrowser.openBrowserAsync(bio.bio_url!)} />
            </View>
          ) : null}
        </Row>
      </ScrollView>
    </>
  );
}

function positionName(pos: string | null | undefined, keeper: boolean) {
  if (keeper) return 'Goalkeeper';
  const p = (pos ?? '').toUpperCase();
  if (/^(D|DF|DEF|B)/.test(p)) return 'Defender';
  if (/^(M|MF|MID)/.test(p)) return 'Midfielder';
  if (/^(F|FW|FWD|ST|A)/.test(p)) return 'Forward';
  return pos ?? null;
}

function BioItem({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <Txt variant="heading" numberOfLines={1}>{value}</Txt>
      <Txt variant="caption" tone="muted">{label}</Txt>
    </View>
  );
}

function FieldGrid({ s, keeper }: { s: FieldStats; keeper: boolean }) {
  const perGame = (v: number | null) => (v != null && s.games_played ? (v / s.games_played).toFixed(2) : undefined);
  return (
    <>
      <SectionHeader title={keeper ? 'Outfield stats' : 'Stats'} />
      <Card style={styles.card}>
        <View style={styles.tiles}>
          <StatTile label="Goals" value={num(s.goals)} sub={perGame(s.goals) && `${perGame(s.goals)} / game`} />
          <StatTile label="Assists" value={num(s.assists)} />
          <StatTile label="Points" value={num(s.points)} />
          <StatTile label="Apps" value={num(s.games_played)} sub={s.games_started != null ? `${s.games_started} starts` : undefined} />
          <StatTile label="Minutes" value={num(s.minutes)} />
          <StatTile label="Shots" value={num(s.shots)} sub={s.shots_on_goal != null ? `${s.shots_on_goal} on target` : undefined} />
          <StatTile label="Shot accuracy" value={s.shots ? pct((s.shots_on_goal ?? 0) / s.shots, 0) : '–'} />
          <StatTile label="Conversion" value={s.shots ? pct((s.goals ?? 0) / s.shots, 0) : '–'} />
          <StatTile label="Game-winners" value={num(s.game_winners)} />
          <StatTile label="Penalties" value={s.pk_attempts ? `${s.pk_goals}/${s.pk_attempts}` : '–'} />
          <StatTile label="Yellow cards" value={num(s.yellow_cards)} />
          <StatTile label="Red cards" value={num(s.red_cards)} />
        </View>
      </Card>
    </>
  );
}

function KeeperGrid({ k }: { k: KeeperStats }) {
  return (
    <>
      <SectionHeader title="Goalkeeping" />
      <Card style={styles.card}>
        <View style={styles.tiles}>
          <StatTile label="Save %" value={pct(k.save_pct)} />
          <StatTile label="GAA" value={num(k.gaa, 2)} />
          <StatTile label="Saves" value={num(k.saves)} />
          <StatTile label="Clean sheets" value={num(k.shutouts)} />
          <StatTile label="Goals against" value={num(k.goals_against)} />
          <StatTile label="Record" value={k.wins != null ? `${k.wins}-${k.losses}-${k.ties}` : '–'} />
          <StatTile label="Apps" value={num(k.games_played)} sub={k.games_started != null ? `${k.games_started} starts` : undefined} />
          <StatTile label="Minutes" value={num(k.minutes)} />
          <StatTile label="Shots faced" value={num(k.shots_faced)} />
        </View>
      </Card>
    </>
  );
}

function CareerTable({ player, onSelect }: { player: Player; onSelect: (s: number) => void }) {
  const { colors } = useTheme();
  const keeper = player.is_keeper;
  const cols = keeper
    ? [{ l: 'GP', v: (s: Player['seasons'][number]) => s.keeper?.games_played ?? s.stats?.games_played },
       { l: 'SV', v: (s: Player['seasons'][number]) => s.keeper?.saves },
       { l: 'SV%', v: (s: Player['seasons'][number]) => (s.keeper?.save_pct != null ? pct(s.keeper.save_pct, 0) : null) },
       { l: 'CS', v: (s: Player['seasons'][number]) => s.keeper?.shutouts }]
    : [{ l: 'GP', v: (s: Player['seasons'][number]) => s.stats?.games_played },
       { l: 'G', v: (s: Player['seasons'][number]) => s.stats?.goals },
       { l: 'A', v: (s: Player['seasons'][number]) => s.stats?.assists },
       { l: 'PTS', v: (s: Player['seasons'][number]) => s.stats?.points }];
  return (
    <>
      <SectionHeader title="Career" />
      <Card padded={false} style={styles.card}>
        <Row style={styles.tableRow}>
          <Txt variant="caption" tone="faint" style={{ flex: 1 }}>Season</Txt>
          {cols.map((c) => <Txt key={c.l} variant="caption" tone="faint" style={styles.cell}>{c.l}</Txt>)}
        </Row>
        <Divider />
        {player.seasons.map((s, i) => (
          <View key={s.season}>
            {i > 0 && <Divider inset={spacing.lg} />}
            <Pressable onPress={() => onSelect(s.season)}
              style={({ pressed }) => [styles.tableRow, pressed && { backgroundColor: colors.surfaceAlt }]}>
              <Row style={{ flex: 1, gap: 8 }}>
                <TeamLogo team={s.team} size={18} />
                <Txt variant="label">{seasonLabel(s.season)}</Txt>
                <Txt variant="caption" tone="faint">{s.class_year ?? ''}</Txt>
              </Row>
              {cols.map((c) => <Txt key={c.l} variant="label" style={styles.cell}>{c.v(s) ?? '–'}</Txt>)}
            </Pressable>
          </View>
        ))}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, padding: spacing.lg, paddingVertical: spacing.xl },
  photoRing: { padding: 3, borderRadius: 50, backgroundColor: 'rgba(255,255,255,0.9)' },
  card: { marginHorizontal: spacing.lg, marginTop: spacing.sm },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tableRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: 11 },
  cell: { width: 44, textAlign: 'center' },
});
