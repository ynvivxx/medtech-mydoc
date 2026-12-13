import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CARBON_THEME, FONTS, SPACING } from '../../theme/tokens';
import { LiquidGlassSurface } from './LiquidGlassShader';

export function StickyFooter({
  summaryTitle,
  summarySubtitle,
  actionLabel,
  disabled,
  onPress,
}: {
  summaryTitle: string;
  summarySubtitle?: string;
  actionLabel: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const insets = useSafeAreaInsets();

  return (
    <LiquidGlassSurface
      variant="glass"
      radius={24}
      style={[styles.container, { paddingBottom: Math.max(insets.bottom, 12) }]}
    >
      <View style={styles.inner}>
        <View style={styles.summary}>
          <Text style={styles.summaryTitle} numberOfLines={1}>
            {summaryTitle}
          </Text>
          {!!summarySubtitle && (
            <Text style={styles.summarySub} numberOfLines={1}>
              {summarySubtitle}
            </Text>
          )}
        </View>
        <LiquidGlassSurface
          variant="accent"
          radius={14}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={onPress}
          style={styles.button}
        >
          <View style={styles.buttonInner}>
            <Text style={[styles.buttonText, disabled && styles.buttonTextDisabled]}>
              {actionLabel}
            </Text>
          </View>
        </LiquidGlassSurface>
      </View>
    </LiquidGlassSurface>
  );
}

const styles = StyleSheet.create({
  container: {
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  summary: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  summaryTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    color: CARBON_THEME.textPrimary,
  },
  summarySub: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    color: CARBON_THEME.textSecondary,
  },
  button: {
    height: 48,
  },
  buttonInner: {
    height: 48,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontFamily: FONTS.semibold,
    fontSize: 15,
    fontWeight: '600',
    color: CARBON_THEME.accentTextOnWhite,
  },
  buttonTextDisabled: {
    color: CARBON_THEME.textMuted,
  },
});
