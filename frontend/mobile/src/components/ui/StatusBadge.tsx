import { StyleSheet, Text, View } from 'react-native';
import { radius, tokens } from '../../theme/tokens';

export type StatusVariant = keyof typeof tokens.status;

export function StatusBadge({ label, variant }: { label: string; variant: StatusVariant }) {
  const palette = tokens.status[variant];
  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }]}>
      <Text style={[styles.text, { color: palette.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.chip,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: 11,
    fontWeight: '600',
  },
});
