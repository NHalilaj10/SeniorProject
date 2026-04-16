import { getPlayerStats } from '@/services/api';
import { useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useLayoutEffect, useState } from 'react';
import {
  ActivityIndicator, ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function PlayerDetailScreen() {
  const { name, team, season: seasonParam } = useLocalSearchParams<{ name: string; team: string; season: string }>();
  const playerName = decodeURIComponent(name);
  const teamName = decodeURIComponent(team ?? '');
  const season = seasonParam ?? '2024-25';
  const navigation = useNavigation();

  useLayoutEffect(() => {
    navigation.setOptions({ title: playerName });
  }, [playerName]);

  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getPlayerStats(playerName, teamName, season)
      .then(setStats)
      .catch(() => setError('No stats found for this player.'))
      .finally(() => setLoading(false));
  }, [playerName, teamName]);

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color="#1a6b3c" /></View>;

  const isGK = stats?.type === 'goalkeeper';

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <ScrollView>
        <View style={styles.hero}>
          <Text style={styles.heroName}>{playerName}</Text>
          <Text style={styles.heroTeam}>{teamName}</Text>
          {isGK && <Text style={styles.heroPos}>Goalkeeper</Text>}
        </View>

        {error ? (
          <Text style={styles.noStats}>{error}</Text>
        ) : stats && (
          <>
            <Text style={styles.sectionTitle}>2024-25 Season Stats</Text>
            <View style={styles.grid}>
              {isGK ? (
                <>
                  <StatBox label="GP"      value={stats.games_played} />
                  <StatBox label="GS"      value={stats.games_started} />
                  <StatBox label="GA"      value={stats.goals_against} />
                  <StatBox label="GAA"     value={stats.goals_against_avg?.toFixed(2)} />
                  <StatBox label="Saves"   value={stats.saves} />
                  <StatBox label="Save%"   value={stats.save_percentage != null ? `${(stats.save_percentage * 100).toFixed(1)}%` : '—'} />
                  <StatBox label="Shutouts" value={stats.shutouts} />
                  <StatBox label="W/L/T"   value={stats.wins != null ? `${stats.wins}/${stats.losses}/${stats.ties}` : '—'} />
                </>
              ) : (
                <>
                  <StatBox label="GP"      value={stats.games_played} />
                  <StatBox label="GS"      value={stats.games_started} />
                  <StatBox label="Goals"   value={stats.goals} />
                  <StatBox label="Assists" value={stats.assists} />
                  <StatBox label="Points"  value={stats.points} />
                  <StatBox label="Shots"   value={stats.shots} />
                  <StatBox label="Sh%"     value={stats.shot_percentage != null ? `${(stats.shot_percentage * 100).toFixed(1)}%` : '—'} />
                  <StatBox label="SOG"     value={stats.shots_on_goal} />
                </>
              )}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function StatBox({ label, value }: { label: string; value: any }) {
  return (
    <View style={styles.statBox}>
      <Text style={styles.statValue}>{value ?? '—'}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  hero: {
    backgroundColor: '#1a6b3c', padding: 24, alignItems: 'center',
  },
  heroName: { fontSize: 22, fontWeight: 'bold', color: '#fff' },
  heroTeam: { fontSize: 14, color: 'rgba(255,255,255,0.8)', marginTop: 4 },
  heroPos: {
    marginTop: 6, backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10,
    color: '#fff', fontSize: 12,
  },
  sectionTitle: {
    fontSize: 15, fontWeight: 'bold', color: '#1a6b3c',
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: '#e5e5e5',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', padding: 12, gap: 10 },
  statBox: {
    width: '22%', backgroundColor: '#f5f9f6',
    borderRadius: 8, padding: 10, alignItems: 'center',
  },
  statValue: { fontSize: 20, fontWeight: 'bold', color: '#1a6b3c' },
  statLabel: { fontSize: 11, color: '#666', marginTop: 2 },
  noStats: { textAlign: 'center', color: '#999', marginTop: 40, fontSize: 15 },
});
