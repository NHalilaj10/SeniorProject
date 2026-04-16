import { useEffect, useState } from 'react';
import {
  View, Text, FlatList, StyleSheet,
  ActivityIndicator, TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { getTopScorers, getTopAssisters, getGoalkeepers } from '@/services/api';
import SeasonPicker from '@/components/SeasonPicker';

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
  goals_against: number;
  goals_against_avg: number;
  saves: number;
  shutouts: string;
};

type Tab = 'goals' | 'assists' | 'gk';

export default function LeadersScreen() {
  const [season, setSeason] = useState('2024-25');
  const [tab, setTab] = useState<Tab>('goals');
  const [scorers, setScorers] = useState<PlayerStat[]>([]);
  const [assisters, setAssisters] = useState<PlayerStat[]>([]);
  const [keepers, setKeepers] = useState<GK[]>([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    setLoading(true);
    Promise.all([
      getTopScorers(season, 15),
      getTopAssisters(season, 15),
      getGoalkeepers(season),
    ])
      .then(([s, a, g]) => { setScorers(s); setAssisters(a); setKeepers(g); })
      .finally(() => setLoading(false));
  }, [season]);

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color="#1a6b3c" /></View>;

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <SeasonPicker selected={season} onChange={setSeason} />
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

      {tab === 'goals' && (
        <>
          <View style={styles.headerRow}>
            <Text style={[styles.rankCell, styles.headerText]}>#</Text>
            <Text style={[styles.nameCell, styles.headerText]}>Player</Text>
            <Text style={[styles.dataCell, styles.headerText]}>GP</Text>
            <Text style={[styles.dataCell, styles.headerText]}>G</Text>
            <Text style={[styles.dataCell, styles.headerText]}>A</Text>
          </View>
          <FlatList
            data={scorers}
            keyExtractor={item => item.player_name + item.team_name}
            renderItem={({ item, index }) => (
              <TouchableOpacity
                style={[styles.row, index % 2 === 0 && styles.rowAlt]}
                onPress={() => router.push(`/player/${encodeURIComponent(item.player_name)}?team=${encodeURIComponent(item.team_name)}&season=${season}` as any)}
              >
                <Text style={styles.rankCell}>{index + 1}</Text>
                <View style={styles.nameCell}>
                  <Text style={styles.nameText} numberOfLines={1}>{item.player_name}</Text>
                  <Text style={styles.subText} numberOfLines={1}>{item.team_name.split(' ')[0]}</Text>
                </View>
                <Text style={styles.dataCell}>{item.games_played}</Text>
                <Text style={[styles.dataCell, styles.highlight]}>{item.goals}</Text>
                <Text style={styles.dataCell}>{item.assists}</Text>
              </TouchableOpacity>
            )}
          />
        </>
      )}

      {tab === 'assists' && (
        <>
          <View style={styles.headerRow}>
            <Text style={[styles.rankCell, styles.headerText]}>#</Text>
            <Text style={[styles.nameCell, styles.headerText]}>Player</Text>
            <Text style={[styles.dataCell, styles.headerText]}>GP</Text>
            <Text style={[styles.dataCell, styles.headerText]}>G</Text>
            <Text style={[styles.dataCell, styles.headerText]}>A</Text>
          </View>
          <FlatList
            data={assisters}
            keyExtractor={item => item.player_name + item.team_name}
            renderItem={({ item, index }) => (
              <TouchableOpacity
                style={[styles.row, index % 2 === 0 && styles.rowAlt]}
                onPress={() => router.push(`/player/${encodeURIComponent(item.player_name)}?team=${encodeURIComponent(item.team_name)}&season=${season}` as any)}
              >
                <Text style={styles.rankCell}>{index + 1}</Text>
                <View style={styles.nameCell}>
                  <Text style={styles.nameText} numberOfLines={1}>{item.player_name}</Text>
                  <Text style={styles.subText} numberOfLines={1}>{item.team_name.split(' ')[0]}</Text>
                </View>
                <Text style={styles.dataCell}>{item.games_played}</Text>
                <Text style={styles.dataCell}>{item.goals}</Text>
                <Text style={[styles.dataCell, styles.highlight]}>{item.assists}</Text>
              </TouchableOpacity>
            )}
          />
        </>
      )}

      {tab === 'gk' && (
        <>
          <View style={styles.headerRow}>
            <Text style={[styles.rankCell, styles.headerText]}>#</Text>
            <Text style={[styles.nameCell, styles.headerText]}>Player</Text>
            <Text style={[styles.dataCell, styles.headerText]}>GP</Text>
            <Text style={[styles.dataCell, styles.headerText]}>GA</Text>
            <Text style={[styles.dataCell, styles.headerText]}>SV</Text>
          </View>
          <FlatList
            data={keepers}
            keyExtractor={item => item.player_name + item.team_name}
            renderItem={({ item, index }) => (
              <TouchableOpacity
                style={[styles.row, index % 2 === 0 && styles.rowAlt]}
                onPress={() => router.push(`/player/${encodeURIComponent(item.player_name)}?team=${encodeURIComponent(item.team_name)}&season=${season}` as any)}
              >
                <Text style={styles.rankCell}>{index + 1}</Text>
                <View style={styles.nameCell}>
                  <Text style={styles.nameText} numberOfLines={1}>{item.player_name}</Text>
                  <Text style={styles.subText} numberOfLines={1}>{item.team_name.split(' ')[0]}</Text>
                </View>
                <Text style={styles.dataCell}>{item.games_played}</Text>
                <Text style={styles.dataCell}>{item.goals_against ?? '—'}</Text>
                <Text style={[styles.dataCell, styles.highlight]}>{item.saves ?? '—'}</Text>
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
  row: { flexDirection: 'row', paddingVertical: 11, paddingHorizontal: 12, alignItems: 'center' },
  rowAlt: { backgroundColor: '#f9f9f9' },
  cell: { flex: 1, fontSize: 13, textAlign: 'center', color: '#333' },
  highlight: { color: '#1a6b3c', fontWeight: 'bold' },
  rankCell: { width: 24, fontSize: 12, textAlign: 'center', color: '#333' },
  nameCell: { flex: 2, paddingRight: 4, justifyContent: 'center' },
  nameText: { fontSize: 13, fontWeight: '600', color: '#1a1a1a' },
  subText: { fontSize: 11, color: '#888', marginTop: 1 },
  dataCell: { width: 40, fontSize: 13, textAlign: 'center', color: '#333' },
  headerText: { color: '#fff', fontWeight: 'bold' },
});
