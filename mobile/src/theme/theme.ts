import type { ComponentProps } from 'react';
import type { Stack } from 'expo-router';
import { Platform } from 'react-native';

export const theme = {
  colors: {
    background: '#FAF6ED',
    surface: '#FFFEFA',
    text: '#231E1A',
    muted: '#655D54',
    primary: '#B93820',
    pressed: '#912A18',
    scrim: '#231E1A66',
    onPrimary: '#FFFFFF',
    accent: '#145548',
    accentSurface: '#E0EEE6',
    saffron: '#F6CD62',
    border: '#D9D0C2',
    inputBorder: '#817568',
    danger: '#A62235',
  },
  fonts: { editorialFallback: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia, serif' }),
    bodyFallback: Platform.select({ ios: 'System', android: 'sans-serif', default: 'system-ui' }) },
  space: { xs: 4, sm: 8, s12: 12, md: 16, s20: 20, lg: 24, xl: 32, xxl: 48 },
  radius: 12,
} as const;

export const stackOptions = {
  headerStyle: { backgroundColor: theme.colors.background },
  headerTintColor: theme.colors.text,
  headerTitleStyle: { color: theme.colors.text },
  headerBackTitle: 'Retour',
  headerShadowVisible: false,
  contentStyle: { backgroundColor: theme.colors.background },
} satisfies ComponentProps<typeof Stack>['screenOptions'];
