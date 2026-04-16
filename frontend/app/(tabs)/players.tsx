import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

const OPTIONS = [
  {
    label: 'Leaders',
    description: 'Top scorers, assists & goalkeepers',
    icon: 'stats-chart-outline' as const,
    route: '/players/leaders',
  },
  {
    label: 'Compare Players',
    description: 'Head-to-head stats for any two players',
    icon: 'git-compare-outline' as const,
    route: '/players/compare',
  },
  {
    label: 'Browse Players',
    description: 'Search or filter by team',
    icon: 'search-outline' as const,
    route: '/players/browse',
  },
];

export default function PlayersScreen() {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <View style={styles.list}>
        {OPTIONS.map(opt => (
          <TouchableOpacity
            key={opt.label}
            style={styles.card}
            onPress={() => router.push(opt.route as any)}
          >
            <View style={styles.iconBox}>
              <Ionicons name={opt.icon} size={28} color="#1a6b3c" />
            </View>
            <View style={styles.cardText}>
              <Text style={styles.cardLabel}>{opt.label}</Text>
              <Text style={styles.cardDesc}>{opt.description}</Text>
            </View>
            <Text style={styles.arrow}>›</Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  list: { padding: 16, gap: 12 },
  card: {
    flexDirection: 'row', alignItems: 'center',
    borderWidth: 1, borderColor: '#e5e5e5',
    borderRadius: 12, padding: 16, gap: 14,
  },
  iconBox: {
    width: 50, height: 50, borderRadius: 25,
    backgroundColor: '#f0f7f3',
    justifyContent: 'center', alignItems: 'center',
  },
  cardText: { flex: 1 },
  cardLabel: { fontSize: 16, fontWeight: '700', color: '#1a1a1a' },
  cardDesc: { fontSize: 13, color: '#888', marginTop: 2 },
  arrow: { fontSize: 22, color: '#ccc' },
});
