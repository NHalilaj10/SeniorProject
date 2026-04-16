import { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet,
  ActivityIndicator, ScrollView, TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter, useNavigation } from 'expo-router';
import { useLayoutEffect } from 'react';
import { getTeamStats, getTeamRoster } from '@/services/api';

type Player = {
  player_name: string;
  jersey_number: string;
  position: string;
  year: string;
  hometown: string;
};

type TeamStats = {
  goals: number;
  assists: number;
  shots: number;
  shots_per_game: number;
  shots_percentage: number;
  saves: number;
  corner_kicks: number;
  yellow_cards: number;
  red_cards: number;
};

export default function TeamDetailScreen() {
  const { name, season: seasonParam } = useLocalSearchParams<{ name: string; season: string }>();
  const teamName = decodeURIComponent(name);
  const season = seasonParam ?? '2024-25';
  const router = useRouter();
  const navigation = useNavigation();

  useLayoutEffect(() => {
    navigation.setOptions({ title: teamName });
  }, [teamName]);

  const [stats, setStats] = useState<TeamStats | null>(null);
  const [roster, setRoster] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      getTeamStats(teamName, season),
      getTeamRoster(teamName, season),
    ])
      .then(([s, r]) => { setStats(s); setRoster(r); })
      .finally(() => setLoading(false));
  }, [teamName]);

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color="#1a6b3c" /></View>;

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <ScrollView>
        {/* Team Stats */}
        <Text style={styles.sectionTitle}>Team Statistics — 2024-25</Text>
        {stats && (
          <View style={styles.statsGrid}>
            <StatBox label="Goals" value={stats.goals} />
            <StatBox label="Assists" value={stats.assists} />
            <StatBox label="Shots" value={stats.shots} />
            <StatBox label="Sh/Game" value={stats.shots_per_game} />
            <StatBox label="Sh%" value={stats.shots_percentage ? `${(stats.shots_percentage * 100).toFixed(1)}%` : '—'} />
            <StatBox label="Saves" value={stats.saves} />
            <StatBox label="Corners" value={stats.corner_kicks} />
            <StatBox label="Yellow" value={stats.yellow_cards} />
          </View>
        )}

        {/* Roster */}
        <Text style={styles.sectionTitle}>Roster</Text>
        <View style={styles.rosterHeader}>
          <Text style={[styles.rosterCell, { width: 36 }]}>#</Text>
          <Text style={[styles.rosterCell, { flex: 2 }]}>Name</Text>
          <Text style={styles.rosterCell}>Pos</Text>
          <Text style={styles.rosterCell}>Yr</Text>
          <Text style={[styles.rosterCell, { flex: 2 }]}>Hometown</Text>
        </View>
        {roster.map((p, i) => (
          <TouchableOpacity
            key={p.player_name}
            style={[styles.rosterRow, i % 2 === 0 && styles.rosterRowAlt]}
            onPress={() => router.push(`/player/${encodeURIComponent(p.player_name)}?team=${encodeURIComponent(teamName)}&season=${season}` as any)}
          >
            <Text style={[styles.rosterCell, { width: 36 }]}>{p.jersey_number}</Text>
            <Text style={[styles.rosterCell, { flex: 2, fontWeight: '600' }]}>{p.player_name}</Text>
            <Text style={styles.rosterCell}>{p.position || '—'}</Text>
            <Text style={styles.rosterCell}>{p.year || '—'}</Text>
            <Text style={[styles.rosterCell, { flex: 2 }]}>{p.hometown || '—'}</Text>
          </TouchableOpacity>
        ))}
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
  sectionTitle: {
    fontSize: 16, fontWeight: 'bold', color: '#1a6b3c',
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: '#e5e5e5',
  },
  statsGrid: {
    flexDirection: 'row', flexWrap: 'wrap',
    padding: 12, gap: 10,
  },
  statBox: {
    width: '22%', backgroundColor: '#f5f9f6',
    borderRadius: 8, padding: 10, alignItems: 'center',
  },
  statValue: { fontSize: 20, fontWeight: 'bold', color: '#1a6b3c' },
  statLabel: { fontSize: 11, color: '#666', marginTop: 2 },
  rosterHeader: {
    flexDirection: 'row', backgroundColor: '#1a6b3c',
    paddingVertical: 8, paddingHorizontal: 12,
  },
  rosterCell: {
    flex: 1, fontSize: 12, color: '#333', textAlign: 'center',
  },
  rosterRow: {
    flexDirection: 'row', paddingVertical: 10,
    paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: '#f0f0f0',
    alignItems: 'center',
  },
  rosterRowAlt: { backgroundColor: '#f9f9f9' },
});
