import { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, FlatList,
  Modal, ActivityIndicator, ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getTeams, getTeamRoster, getPlayerStats } from '@/services/api';

type Team = { team_name: string };
type Player = { player_name: string; position: string };
type Slot = { team: string; player: string } | null;

type StatRow = { key: string; label: string; pct?: boolean; low?: boolean };

const FIELD_ROWS: StatRow[] = [
  { key: 'games_played',    label: 'Games Played' },
  { key: 'games_started',   label: 'Games Started' },
  { key: 'goals',           label: 'Goals' },
  { key: 'assists',         label: 'Assists' },
  { key: 'points',          label: 'Points' },
  { key: 'shots',           label: 'Shots' },
  { key: 'shot_percentage', label: 'Shot %', pct: true },
  { key: 'shots_on_goal',   label: 'Shots on Goal' },
];

const GK_ROWS: StatRow[] = [
  { key: 'games_played',      label: 'Games Played' },
  { key: 'games_started',     label: 'Games Started' },
  { key: 'goals_against',     label: 'Goals Against', low: true },
  { key: 'goals_against_avg', label: 'GAA', low: true },
  { key: 'saves',             label: 'Saves' },
  { key: 'save_percentage',   label: 'Save %', pct: true },
  { key: 'shutouts',         label: 'Shutouts' },
];

export default function ComparePlayersScreen() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [slotA, setSlotA] = useState<Slot>(null);
  const [slotB, setSlotB] = useState<Slot>(null);
  const [statsA, setStatsA] = useState<any>(null);
  const [statsB, setStatsB] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  // Picker modal state
  const [picking, setPicking] = useState<'A' | 'B' | null>(null);
  const [pickerStep, setPickerStep] = useState<'team' | 'player'>('team');
  const [pickerTeam, setPickerTeam] = useState('');
  const [roster, setRoster] = useState<Player[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);

  useEffect(() => { getTeams().then(setTeams); }, []);

  const openPicker = (slot: 'A' | 'B') => {
    setPicking(slot);
    setPickerStep('team');
    setPickerTeam('');
    setRoster([]);
  };

  const selectTeam = async (team: string) => {
    setPickerTeam(team);
    setPickerStep('player');
    setRosterLoading(true);
    const players = await getTeamRoster(team, '2024-25');
    setRoster(players);
    setRosterLoading(false);
  };

  const selectPlayer = (player: string) => {
    const slot = { team: pickerTeam, player };
    if (picking === 'A') { setSlotA(slot); setStatsA(null); }
    else { setSlotB(slot); setStatsB(null); }
    setPicking(null);
  };

  const [typeError, setTypeError] = useState('');

  const compare = async () => {
    if (!slotA || !slotB) return;
    setLoading(true);
    setTypeError('');
    try {
      const [a, b] = await Promise.all([
        getPlayerStats(slotA.player, slotA.team, '2024-25'),
        getPlayerStats(slotB.player, slotB.team, '2024-25'),
      ]);
      if (a.type !== b.type) {
        setTypeError(
          `Can't compare a goalkeeper with a field player. Pick two players of the same type.`
        );
        setStatsA(null); setStatsB(null);
        return;
      }
      setStatsA(a); setStatsB(b);
    } finally {
      setLoading(false);
    }
  };

  const isGK = statsA?.type === 'goalkeeper' || statsB?.type === 'goalkeeper';
  const rows = isGK ? GK_ROWS : FIELD_ROWS;

  const winner = (key: string, low = false) => {
    if (!statsA || !statsB) return null;
    const a = parseFloat(statsA[key]);
    const b = parseFloat(statsB[key]);
    if (isNaN(a) || isNaN(b)) return null;
    if (low) return a < b ? 'A' : b < a ? 'B' : null;
    return a > b ? 'A' : b > a ? 'B' : null;
  };

  const fmt = (val: any, pct = false) => {
    if (val == null) return '—';
    if (pct) return `${(parseFloat(val) * 100).toFixed(1)}%`;
    return String(val);
  };

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      {/* Slot pickers */}
      <View style={styles.pickerRow}>
        <TouchableOpacity style={styles.pickerBtn} onPress={() => openPicker('A')}>
          <Text style={styles.pickerLabel}>Player A</Text>
          <Text style={styles.pickerTeam} numberOfLines={1}>{slotA?.team ?? '—'}</Text>
          <Text style={styles.pickerPlayer} numberOfLines={1}>{slotA?.player ?? 'Select…'}</Text>
        </TouchableOpacity>
        <Text style={styles.vs}>VS</Text>
        <TouchableOpacity style={styles.pickerBtn} onPress={() => openPicker('B')}>
          <Text style={styles.pickerLabel}>Player B</Text>
          <Text style={styles.pickerTeam} numberOfLines={1}>{slotB?.team ?? '—'}</Text>
          <Text style={styles.pickerPlayer} numberOfLines={1}>{slotB?.player ?? 'Select…'}</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={[styles.compareBtn, (!slotA || !slotB) && styles.compareBtnDisabled]}
        onPress={compare}
        disabled={!slotA || !slotB}
      >
        <Text style={styles.compareBtnText}>Compare</Text>
      </TouchableOpacity>

      {loading && <ActivityIndicator style={{ marginTop: 40 }} size="large" color="#1a6b3c" />}

      {typeError ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{typeError}</Text>
        </View>
      ) : null}

      {statsA && statsB && !loading && (
        <ScrollView>
          <View style={styles.tableHeader}>
            <Text style={[styles.teamCol, { textAlign: 'left' }]} numberOfLines={2}>{slotA?.player}</Text>
            <Text style={styles.statCol}>Stat</Text>
            <Text style={[styles.teamCol, { textAlign: 'right' }]} numberOfLines={2}>{slotB?.player}</Text>
          </View>
          {rows.map(({ key, label, pct, low }) => {
            const w = winner(key, low);
            return (
              <View key={key} style={styles.statRow}>
                <Text style={[styles.teamCol, styles.statValue, w === 'A' && styles.winnerText, { textAlign: 'left' }]}>
                  {fmt(statsA[key], pct)}
                </Text>
                <Text style={styles.statLabel}>{label}</Text>
                <Text style={[styles.teamCol, styles.statValue, w === 'B' && styles.winnerText, { textAlign: 'right' }]}>
                  {fmt(statsB[key], pct)}
                </Text>
              </View>
            );
          })}
        </ScrollView>
      )}

      {/* Picker Modal */}
      <Modal visible={picking !== null} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>
              {pickerStep === 'team' ? `Select Team for Player ${picking}` : `Select Player (${pickerTeam})`}
            </Text>

            {pickerStep === 'team' && (
              <FlatList
                data={teams}
                keyExtractor={t => t.team_name}
                renderItem={({ item }) => (
                  <TouchableOpacity style={styles.modalRow} onPress={() => selectTeam(item.team_name)}>
                    <Text style={styles.modalRowText}>{item.team_name}</Text>
                  </TouchableOpacity>
                )}
                ItemSeparatorComponent={() => <View style={styles.sep} />}
              />
            )}

            {pickerStep === 'player' && (
              rosterLoading
                ? <ActivityIndicator style={{ margin: 30 }} color="#1a6b3c" />
                : <FlatList
                    data={roster}
                    keyExtractor={p => p.player_name}
                    renderItem={({ item }) => (
                      <TouchableOpacity style={styles.modalRow} onPress={() => selectPlayer(item.player_name)}>
                        <Text style={styles.modalRowText}>{item.player_name}</Text>
                        <Text style={styles.modalRowSub}>{item.position || '—'}</Text>
                      </TouchableOpacity>
                    )}
                    ItemSeparatorComponent={() => <View style={styles.sep} />}
                  />
            )}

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
  pickerRow: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 10 },
  pickerBtn: {
    flex: 1, borderWidth: 2, borderColor: '#1a6b3c',
    borderRadius: 10, padding: 12, alignItems: 'center',
  },
  pickerLabel: { fontSize: 11, color: '#999', marginBottom: 2 },
  pickerTeam: { fontSize: 11, color: '#888' },
  pickerPlayer: { fontSize: 13, fontWeight: '700', color: '#1a6b3c', textAlign: 'center', marginTop: 2 },
  vs: { fontSize: 16, fontWeight: 'bold', color: '#999' },
  compareBtn: {
    marginHorizontal: 16, backgroundColor: '#1a6b3c',
    borderRadius: 10, paddingVertical: 13, alignItems: 'center',
  },
  compareBtnDisabled: { backgroundColor: '#aaa' },
  compareBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
  tableHeader: {
    flexDirection: 'row', backgroundColor: '#1a6b3c',
    paddingVertical: 10, paddingHorizontal: 16, marginTop: 16, alignItems: 'center',
  },
  teamCol: { flex: 2, color: '#fff', fontWeight: 'bold', fontSize: 12 },
  statCol: { flex: 2, color: '#fff', fontWeight: 'bold', fontSize: 12, textAlign: 'center' },
  statRow: {
    flexDirection: 'row', paddingVertical: 12,
    paddingHorizontal: 16, borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0', alignItems: 'center',
  },
  statLabel: { flex: 2, fontSize: 12, color: '#888', textAlign: 'center' },
  statValue: { flex: 2, fontSize: 15, fontWeight: '600', color: '#333' },
  winnerText: { color: '#1a6b3c', fontSize: 16, fontWeight: 'bold' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalBox: {
    backgroundColor: '#fff', borderTopLeftRadius: 20,
    borderTopRightRadius: 20, maxHeight: '75%', paddingTop: 16,
  },
  modalTitle: {
    fontSize: 15, fontWeight: 'bold', textAlign: 'center',
    paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: '#eee', paddingHorizontal: 16,
  },
  modalRow: { paddingVertical: 14, paddingHorizontal: 20 },
  modalRowText: { fontSize: 15, color: '#1a1a1a' },
  modalRowSub: { fontSize: 12, color: '#999', marginTop: 2 },
  sep: { height: 1, backgroundColor: '#f0f0f0' },
  modalCancel: { padding: 16, alignItems: 'center', borderTopWidth: 1, borderTopColor: '#eee' },
  modalCancelText: { fontSize: 16, color: 'red', fontWeight: '600' },
  errorBox: {
    margin: 16, backgroundColor: '#fff3f3', borderRadius: 10,
    borderWidth: 1, borderColor: '#ffcccc', padding: 14,
  },
  errorText: { color: '#cc0000', fontSize: 14, textAlign: 'center' },
});
