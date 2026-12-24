import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { SearchField } from '@/components/pickers';
import { Divider, EmptyState, Loading, PlayerPhoto, Row, SectionHeader, TeamLogo, Txt } from '@/components/ui';
import { spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { SPORT_LABELS, useAppState } from '@/lib/app-state';
import { useDebounced } from '@/lib/hooks';

export default function SearchScreen() {
  const router = useRouter();
  const { season, sport } = useAppState();
  const [q, setQ] = useState('');
  const query = useDebounced(q.trim(), 250);
  const players = useQuery({ queryKey: ['search', query], queryFn: () => api.searchPlayers(query), enabled: query.length >= 2 });
  const teams = useQuery({ queryKey: ['teams', sport, season], queryFn: () => api.teams(sport, season) });
  const matchingTeams = query.length >= 2
    ? (teams.data ?? []).filter((t) => `${t.name} ${t.full_name}`.toLowerCase().includes(query.toLowerCase()))
    : [];

  return (
    <View style={{ flex: 1, paddingTop: spacing.md }}>
      <SearchField value={q} onChangeText={setQ} placeholder="Players and teams" />
      {query.length < 2 ? (
        <EmptyState icon="search" title="Search players and teams" message="Every Ohio-area D3 conference, men's and women's, since 2020." />
      ) : (
        <FlatList
          data={players.data ?? []}
          keyExtractor={(p) => String(p.id)}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <>
              {matchingTeams.length > 0 && (
                <>
                  <SectionHeader title="Teams" />
                  {matchingTeams.map((t) => (
                    <Pressable key={t.id} style={styles.item}
                      onPress={() => router.push({ pathname: '/team/[id]', params: { id: t.id! } })}>
                      <TeamLogo team={t} size={32} />
                      <Txt variant="body">{t.name}</Txt>
                    </Pressable>
                  ))}
                </>
              )}
              {(players.data?.length ?? 0) > 0 && <SectionHeader title="Players" />}
            </>
          }
          ListEmptyComponent={players.isFetching ? <Loading /> : matchingTeams.length ? null : (
            <EmptyState icon="person-outline" title={`No results for “${query}”`} />
          )}
          ItemSeparatorComponent={() => <Divider inset={70} />}
          renderItem={({ item }) => (
            <Pressable style={styles.item} onPress={() => router.push(`/player/${item.id}`)}>
              <PlayerPhoto name={item.name} uri={item.photo_url} size={40} />
              <View style={{ flex: 1 }}>
                <Txt variant="body">{item.name}</Txt>
                <Row style={{ gap: 6 }}>
                  <TeamLogo team={item.team} size={14} />
                  <Txt variant="caption" tone="muted">
                    {item.team.name} · {SPORT_LABELS[item.sport]} · {item.first_season === item.last_season ? item.first_season : `${item.first_season}–${item.last_season}`}
                  </Txt>
                </Row>
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: spacing.lg, paddingVertical: 11 },
});
