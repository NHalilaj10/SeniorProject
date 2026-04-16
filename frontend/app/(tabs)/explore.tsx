import { useEffect, useState } from 'react';
import {
  View, Text, FlatList, StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getMatches } from '@/services/api';
import SeasonPicker from '@/components/SeasonPicker';

type Match = {
  match_id: number;
  date: string;
  home_team: string;
  away_team: string;
  home_score: number | null;
  away_score: number | null;
};

export default function MatchesScreen() {
  const [season, setSeason] = useState('2024-25');
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    getMatches(season)
      .then(setMatches)
      .catch(() => setError('Could not load matches.'))
      .finally(() => setLoading(false));
  }, [season]);

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <SeasonPicker selected={season} onChange={setSeason} />

      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color="#1a6b3c" /></View>
      ) : error ? (
        <View style={styles.center}><Text style={styles.error}>{error}</Text></View>
      ) : (
        <FlatList
          data={matches}
          keyExtractor={item => String(item.match_id)}
          renderItem={({ item }) => <MatchCard match={item} />}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
        />
      )}
    </SafeAreaView>
  );
}

function MatchCard({ match }: { match: Match }) {
  const hasScore = match.home_score !== null && match.away_score !== null;
  return (
    <View style={styles.card}>
      <Text style={styles.date}>{match.date}</Text>
      <View style={styles.matchRow}>
        <Text style={styles.team} numberOfLines={1}>{match.home_team}</Text>
        <View style={styles.scoreBox}>
          {hasScore ? (
            <Text style={styles.score}>{match.home_score} – {match.away_score}</Text>
          ) : (
            <Text style={styles.vs}>vs</Text>
          )}
        </View>
        <Text style={[styles.team, styles.awayTeam]} numberOfLines={1}>{match.away_team}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  error: { color: 'red', textAlign: 'center', padding: 20 },
  separator: { height: 1, backgroundColor: '#f0f0f0' },
  card: { paddingHorizontal: 16, paddingVertical: 12 },
  date: { fontSize: 11, color: '#999', marginBottom: 6 },
  matchRow: { flexDirection: 'row', alignItems: 'center' },
  team: { flex: 1, fontSize: 14, fontWeight: '600', color: '#1a1a1a' },
  awayTeam: { textAlign: 'right' },
  scoreBox: {
    width: 70, alignItems: 'center',
    backgroundColor: '#f5f5f5', borderRadius: 6, paddingVertical: 4,
    marginHorizontal: 8,
  },
  score: { fontSize: 15, fontWeight: 'bold', color: '#1a6b3c' },
  vs: { fontSize: 13, color: '#999' },
});
