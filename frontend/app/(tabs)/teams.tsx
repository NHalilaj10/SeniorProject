import { useEffect, useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity,
  StyleSheet, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { getTeams } from '@/services/api';

type Team = { team_name: string };

export default function TeamsScreen() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const router = useRouter();

  useEffect(() => {
    getTeams()
      .then(setTeams)
      .catch(() => setError('Could not load teams. Is the API running?'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color="#1a6b3c" /></View>;
  if (error)   return <View style={styles.center}><Text style={styles.error}>{error}</Text></View>;

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <TouchableOpacity
        style={styles.compareBtn}
        onPress={() => router.push('/compare/teams' as any)}
      >
        <Text style={styles.compareBtnText}>⚖ Compare Teams</Text>
      </TouchableOpacity>
      <View style={styles.separator} />
      <FlatList
        data={teams}
        keyExtractor={item => item.team_name}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.row}
            onPress={() => router.push(`/team/${encodeURIComponent(item.team_name)}` as any)}
          >
            <View style={styles.badge}>
              <Text style={styles.badgeLetter}>{item.team_name[0]}</Text>
            </View>
            <Text style={styles.teamName}>{item.team_name}</Text>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  error: { color: 'red', textAlign: 'center', padding: 20 },
  separator: { height: 1, backgroundColor: '#f0f0f0' },
  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 14,
  },
  badge: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: '#1a6b3c', justifyContent: 'center', alignItems: 'center',
    marginRight: 14,
  },
  badgeLetter: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  teamName: { flex: 1, fontSize: 16, fontWeight: '500', color: '#1a1a1a' },
  arrow: { fontSize: 22, color: '#ccc' },
  compareBtn: {
    margin: 16, backgroundColor: '#1a6b3c',
    borderRadius: 10, paddingVertical: 12, alignItems: 'center',
  },
  compareBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
});
