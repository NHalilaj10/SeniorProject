import { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, FlatList,
  Modal, ActivityIndicator, ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getTeams, getTeamStats } from '@/services/api';

type Team = { team_name: string };
type Stats = Record<string, any>;

const STAT_ROWS = [
  { key: 'goals',          label: 'Goals' },
  { key: 'assists',        label: 'Assists' },
  { key: 'shots',          label: 'Shots' },
  { key: 'shots_per_game', label: 'Shots / Game' },
  { key: 'shots_percentage', label: 'Shot %', pct: true },
  { key: 'saves',          label: 'Saves' },
  { key: 'corner_kicks',   label: 'Corner Kicks' },
  { key: 'yellow_cards',   label: 'Yellow Cards' },
  { key: 'red_cards',      label: 'Red Cards' },
];

export default function CompareTeamsScreen() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [teamA, setTeamA] = useState<string | null>(null);
  const [teamB, setTeamB] = useState<string | null>(null);
  const [statsA, setStatsA] = useState<Stats | null>(null);
  const [statsB, setStatsB] = useState<Stats | null>(null);
  const [picking, setPicking] = useState<'A' | 'B' | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getTeams().then(setTeams);
  }, []);

  const selectTeam = (team_name: string) => {
    if (picking === 'A') setTeamA(team_name);
    else setTeamB(team_name);
    setPicking(null);
  };

  const compare = async () => {
    if (!teamA || !teamB) return;
    setLoading(true);
    try {
      const [a, b] = await Promise.all([
        getTeamStats(teamA, '2024-25'),
        getTeamStats(teamB, '2024-25'),
      ]);
      setStatsA(a);
      setStatsB(b);
    } finally {
      setLoading(false);
    }
  };

  const winner = (key: string) => {
    if (!statsA || !statsB) return null;
    const a = parseFloat(statsA[key]);
    const b = parseFloat(statsB[key]);
    if (isNaN(a) || isNaN(b)) return null;
    // Lower is better for cards
    if (key.includes('cards')) return a < b ? 'A' : b < a ? 'B' : null;
    return a > b ? 'A' : b > a ? 'B' : null;
  };

  const fmt = (val: any, pct = false) => {
    if (val == null) return '—';
    if (pct) return `${(parseFloat(val) * 100).toFixed(1)}%`;
    return String(val);
  };

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      {/* Team pickers */}
      <View style={styles.pickerRow}>
        <TouchableOpacity style={styles.pickerBtn} onPress={() => setPicking('A')}>
          <Text style={styles.pickerLabel}>Team A</Text>
          <Text style={styles.pickerTeam} numberOfLines={1}>
            {teamA ?? 'Select…'}
          </Text>
        </TouchableOpacity>

        <Text style={styles.vs}>VS</Text>

        <TouchableOpacity style={styles.pickerBtn} onPress={() => setPicking('B')}>
          <Text style={styles.pickerLabel}>Team B</Text>
          <Text style={styles.pickerTeam} numberOfLines={1}>
            {teamB ?? 'Select…'}
          </Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={[styles.compareBtn, (!teamA || !teamB) && styles.compareBtnDisabled]}
        onPress={compare}
        disabled={!teamA || !teamB}
      >
        <Text style={styles.compareBtnText}>Compare</Text>
      </TouchableOpacity>

      {/* Results */}
      {loading && <ActivityIndicator style={{ marginTop: 40 }} size="large" color="#1a6b3c" />}

      {statsA && statsB && !loading && (
        <ScrollView>
          {/* Header */}
          <View style={styles.tableHeader}>
            <Text style={[styles.teamCol, { textAlign: 'left' }]} numberOfLines={2}>{teamA}</Text>
            <Text style={styles.statCol}>Stat</Text>
            <Text style={[styles.teamCol, { textAlign: 'right' }]} numberOfLines={2}>{teamB}</Text>
          </View>

          {STAT_ROWS.map(({ key, label, pct }) => {
            const w = winner(key);
            return (
              <View key={key} style={styles.statRow}>
                <Text style={[styles.teamCol, styles.statValue, w === 'A' && styles.winner, { textAlign: 'left' }]}>
                  {fmt(statsA[key], pct)}
                </Text>
                <Text style={styles.statLabel}>{label}</Text>
                <Text style={[styles.teamCol, styles.statValue, w === 'B' && styles.winner, { textAlign: 'right' }]}>
                  {fmt(statsB[key], pct)}
                </Text>
              </View>
            );
          })}
        </ScrollView>
      )}

      {/* Team picker modal */}
      <Modal visible={picking !== null} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>Select Team {picking}</Text>
            <FlatList
              data={teams}
              keyExtractor={t => t.team_name}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.modalRow}
                  onPress={() => selectTeam(item.team_name)}
                >
                  <Text style={styles.modalTeamName}>{item.team_name}</Text>
                </TouchableOpacity>
              )}
              ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: '#f0f0f0' }} />}
            />
            <TouchableOpacity style={styles.modalCancel} onPress={() => setPicking(null)}>
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  pickerRow: {
    flexDirection: 'row', alignItems: 'center',
    padding: 16, gap: 10,
  },
  pickerBtn: {
    flex: 1, borderWidth: 2, borderColor: '#1a6b3c',
    borderRadius: 10, padding: 12, alignItems: 'center',
  },
  pickerLabel: { fontSize: 11, color: '#999', marginBottom: 4 },
  pickerTeam: { fontSize: 14, fontWeight: '700', color: '#1a6b3c', textAlign: 'center' },
  vs: { fontSize: 16, fontWeight: 'bold', color: '#999' },
  compareBtn: {
    marginHorizontal: 16, backgroundColor: '#1a6b3c',
    borderRadius: 10, paddingVertical: 13, alignItems: 'center',
  },
  compareBtnDisabled: { backgroundColor: '#aaa' },
  compareBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },

  tableHeader: {
    flexDirection: 'row', backgroundColor: '#1a6b3c',
    paddingVertical: 10, paddingHorizontal: 16, marginTop: 16,
    alignItems: 'center',
  },
  teamCol: { flex: 2, color: '#fff', fontWeight: 'bold', fontSize: 13 },
  statCol: { flex: 2, color: '#fff', fontWeight: 'bold', fontSize: 13, textAlign: 'center' },
  statRow: {
    flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 16,
    borderBottomWidth: 1, borderBottomColor: '#f0f0f0', alignItems: 'center',
  },
  statLabel: { flex: 2, fontSize: 13, color: '#666', textAlign: 'center' },
  statValue: { flex: 2, fontSize: 15, fontWeight: '600', color: '#333' },
  winner: { color: '#1a6b3c', fontSize: 16, fontWeight: 'bold' },

  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end',
  },
  modalBox: {
    backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20,
    maxHeight: '70%', paddingTop: 16,
  },
  modalTitle: {
    fontSize: 16, fontWeight: 'bold', textAlign: 'center',
    paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: '#eee',
  },
  modalRow: { paddingVertical: 16, paddingHorizontal: 20 },
  modalTeamName: { fontSize: 16, color: '#1a1a1a' },
  modalCancel: {
    padding: 16, alignItems: 'center',
    borderTopWidth: 1, borderTopColor: '#eee',
  },
  modalCancelText: { fontSize: 16, color: 'red', fontWeight: '600' },
});
