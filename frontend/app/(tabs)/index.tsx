import { useEffect, useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity,
  StyleSheet, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { getStandings } from '@/services/api';
import SeasonPicker from '@/components/SeasonPicker';

type Standing = {
  team_name: string;
  conference_record: string;
  points: number;
  overall_record: string;
};

export default function StandingsScreen() {
  const [season, setSeason] = useState('2024-25');
  const [standings, setStandings] = useState<Standing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const router = useRouter();

  useEffect(() => {
    setLoading(true);
    setError('');
    getStandings(season)
      .then(setStandings)
      .catch(() => setError('Could not load standings.'))
      .finally(() => setLoading(false));
  }, [season]);

  return (
    <SafeAreaView style={styles.container}>
      <SeasonPicker selected={season} onChange={setSeason} />

      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color="#1a6b3c" /></View>
      ) : error ? (
        <View style={styles.center}><Text style={styles.error}>{error}</Text></View>
      ) : (
        <>
          <View style={styles.headerRow}>
            <Text style={[styles.headerCell, { flex: 3 }]}>Team</Text>
            <Text style={styles.headerCell}>Conf</Text>
            <Text style={styles.headerCell}>Pts</Text>
            <Text style={styles.headerCell}>Overall</Text>
          </View>
          <FlatList
            data={standings}
            keyExtractor={item => item.team_name}
            renderItem={({ item, index }) => (
              <TouchableOpacity
                style={[styles.row, index % 2 === 0 && styles.rowAlt]}
                onPress={() => router.push(`/team/${encodeURIComponent(item.team_name)}?season=${season}` as any)}
              >
                <View style={[styles.cell, { flex: 3, flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
                  <Text style={styles.rank}>{index + 1}</Text>
                  <Text style={styles.teamName}>{item.team_name}</Text>
                </View>
                <Text style={styles.cell}>{item.conference_record}</Text>
                <Text style={[styles.cell, styles.points]}>{item.points ?? '—'}</Text>
                <Text style={styles.cell}>{item.overall_record}</Text>
              </TouchableOpacity>
            )}
          />
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  error: { color: 'red', textAlign: 'center', padding: 20 },
  headerRow: {
    flexDirection: 'row', backgroundColor: '#1a6b3c',
    paddingVertical: 10, paddingHorizontal: 12,
  },
  headerCell: { flex: 1.5, color: '#fff', fontWeight: 'bold', fontSize: 13, textAlign: 'center' },
  row: {
    flexDirection: 'row', paddingVertical: 14, paddingHorizontal: 12,
    alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#f0f0f0',
  },
  rowAlt: { backgroundColor: '#f9f9f9' },
  cell: { flex: 1.5, fontSize: 13, textAlign: 'center', color: '#333' },
  rank: { fontSize: 13, color: '#999', width: 20 },
  teamName: { fontSize: 14, fontWeight: '600', color: '#1a1a1a', flexShrink: 1 },
  points: { fontWeight: 'bold', color: '#1a6b3c' },
});
