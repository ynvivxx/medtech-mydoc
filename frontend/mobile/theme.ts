import type { TextStyle } from 'react-native';

export const colors = {
  background: '#F1F6F4',
  surface: '#FFFFFF',
  ink: '#102D28',
  muted: '#49615A',
  green: '#135A4A',
  tint: '#E0EFE9',
  border: '#CFDFD9',
  onGreen: '#FFFFFF',
  onGreenMuted: '#D6EDE4',
};

export const spacing = { xs: 4, sm: 8, base: 12, md: 16, lg: 20, xl: 24, xxl: 48 } as const;
export const radius = { sm: 12, md: 16, lg: 20, pill: 999 } as const;

export const typography = {
  brand: { fontSize: 23, fontWeight: '800', color: colors.green },
  title: { fontSize: 34, lineHeight: 40, fontWeight: '800', color: colors.ink },
  heading: { fontSize: 21, lineHeight: 27, fontWeight: '700', color: colors.ink },
  body: { fontSize: 16, lineHeight: 23, color: colors.ink },
  muted: { fontSize: 15, lineHeight: 21, color: colors.muted },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: colors.green },
  action: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: colors.green },
  date: { fontSize: 28, lineHeight: 34, fontWeight: '700', fontVariant: ['tabular-nums'], color: colors.onGreen },
} satisfies Record<string, TextStyle>;
