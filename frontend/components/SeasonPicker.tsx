import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';

const SEASONS = ['2024-25', '2023-24', '2022-23', '2021-22', '2020-21'];

type Props = {
  selected: string;
  onChange: (season: string) => void;
};

export default function SeasonPicker({ selected, onChange }: Props) {
  return (
    <View style={styles.wrapper}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {SEASONS.map(s => (
          <TouchableOpacity
            key={s}
            style={[styles.chip, selected === s && styles.chipActive]}
            onPress={() => onChange(s)}
          >
            <Text style={[styles.chipText, selected === s && styles.chipTextActive]}>{s}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { borderBottomWidth: 1, borderBottomColor: '#e5e5e5', backgroundColor: '#fff' },
  row: { flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  chip: {
    paddingHorizontal: 14, paddingVertical: 6,
    borderRadius: 20, borderWidth: 1.5, borderColor: '#ccc',
    backgroundColor: '#fff',
  },
  chipActive: { backgroundColor: '#1a6b3c', borderColor: '#1a6b3c' },
  chipText: { fontSize: 13, color: '#666', fontWeight: '500' },
  chipTextActive: { color: '#fff', fontWeight: '700' },
});
