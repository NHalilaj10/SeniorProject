import { useEffect, useState } from 'react';
import {
  View, Text, FlatList, StyleSheet,
  ActivityIndicator, TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { getTopScorers, getTopAssisters, getGoalkeepers } from '@/services/api';

type PlayerStat = {
  player_name: string;
  team_name: string;
  games_played: number;
  goals: number;
  assists: number;
  points: number;
};

type GK = {
  player_name: string;
  team_name: string;
  games_played: number;
  goals_against_avg: number;
  saves: number;
  shutouts: string;
};

type Tab = 'goals' | 'assists' | 'gk';

export default function LeadersScreen() {
  const [tab, setTab] = useState<Tab>('goals');
  const [scorers, setScorers] = useState<PlayerStat[]>([]);
  const [assisters, setAssisters] = useState<PlayerStat[]>([]);
  const [keepers, setKeepers] = useState<GK[]>([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    Promise.all([
      getTopScorers('2024-25', 15),
      getTopAssisters('2024-25', 15),
      getGoalkeepers('2024-25'),
    ])
      .then(([s, a, g]) => { setScorers(s); setAssisters(a); setKeepers(g); })
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color="#1a6b3c" /></View>;

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      {/* Tab switcher */}
      <View style={styles.tabs}>
        {(['goals', 'assists', 'gk'] as Tab[]).map(t => (
          <TouchableOpacity
            key={t}
            style={[styles.tabBtn, tab === t && styles.tabBtnActive]}
            onPress={() => setTab(t)}
          >
            <Text style={[styles.tabLabel, tab === t && styles.tabLabelActive]}>
              {t === 'goals' ? 'Top Scorers' : t === 'assists' ? 'Top Assists' : 'Goalkeepers'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Goals leaderboard */}
      {tab === 'goals' && (
        <>
          <View style={styles.headerRow}>
            <Text style={[styles.hCell, { width: 30 }]}>#</Text>
            <Text style={[styles.hCell, { flex: 2 }]}>Player</Text>
            <Text style={styles.hCell}>Team</Text>
            <Text style={styles.hCell}>GP</Text>
            <Text style={styles.hCell}>G</Text>
            <Text style={styles.hCell}>A</Text>
            <Text style={styles.hCell}>Pts</Text>
          </View>
          <FlatList
            data={scorers}
            keyExtractor={item => item.player_name + item.team_name}
            renderItem={({ item, index }) => (
              <TouchableOpacity
                style={[styles.row, index % 2 === 0 && styles.rowAlt]}
                onPress={() => router.push(`/player/${encodeURIComponent(item.player_name)}?team=${encodeURIComponent(item.team_name)}` as any)}
              >
                <Text style={[styles.cell, { width: 30 }]}>{index + 1}</Text>
                <Text style={[styles.cell, { flex: 2, fontWeight: '600' }]} numberOfLines={1}>{item.player_name}</Text>
                <Text style={styles.cell} numberOfLines={1}>{item.team_name.split(' ')[0]}</Text>
                <Text style={styles.cell}>{item.games_played}</Text>
                <Text style={[styles.cell, styles.highlight]}>{item.goals}</Text>
                <Text style={styles.cell}>{item.assists}</Text>
                <Text style={styles.cell}>{item.points}</Text>
              </TouchableOpacity>
            )}
          />
        </>
      )}

      {/* Assists leaderboard */}
      {tab === 'assists' && (
        <>
          <View style={styles.headerRow}>
            <Text style={[styles.hCell, { width: 30 }]}>#</Text>
            <Text style={[styles.hCell, { flex: 2 }]}>Player</Text>
            <Text style={styles.hCell}>Team</Text>
            <Text style={styles.hCell}>GP</Text>
            <Text style={styles.hCell}>G</Text>
            <Text style={[styles.hCell, styles.highlight]}>A</Text>
            <Text style={styles.hCell}>Pts</Text>
          </View>
          <FlatList
            data={assisters}
            keyExtractor={item => item.player_name + item.team_name}
            renderItem={({ item, index }) => (
              <TouchableOpacity
                style={[styles.row, index % 2 === 0 && styles.rowAlt]}
                onPress={() => router.push(`/player/${encodeURIComponent(item.player_name)}?team=${encodeURIComponent(item.team_name)}` as any)}
              >
                <Text style={[styles.cell, { width: 30 }]}>{index + 1}</Text>
                <Text style={[styles.cell, { flex: 2, fontWeight: '600' }]} numberOfLines={1}>{item.player_name}</Text>
                <Text style={styles.cell} numberOfLines={1}>{item.team_name.split(' ')[0]}</Text>
                <Text style={styles.cell}>{item.games_played}</Text>
                <Text style={styles.cell}>{item.goals}</Text>
                <Text style={[styles.cell, styles.highlight]}>{item.assists}</Text>
                <Text style={styles.cell}>{item.points}</Text>
              </TouchableOpacity>
            )}
          />
        </>
      )}

      {/* Goalkeepers */}
      {tab === 'gk' && (
        <>
          <View style={styles.headerRow}>
            <Text style={[styles.hCell, { flex: 2 }]}>Player</Text>
            <Text style={styles.hCell}>Team</Text>
            <Text style={styles.hCell}>GP</Text>
            <Text style={[styles.hCell, styles.highlight]}>GAA</Text>
            <Text style={styles.hCell}>SV</Text>
            <Text style={styles.hCell}>SO</Text>
          </View>
          <FlatList
            data={keepers}
            keyExtractor={item => item.player_name + item.team_name}
            renderItem={({ item, index }) => (
              <View style={[styles.row, index % 2 === 0 && styles.rowAlt]}>
                <Text style={[styles.cell, { flex: 2, fontWeight: '600' }]} numberOfLines={1}>{item.player_name}</Text>
                <Text style={styles.cell} numberOfLines={1}>{item.team_name.split(' ')[0]}</Text>
                <Text style={styles.cell}>{item.games_played}</Text>
                <Text style={[styles.cell, styles.highlight]}>{item.goals_against_avg?.toFixed(2)}</Text>
                <Text style={styles.cell}>{item.saves}</Text>
                <Text style={styles.cell}>{item.shutouts ?? '—'}</Text>
              </View>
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
  tabs: { flexDirection: 'row', borderBottomWidth: 2, borderBottomColor: '#e5e5e5' },
  tabBtn: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  tabBtnActive: { borderBottomWidth: 2, borderBottomColor: '#1a6b3c' },
  tabLabel: { fontSize: 13, color: '#999' },
  tabLabelActive: { color: '#1a6b3c', fontWeight: '600' },
  headerRow: {
    flexDirection: 'row', backgroundColor: '#1a6b3c',
    paddingVertical: 8, paddingHorizontal: 12,
  },
  hCell: { flex: 1, color: '#fff', fontWeight: 'bold', fontSize: 12, textAlign: 'center' },
  row: {
    flexDirection: 'row', paddingVertical: 11,
    paddingHorizontal: 12, alignItems: 'center',
  },
  rowAlt: { backgroundColor: '#f9f9f9' },
  cell: { flex: 1, fontSize: 13, textAlign: 'center', color: '#333' },
  highlight: { color: '#1a6b3c', fontWeight: 'bold' },
});
