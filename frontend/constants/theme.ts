import { useColorScheme } from 'react-native';

const palette = {
  light: {
    background: '#F2F4F3',
    surface: '#FFFFFF',
    surfaceAlt: '#F6F8F7',
    border: '#E3E7E5',
    text: '#111816',
    textMuted: '#5F6B66',
    textFaint: '#8C9893',
    accent: '#0E8A4F',
    accentSoft: '#E1F3EA',
    onAccent: '#FFFFFF',
    live: '#E5322D',
    liveSoft: '#FDE7E6',
    win: '#0E8A4F',
    draw: '#8C9893',
    loss: '#D9433A',
    yellow: '#F5C518',
    red: '#E5322D',
    header: '#0B3B26',
    onHeader: '#FFFFFF',
  },
  dark: {
    background: '#0B0F0E',
    surface: '#161C1A',
    surfaceAlt: '#1D2522',
    border: '#26302C',
    text: '#EEF3F1',
    textMuted: '#9AA7A2',
    textFaint: '#6D7A75',
    accent: '#2FD07F',
    accentSoft: '#173527',
    onAccent: '#06130D',
    live: '#FF5A52',
    liveSoft: '#3A1715',
    win: '#2FD07F',
    draw: '#6D7A75',
    loss: '#FF6B61',
    yellow: '#F5C518',
    red: '#FF5A52',
    header: '#161C1A',
    onHeader: '#EEF3F1',
  },
};

export type ThemeColors = typeof palette.light;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

export function useTheme() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return { colors: palette[scheme], scheme } as const;
}

export const navigationColors = palette;
