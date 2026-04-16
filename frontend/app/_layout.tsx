import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';

import { useColorScheme } from '@/hooks/use-color-scheme';

export const unstable_settings = {
  anchor: '(tabs)',
};

export default function RootLayout() {
  const colorScheme = useColorScheme();

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <Stack screenOptions={{ headerBackTitle: 'Back', headerStyle: { backgroundColor: '#1a6b3c' }, headerTintColor: '#fff', headerTitleStyle: { fontWeight: 'bold' } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="modal" options={{ presentation: 'modal', title: 'Modal' }} />
        <Stack.Screen name="team/[name]" options={{ title: 'Team' }} />
        <Stack.Screen name="player/[name]" options={{ title: 'Player' }} />
        <Stack.Screen name="players/leaders" options={{ title: 'Leaders' }} />
        <Stack.Screen name="players/compare" options={{ title: 'Compare Players' }} />
        <Stack.Screen name="players/browse" options={{ title: 'Browse Players' }} />
        <Stack.Screen name="compare/teams" options={{ title: 'Compare Teams' }} />
      </Stack>
      <StatusBar style="auto" />
    </ThemeProvider>
  );
}
