import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import 'react-native-reanimated';

import { navigationColors, useTheme } from '@/constants/theme';
import { AppStateProvider } from '@/lib/app-state';
import { FollowsProvider } from '@/lib/follows';

export const unstable_settings = {
  anchor: '(tabs)',
};

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 60_000, retry: 2, refetchOnWindowFocus: true },
  },
});

// Let React Query refetch stale data when the app returns to the foreground.
function useAppFocus() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (s) => focusManager.setFocused(s === 'active'));
    return () => sub.remove();
  }, []);
}

// Tapping a score alert opens that match.
function useNotificationTaps() {
  const router = useRouter();
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const open = (response: Notifications.NotificationResponse | null) => {
      const gameId = response?.notification.request.content.data?.gameId;
      if (typeof gameId === 'string') router.push(`/match/${gameId}`);
    };
    Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [router]);
}

export default function RootLayout() {
  const { scheme, colors } = useTheme();
  useAppFocus();
  useNotificationTaps();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.accent,
      background: colors.background,
      card: navigationColors[scheme].surface,
      text: colors.text,
      border: colors.border,
    },
  };

  return (
    <QueryClientProvider client={queryClient}>
      <AppStateProvider>
        <FollowsProvider>
        <ThemeProvider value={navTheme}>
          <Stack
            screenOptions={{
              headerBackTitle: 'Back',
              headerShadowVisible: false,
              headerStyle: { backgroundColor: colors.surface },
              headerTintColor: colors.text,
              headerTitleStyle: { fontWeight: '700' },
              contentStyle: { backgroundColor: colors.background },
            }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="match/[id]" options={{ title: 'Match' }} />
            <Stack.Screen name="team/[id]" options={{ title: '' }} />
            <Stack.Screen name="player/[id]" options={{ title: '' }} />
            <Stack.Screen name="leaders/[stat]" options={{ title: 'Leaders' }} />
            <Stack.Screen name="compare/players" options={{ title: 'Compare players' }} />
            <Stack.Screen name="compare/teams" options={{ title: 'Compare teams' }} />
            <Stack.Screen name="search" options={{ title: 'Search', presentation: 'modal' }} />
            <Stack.Screen name="teams" options={{ title: 'Teams' }} />
          </Stack>
          <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        </ThemeProvider>
        </FollowsProvider>
      </AppStateProvider>
    </QueryClientProvider>
  );
}
