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
}: {
  icon: IconName;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <LiquidGlassSurface variant="glass" radius={20} style={styles.card}>
      <View style={styles.inner}>
        <View style={styles.iconCircle}>
          <Ionicons name={icon} size={26} color={CARBON_THEME.textPrimary} />
        </View>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>
        {actionLabel && onAction && (
          <LiquidGlassSurface
            variant="accent"
            radius={12}
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
            onPress={onAction}
            style={styles.button}
          >
            <View style={styles.buttonInner}>
              <Text style={styles.buttonText}>{actionLabel}</Text>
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
});
