export const CARBON_THEME = {
  // Фоны и поверхности
  bgCanvas: '#09090B',                        // Глубокий графитовый фон экранов
  surfaceCard: 'rgba(24, 24, 27, 0.82)',      // Графитовая карточка (Zinc-900)
  surfaceElevated: 'rgba(39, 39, 42, 0.88)',  // Инпуты, чипсы, модальные шторки (Zinc-800)
  surfaceTabBar: 'rgba(18, 18, 21, 0.88)',    // Капсула нижнего меню

  // Белые / Титановые акценты
  accentWhite: '#F4F4F5',                     // Главные кнопки, активный таб, выбранный слот
  accentWhitePressed: '#E4E4E7',
  accentTextOnWhite: '#09090B',               // Чёрный контрастный текст на белой кнопке
  accentSilverSoft: 'rgba(255, 255, 255, 0.12)', // Мягкая серебристая подложка

  // Стеклянные грани и разделители
  rimTopBright: 'rgba(255, 255, 255, 0.36)',  // Верхний световой блик грани
  rimBorder: 'rgba(255, 255, 255, 0.10)',     // Тонкая серебристая рамка 1px
  rimBorderStrong: 'rgba(255, 255, 255, 0.24)',
  divider: 'rgba(255, 255, 255, 0.08)',

  // Текст
  textPrimary: '#F4F4F5',                     // Основной светлый текст
  textSecondary: '#A1A1AA',                   // Вторичный текст
  textMuted: '#71717A',                       // Метаданные и подписи

  // Спокойные статусы (без кислотных пятен)
  statusReadyBg: 'rgba(255, 255, 255, 0.07)',
  statusReadyText: '#6EE7B7',                 // Приглушённый мятно-серебристый только для «Готово»
  statusNeutralBg: 'rgba(255, 255, 255, 0.06)',
  statusNeutralText: '#D4D4D8',
  statusDangerBg: 'rgba(239, 68, 68, 0.14)',
  statusDangerText: '#FCA5A5',
  starAmber: '#E4E4E7',
} as const;

export const FONTS = {
  regular: 'Inter_400Regular',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  card: 20,
  xl: 24,
  sheet: 28,
  pill: 999,
} as const;

export const TYPOGRAPHY = {
  heroTitle: { fontFamily: FONTS.bold, fontSize: 20, fontWeight: '700' as const, lineHeight: 26, color: CARBON_THEME.textPrimary },
  sectionTitle: { fontFamily: FONTS.bold, fontSize: 17, fontWeight: '700' as const, lineHeight: 22, color: CARBON_THEME.textPrimary },
  cardTitle: { fontFamily: FONTS.semibold, fontSize: 15, fontWeight: '600' as const, lineHeight: 20, color: CARBON_THEME.textPrimary },
  body: { fontFamily: FONTS.regular, fontSize: 14, fontWeight: '400' as const, lineHeight: 20, color: CARBON_THEME.textPrimary },
  caption: { fontFamily: FONTS.regular, fontSize: 12, fontWeight: '400' as const, lineHeight: 16, color: CARBON_THEME.textSecondary },
  micro: { fontFamily: FONTS.semibold, fontSize: 11, fontWeight: '600' as const, lineHeight: 14, color: CARBON_THEME.textSecondary },
} as const;

// Алиасы для совместимости (строго монохром)
export const LIQUID_THEME = {
  bgVoid: CARBON_THEME.bgCanvas,
  bgSurfaceGlass: CARBON_THEME.surfaceCard,
  bgSurfaceElevated: CARBON_THEME.surfaceElevated,
  bgTabCapsule: CARBON_THEME.surfaceTabBar,
  accentPrimary: CARBON_THEME.accentWhite,
  accentDeep: CARBON_THEME.accentWhitePressed,
  accentSoft: CARBON_THEME.accentSilverSoft,
  rimTopBright: CARBON_THEME.rimTopBright,
  rimSideSoft: CARBON_THEME.rimBorder,
  rimBottomDim: CARBON_THEME.divider,
  hairlineDivider: CARBON_THEME.divider,
  textPrimary: CARBON_THEME.textPrimary,
  textSecondary: CARBON_THEME.textSecondary,
  textMuted: CARBON_THEME.textMuted,
  successBg: CARBON_THEME.statusReadyBg,
  successText: CARBON_THEME.statusReadyText,
  warningBg: CARBON_THEME.statusNeutralBg,
  warningText: CARBON_THEME.statusNeutralText,
  dangerBg: CARBON_THEME.statusDangerBg,
  dangerText: CARBON_THEME.statusDangerText,
  starAmber: CARBON_THEME.starAmber,
} as const;

export const tokens = {
  bgPrimary: CARBON_THEME.bgCanvas,
  surfaceCard: CARBON_THEME.surfaceCard,
  surfaceMuted: CARBON_THEME.surfaceElevated,
  surfaceAccentSoft: CARBON_THEME.accentSilverSoft,
  borderLight: CARBON_THEME.rimBorder,
  borderStrong: CARBON_THEME.rimBorderStrong,
  borderAccent: CARBON_THEME.rimTopBright,
  primary: CARBON_THEME.accentWhite,
  primaryDark: CARBON_THEME.accentWhitePressed,
  primaryLight: CARBON_THEME.accentSilverSoft,
  textPrimary: CARBON_THEME.textPrimary,
  textSecondary: CARBON_THEME.textSecondary,
  textMuted: CARBON_THEME.textMuted,
  textInverse: CARBON_THEME.accentTextOnWhite,
  status: {
    success: { bg: CARBON_THEME.statusReadyBg, text: CARBON_THEME.statusReadyText },
    warning: { bg: CARBON_THEME.statusNeutralBg, text: CARBON_THEME.statusNeutralText },
    danger: { bg: CARBON_THEME.statusDangerBg, text: CARBON_THEME.statusDangerText },
    info: { bg: CARBON_THEME.accentSilverSoft, text: CARBON_THEME.textPrimary },
  },
} as const;

export const spacing = {
  xs: SPACING.xs,
  sm: SPACING.sm,
  md: SPACING.md,
  base: SPACING.lg,
  lg: SPACING.xl,
  xl: SPACING.xxl,
  xxl: 32,
} as const;

export const radius = {
  chip: RADIUS.sm,
  chipLg: 10,
  control: RADIUS.md,
  card: RADIUS.card,
  hero: RADIUS.xl,
  pill: RADIUS.pill,
} as const;

export const typeScale = {
  h1: TYPOGRAPHY.heroTitle,
  h2: { ...TYPOGRAPHY.sectionTitle, fontSize: 18, lineHeight: 24 },
  h3: { ...TYPOGRAPHY.sectionTitle, fontSize: 16 },
  body: TYPOGRAPHY.body,
  caption: TYPOGRAPHY.caption,
  micro: TYPOGRAPHY.micro,
} as const;
