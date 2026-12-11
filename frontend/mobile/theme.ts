import type { TextStyle } from 'react-native';

export const colors = {
  background: '#F3F6FA',
  surface: '#FFFFFF',
  ink: '#14283D',
  muted: '#516479',
  green: '#086A67',
  greenDark: '#075654',
  tint: '#E3F3F0',
  border: '#D9E3EC',
  waiting: '#785310',
  waitingBackground: '#FCF0D8',
  onGreen: '#FFFFFF',
  onGreenMuted: '#D6EDE4',
};

export const spacing = { xs: 4, sm: 8, base: 12, md: 16, lg: 20, xl: 24, xxl: 48 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

export const typography = {
  brand: { fontSize: 20, fontWeight: '800', color: colors.ink },
  title: { fontSize: 30, lineHeight: 36, fontWeight: '800', color: colors.ink },
  heading: { fontSize: 19, lineHeight: 25, fontWeight: '700', color: colors.ink },
  body: { fontSize: 16, lineHeight: 23, color: colors.ink },
  muted: { fontSize: 15, lineHeight: 21, color: colors.muted },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: colors.green },
  action: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: colors.green },
  date: { fontSize: 28, lineHeight: 34, fontWeight: '700', fontVariant: ['tabular-nums'], color: colors.onGreen },
} satisfies Record<string, TextStyle>;
