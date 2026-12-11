import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FONTS, LIQUID_THEME } from '../../theme/tokens';
import { LiquidGlassSurface } from './LiquidGlassShader';

export function ClinicSelectorPill({
  clinicName,
  onPress,
}: {
  clinicName: string;
  dark?: boolean;
  onPress: () => void;
}) {
  return (
    <LiquidGlassSurface
      variant="glass"
      radius={999}
      accessibilityRole="button"
      accessibilityLabel={`Активная клиника: ${clinicName}. Нажмите для смены`}
      onPress={onPress}
      style={styles.pill}
    >
      <View style={styles.inner}>
        <Ionicons name="location" size={14} color={LIQUID_THEME.accentPrimary} />
        <Text numberOfLines={1} style={styles.text}>
          {clinicName}
        </Text>
        <Ionicons name="chevron-down" size={14} color={LIQUID_THEME.textSecondary} />
      </View>
    </LiquidGlassSurface>
  );
}

const styles = StyleSheet.create({
  pill: {
    height: 32,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  inner: {
    height: 32,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  text: {
    fontFamily: FONTS.semibold,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    color: LIQUID_THEME.textPrimary,
    flexShrink: 1,
  },
});
