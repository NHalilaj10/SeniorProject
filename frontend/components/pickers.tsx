import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { radius, spacing, useTheme } from '@/constants/theme';
import { api, TeamRef } from '@/lib/api';
import { useAppState } from '@/lib/app-state';
import { useDebounced } from '@/lib/hooks';
import { Divider, EmptyState, Loading, PlayerPhoto, Row, TeamLogo, Txt } from './ui';

function Sheet({ visible, title, onClose, children }: {
  visible: boolean; title: string; onClose: () => void; children: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
        <Row style={styles.sheetHeader}>
          <Txt variant="heading" style={{ flex: 1 }}>{title}</Txt>
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={colors.text} />
          </Pressable>
        </Row>
        {children}
      </SafeAreaView>
    </Modal>
  );
}

export function SearchField({ value, onChangeText, placeholder }: {
  value: string; onChangeText: (v: string) => void; placeholder: string;
}) {
  const { colors } = useTheme();
  return (
    <Row style={[styles.search, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Ionicons name="search" size={18} color={colors.textFaint} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textFaint}
        autoFocus
        autoCorrect={false}
        clearButtonMode="while-editing"
        style={{ flex: 1, color: colors.text, fontSize: 16, paddingVertical: 10 }}
      />
    </Row>
  );
}

export function PlayerPicker({ visible, onClose, onPick }: {
  visible: boolean; onClose: () => void; onPick: (player: { id: number; name: string }) => void;
}) {
  const [q, setQ] = useState('');
  const query = useDebounced(q.trim(), 250);
  const { sport } = useAppState();
  const { data, isFetching } = useQuery({
    queryKey: ['search', query, sport],
    queryFn: () => api.searchPlayers(query, sport),
    enabled: query.length >= 2,
  });
  return (
    <Sheet visible={visible} title="Choose a player" onClose={onClose}>
      <SearchField value={q} onChangeText={setQ} placeholder="Search any player since 2020" />
      {query.length < 2 ? (
        <EmptyState icon="search" title="Search by name" message="Type at least two letters." />
      ) : isFetching && !data ? <Loading /> : (
        <FlatList
          data={data ?? []}
          keyExtractor={(p) => String(p.id)}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={() => <Divider inset={68} />}
          ListEmptyComponent={<EmptyState icon="person-outline" title="No players found" />}
          renderItem={({ item }) => (
            <Pressable onPress={() => { onPick(item); setQ(''); }} style={styles.item}>
              <PlayerPhoto name={item.name} uri={item.photo_url} size={40} />
              <View style={{ flex: 1 }}>
                <Txt variant="body">{item.name}</Txt>
                <Txt variant="caption" tone="muted">
                  {item.team?.name} · {item.position ?? '—'} · {item.first_season === item.last_season
                    ? item.first_season : `${item.first_season}–${item.last_season}`}
                </Txt>
              </View>
              {item.team ? <TeamLogo team={item.team} size={22} /> : null}
            </Pressable>
          )}
        />
      )}
    </Sheet>
  );
}

export function TeamPicker({ visible, onClose, onPick }: {
  visible: boolean; onClose: () => void; onPick: (team: TeamRef) => void;
}) {
  const app = useAppState();
  const { colors } = useTheme();
  const { data, isLoading } = useQuery({
    queryKey: ['teams', 'all', app.sport],
    queryFn: async () => {
      // Every school in a covered conference in the newest or oldest season (catches schools that switched).
      const lists = await Promise.all([api.teams(app.sport, app.seasons[0]),
        api.teams(app.sport, app.seasons[app.seasons.length - 1])]);
      const byId = new Map(lists.flat().map((t) => [t.id, t]));
      return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
    },
    enabled: visible,
  });
  return (
    <Sheet visible={visible} title="Choose a team" onClose={onClose}>
      {isLoading ? <Loading /> : (
        <FlatList
          data={data ?? []}
          keyExtractor={(t) => t.id!}
          ItemSeparatorComponent={() => <Divider inset={60} />}
          renderItem={({ item }) => (
            <Pressable onPress={() => onPick(item)} style={styles.item}>
              <TeamLogo team={item} size={32} />
              <Txt variant="body" style={{ flex: 1 }}>{item.name}</Txt>
              <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
            </Pressable>
          )}
        />
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheetHeader: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  search: {
    marginHorizontal: spacing.lg, marginBottom: spacing.sm, paddingHorizontal: spacing.md, gap: 8,
    borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth,
  },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: spacing.lg, paddingVertical: 12 },
});
