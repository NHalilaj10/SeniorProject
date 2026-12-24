import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Tabs, useRouter } from 'expo-router';
import { Platform, Pressable } from 'react-native';

import { useTheme } from '@/constants/theme';
import { useAppState } from '@/lib/app-state';

type IconName = keyof typeof Ionicons.glyphMap;

function tabIcon(name: IconName, active: IconName) {
  function TabIcon({ color, focused, size }: { color: string; focused: boolean; size: number }) {
    return <Ionicons name={focused ? active : name} size={size - 2} color={color} />;
  }
  return TabIcon;
}

export default function TabLayout() {
  const { colors } = useTheme();
  const router = useRouter();
  const { meta } = useAppState();

  const searchButton = () => (
    <Pressable onPress={() => router.push('/search')} hitSlop={12} style={{ paddingHorizontal: 16 }}
      accessibilityLabel="Search players and teams">
      <Ionicons name="search" size={22} color={colors.text} />
    </Pressable>
  );

  return (
    <Tabs
      screenListeners={{
        tabPress: () => {
          if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        },
      }}
      screenOptions={{
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textFaint,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarLabelStyle: { fontWeight: '600', fontSize: 11 },
        headerStyle: { backgroundColor: colors.surface },
        headerShadowVisible: false,
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '800', fontSize: 20 },
        headerTitleAlign: 'left',
        headerRight: searchButton,
        sceneStyle: { backgroundColor: colors.background },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Matches',
          tabBarIcon: tabIcon('football-outline', 'football'),
          tabBarBadge: meta?.live_count ? meta.live_count : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.live, fontSize: 10 },
        }}
      />
      <Tabs.Screen name="table" options={{ title: 'Table', tabBarIcon: tabIcon('podium-outline', 'podium') }} />
      <Tabs.Screen name="stats" options={{ title: 'Stats', tabBarIcon: tabIcon('stats-chart-outline', 'stats-chart') }} />
      <Tabs.Screen name="pickem" options={{ title: "Pick'em", tabBarIcon: tabIcon('trophy-outline', 'trophy') }} />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: tabIcon('ellipsis-horizontal-circle-outline', 'ellipsis-horizontal-circle') }} />
    </Tabs>
  );
}
