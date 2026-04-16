import { useEffect, useState } from 'react';
import {
  View, Text, FlatList, StyleSheet, TouchableOpacity,
  TextInput, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getTeams, searchPlayers } from '@/services/api';

type Team = { team_name: string };
type Player = {
  player_name: string;
  team_name: string;
  position: string;
  year: string;
  jersey_number: string;
};

export default function BrowsePlayersScreen() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [selectedTeam, setSelectedTeam] = useState('');
  const [query, setQuery] = useState('');
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const router = useRouter();

  useEffect(() => { getTeams().then(setTeams); }, []);

  const search = async () => {
    setLoading(true);
    setSearched(true);
    try {
      const results = await searchPlayers(query, selectedTeam);
      setPlayers(results);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      {/* Search bar */}
      <View style={styles.searchRow}>
        <View style={styles.inputWrapper}>
          <Ionicons name="search-outline" size={16} color="#999" style={{ marginRight: 6 }} />
          <TextInput
            style={styles.input}
            placeholder="Search by name…"
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={search}
            returnKeyType="search"
            autoCorrect={false}
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => { setQuery(''); setPlayers([]); setSearched(false); }}>
              <Ionicons name="close-circle" size={16} color="#ccc" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Team filter */}
      <View style={styles.teamsRow}>
        <TouchableOpacity
          style={[styles.teamChip, selectedTeam === '' && styles.teamChipActive]}
          onPress={() => setSelectedTeam('')}
        >
          <Text style={[styles.teamChipText, selectedTeam === '' && styles.teamChipTextActive]}>All</Text>
        </TouchableOpacity>
        {teams.map(t => (
          <TouchableOpacity
            key={t.team_name}
            style={[styles.teamChip, selectedTeam === t.team_name && styles.teamChipActive]}
            onPress={() => setSelectedTeam(t.team_name)}
          >
            <Text style={[styles.teamChipText, selectedTeam === t.team_name && styles.teamChipTextActive]}>
              {t.team_name.split(' ')[0]}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <TouchableOpacity style={styles.searchBtn} onPress={search}>
        <Text style={styles.searchBtnText}>Search</Text>
      </TouchableOpacity>

      {loading && <ActivityIndicator style={{ marginTop: 30 }} color="#1a6b3c" />}

      {!loading && searched && players.length === 0 && (
        <Text style={styles.empty}>No players found.</Text>
      )}

      {!loading && !searched && (
        <Text style={styles.hint}>Select a team or search by name to find players.</Text>
      )}

      <FlatList
        data={players}
        keyExtractor={p => p.player_name + p.team_name}
        ItemSeparatorComponent={() => <View style={styles.sep} />}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.row}
            onPress={() => router.push(`/player/${encodeURIComponent(item.player_name)}?team=${encodeURIComponent(item.team_name)}` as any)}
          >
            <View style={styles.numBox}>
              <Text style={styles.num}>{item.jersey_number || '—'}</Text>
            </View>
            <View style={styles.info}>
              <Text style={styles.name}>{item.player_name}</Text>
              <Text style={styles.sub}>{item.team_name} · {item.position || '—'} · {item.year || '—'}</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  searchRow: { padding: 12 },
  inputWrapper: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#f5f5f5', borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 9,
  },
  input: { flex: 1, fontSize: 15, color: '#1a1a1a' },
  teamsRow: {
    flexDirection: 'row', flexWrap: 'wrap',
    paddingHorizontal: 12, gap: 8, marginBottom: 10,
  },
  teamChip: {
    paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: 20, borderWidth: 1, borderColor: '#ddd',
  },
  teamChipActive: { backgroundColor: '#1a6b3c', borderColor: '#1a6b3c' },
  teamChipText: { fontSize: 12, color: '#555' },
  teamChipTextActive: { color: '#fff', fontWeight: '600' },
  searchBtn: {
    marginHorizontal: 12, marginBottom: 12,
    backgroundColor: '#1a6b3c', borderRadius: 10,
    paddingVertical: 11, alignItems: 'center',
  },
  searchBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  hint: { textAlign: 'center', color: '#aaa', marginTop: 40, fontSize: 14 },
  empty: { textAlign: 'center', color: '#aaa', marginTop: 40, fontSize: 14 },
  sep: { height: 1, backgroundColor: '#f0f0f0' },
  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 12,
  },
  numBox: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: '#f0f7f3', justifyContent: 'center', alignItems: 'center',
    marginRight: 12,
  },
  num: { fontSize: 13, fontWeight: 'bold', color: '#1a6b3c' },
  info: { flex: 1 },
  name: { fontSize: 15, fontWeight: '600', color: '#1a1a1a' },
  sub: { fontSize: 12, color: '#888', marginTop: 2 },
  arrow: { fontSize: 22, color: '#ccc' },
});
