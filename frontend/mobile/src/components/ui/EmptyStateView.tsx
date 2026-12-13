import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { IconName } from '../../data/clinicalData';
import { CARBON_THEME, FONTS, RADIUS, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { LiquidGlassSurface } from './LiquidGlassShader';

export function EmptyStateView({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  compact = false,
  alert = false,
}: {
  icon: IconName;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
  alert?: boolean;
}) {
  return (
    <LiquidGlassSurface variant="glass" radius={20} style={styles.card}>
      <View style={[styles.inner, compact && styles.compact]}>
        <View style={[styles.iconCircle, compact && styles.compactIcon]} accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants" aria-hidden>
          <Ionicons name={icon} size={compact ? 24 : 26} color={CARBON_THEME.textPrimary} />
        </View>
        <View style={[styles.copy, compact && styles.compactCopy]}>
          <Text accessibilityRole={alert ? 'alert' : undefined} style={[styles.title, compact && styles.start]}>{title}</Text>
          {!!description && <Text style={[styles.description, compact && styles.start]}>{description}</Text>}
        </View>
        {actionLabel && onAction && (
          <LiquidGlassSurface
            variant={compact ? 'glass' : 'accent'}
            radius={12}
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
            onPress={onAction}
            style={styles.button}
          >
            <View style={styles.buttonInner}>
              <Text style={[styles.buttonText, compact && styles.compactButtonText]}>{actionLabel}</Text>
            </View>
          </LiquidGlassSurface>
        )}
      </View>
    </LiquidGlassSurface>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
  },
  inner: {
    padding: SPACING.xxl,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  compact: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: SPACING.md,
    gap: SPACING.md,
  },
  copy: { gap: SPACING.xs, alignItems: 'center' },
  compactCopy: { flex: 1, minWidth: 120, alignItems: 'flex-start' },
  compactIcon: { width: 44, height: 44, marginBottom: 0 },
  start: { textAlign: 'left' },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: RADIUS.pill,
    backgroundColor: CARBON_THEME.accentSilverSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xs,
  },
  title: {
    ...TYPOGRAPHY.cardTitle,
    textAlign: 'center',
  },
  description: {
    ...TYPOGRAPHY.body,
    color: CARBON_THEME.textSecondary,
    textAlign: 'center',
    maxWidth: 280,
  },
  button: {
    marginTop: SPACING.sm,
    height: 44,
  },
  buttonInner: {
    height: 44,
    paddingHorizontal: SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontFamily: FONTS.semibold,
    fontSize: 14,
    fontWeight: '600',
    color: CARBON_THEME.accentTextOnWhite,
  },
  compactButtonText: { color: CARBON_THEME.textPrimary },
});
