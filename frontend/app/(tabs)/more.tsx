import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { TeamPicker } from '@/components/pickers';
import { Card, Divider, SectionHeader, TeamLogo, Txt } from '@/components/ui';
import { spacing, useTheme } from '@/constants/theme';
import { api } from '@/lib/api';
import { useAppState } from '@/lib/app-state';
import { AlertPrefs, useFollows } from '@/lib/follows';

type IconName = keyof typeof Ionicons.glyphMap;

function Item({ icon, label, detail, onPress, right }: {
  icon: IconName; label: string; detail?: string; onPress?: () => void; right?: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={!onPress}
      style={({ pressed }) => [styles.item, pressed && { backgroundColor: colors.surfaceAlt }]}>
      <View style={[styles.icon, { backgroundColor: colors.accentSoft }]}>
        <Ionicons name={icon} size={18} color={colors.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Txt variant="body">{label}</Txt>
        {detail ? <Txt variant="caption" tone="muted">{detail}</Txt> : null}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={colors.textFaint} /> : null)}
    </Pressable>
  );
}

function timeAgo(iso: string | null | undefined) {
  if (!iso) return 'unknown';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  return hours < 24 ? `${hours} hr ago` : `${Math.round(hours / 24)} days ago`;
}

export default function MoreScreen() {
  const router = useRouter();
  const { favoriteTeam, setFavoriteTeam, meta, season, sport } = useAppState();
  const [picking, setPicking] = useState(false);
  const teams = useQuery({ queryKey: ['teams', sport, season], queryFn: () => api.teams(sport, season) });
  const fav = teams.data?.find((t) => t.id === favoriteTeam);
  const follows = useFollows();
  const { colors } = useTheme();
  const [pickingFollow, setPickingFollow] = useState(false);
  const teamName = (id: string) => teams.data?.find((t) => t.id === id)?.name ?? id;
  const toggleAlerts = async (on: boolean) => {
    if (!on) return follows.disableAlerts();
    const error = await follows.enableAlerts();
    if (error) Alert.alert('Score alerts', error);
    else if (!follows.teams.length && favoriteTeam) follows.toggleTeam(favoriteTeam);
  };
  const prefRows: { key: keyof AlertPrefs; label: string }[] = [
    { key: 'kickoff', label: 'Kickoff' }, { key: 'goal', label: 'Goals' }, { key: 'final', label: 'Full time' },
  ];

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl }}>
      <SectionHeader title="Your team" />
      <Card padded={false} style={styles.card}>
        <Item
          icon="star-outline"
          label={fav ? fav.name : 'Choose a favorite team'}
          detail={fav ? 'Highlighted across the app, next match on the Matches tab' : 'Get your team front and center'}
          onPress={() => setPicking(true)}
          right={fav ? <TeamLogo team={fav} size={28} /> : undefined}
        />
        {fav ? (
          <>
            <Divider inset={60} />
            <Item icon="close-circle-outline" label="Clear favorite" onPress={() => setFavoriteTeam(null)} />
          </>
        ) : null}
      </Card>

      <SectionHeader title="Score alerts" />
      <Card padded={false} style={styles.card}>
        <Item icon="notifications-outline" label="Score alerts"
          detail={follows.token ? 'On for the teams and players you follow' : 'Kickoffs, goals and final scores'}
          right={<Switch value={!!follows.token} onValueChange={toggleAlerts} trackColor={{ true: colors.accent }} />} />
        {follows.token ? prefRows.map((r) => (
          <View key={r.key}>
            <Divider inset={60} />
            <Item icon="ellipse-outline" label={r.label}
              right={<Switch value={follows.prefs[r.key]} onValueChange={(v) => follows.setPref(r.key, v)}
                trackColor={{ true: colors.accent }} />} />
          </View>
        )) : null}
      </Card>

      <SectionHeader title="Following" action="Add team" onAction={() => setPickingFollow(true)} />
      <Card padded={false} style={styles.card}>
        {follows.teams.length + follows.players.length === 0 ? (
          <Item icon="add-circle-outline" label="Follow teams and players"
            detail="Tap the bell on a team page, or Follow on a player page" />
        ) : null}
        {follows.teams.map((id, i) => (
          <View key={id}>
            {i > 0 && <Divider inset={60} />}
            <Item icon="shield-outline" label={teamName(id)} onPress={() => router.push({ pathname: '/team/[id]', params: { id } })}
              right={<Pressable onPress={() => follows.toggleTeam(id)} hitSlop={10} accessibilityLabel={`Unfollow ${teamName(id)}`}>
                <Ionicons name="close-circle" size={20} color={colors.textFaint} /></Pressable>} />
          </View>
        ))}
        {follows.players.map((p, i) => (
          <View key={p.id}>
            {(i > 0 || follows.teams.length > 0) && <Divider inset={60} />}
            <Item icon="person-outline" label={p.name} onPress={() => router.push(`/player/${p.id}`)}
              right={<Pressable onPress={() => follows.togglePlayer(p)} hitSlop={10} accessibilityLabel={`Unfollow ${p.name}`}>
                <Ionicons name="close-circle" size={20} color={colors.textFaint} /></Pressable>} />
          </View>
        ))}
      </Card>

      <SectionHeader title="Tools" />
      <Card padded={false} style={styles.card}>
        <Item icon="shield-outline" label="Teams" detail="Every team in your conference" onPress={() => router.push('/teams')} />
        <Divider inset={60} />
        <Item icon="search-outline" label="Search players" onPress={() => router.push('/search')} />
        <Divider inset={60} />
        <Item icon="people-outline" label="Compare players" detail="Any two players, any seasons"
          onPress={() => router.push('/compare/players')} />
        <Divider inset={60} />
        <Item icon="git-compare-outline" label="Compare teams" detail="Head to head or across seasons"
          onPress={() => router.push('/compare/teams')} />
      </Card>

      <SectionHeader title="About" />
      <Card padded={false} style={styles.card}>
        <Item icon="time-outline" label="Data last updated" detail={timeAgo(meta?.last_updated)} />
        <Divider inset={60} />
        <Item icon="information-circle-outline" label="Data sources"
          detail="Schedules, results and standings from the OAC, NCAC, HCAC, PAC and UAA websites; rosters and stats from each school's athletics site; live scores from Sidearm live stats." />
        <Divider inset={60} />
        <Item icon="code-slash-outline" label="Version" detail={Constants.expoConfig?.version ?? '1.0.0'} />
      </Card>
      <Txt variant="caption" tone="faint" style={{ padding: spacing.lg }}>
        An independent fan app. Not affiliated with or endorsed by any athletic conference, the NCAA, or their member schools.
      </Txt>

      <TeamPicker
        visible={pickingFollow}
        onClose={() => setPickingFollow(false)}
        onPick={(t) => { if (t.id && !follows.isFollowingTeam(t.id)) follows.toggleTeam(t.id); setPickingFollow(false); }}
      />
      <TeamPicker
        visible={picking}
        onClose={() => setPicking(false)}
        onPick={(t) => { setFavoriteTeam(t.id); setPicking(false); }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: spacing.lg },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: spacing.lg, paddingVertical: 13 },
  icon: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
