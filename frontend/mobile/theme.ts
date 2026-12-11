import type { TextStyle } from 'react-native';
import { CARBON_THEME, FONTS, RADIUS, SPACING, TYPOGRAPHY } from './src/theme/tokens';

export const colors = {
  background: CARBON_THEME.bgCanvas,
  surface: CARBON_THEME.surfaceCard,
  ink: CARBON_THEME.textPrimary,
  muted: CARBON_THEME.textSecondary,
  green: CARBON_THEME.accentWhite,
  greenDark: CARBON_THEME.accentWhitePressed,
  tint: CARBON_THEME.accentSilverSoft,
  border: CARBON_THEME.rimBorder,
  waiting: CARBON_THEME.statusNeutralText,
  waitingBackground: CARBON_THEME.statusNeutralBg,
  onGreen: CARBON_THEME.accentTextOnWhite,
  onGreenMuted: CARBON_THEME.textSecondary,
};

export const spacing = {
  xs: SPACING.xs,
  sm: SPACING.sm,
  base: SPACING.md,
  md: SPACING.lg,
  lg: SPACING.xl,
  xl: SPACING.xxl,
  xxl: 48,
} as const;

export const radius = {
  sm: RADIUS.sm,
  md: RADIUS.md,
  lg: RADIUS.lg,
  pill: RADIUS.pill,
} as const;

export const typography = {
  brand: { ...TYPOGRAPHY.heroTitle, fontFamily: FONTS.bold, color: CARBON_THEME.textPrimary },
  title: { ...TYPOGRAPHY.heroTitle, fontSize: 24, lineHeight: 30, color: CARBON_THEME.textPrimary },
  heading: { ...TYPOGRAPHY.sectionTitle, color: CARBON_THEME.textPrimary },
  body: { ...TYPOGRAPHY.body, color: CARBON_THEME.textPrimary },
  muted: { ...TYPOGRAPHY.body, color: CARBON_THEME.textSecondary },
  caption: { ...TYPOGRAPHY.caption, color: CARBON_THEME.textSecondary },
  action: { fontFamily: FONTS.semibold, fontSize: 15, lineHeight: 20, fontWeight: '600', color: CARBON_THEME.accentWhite },
  date: { fontFamily: FONTS.bold, fontSize: 24, lineHeight: 30, fontWeight: '700', fontVariant: ['tabular-nums'], color: CARBON_THEME.textPrimary },
} satisfies Record<string, TextStyle>;
