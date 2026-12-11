import { useState } from 'react';
import { Image, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import { MEDIA } from '../../theme/media';
import { CARBON_THEME } from '../../theme/tokens';

function getInitials(name: string): string {
  const parts = name
    .replace(/^Др\.\s*/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'МД';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function SmartAvatar({
  size = 48,
  source,
  name,
  borderColor = CARBON_THEME.rimBorderStrong,
}: {
  size?: 36 | 40 | 48 | 52 | 56;
  source?: ImageSourcePropType;
  name: string;
  borderColor?: string;
}) {
  const [failed, setFailed] = useState(false);
  const imgSource = source ?? MEDIA.doctors.defaultAvatar;

  return (
    <View
      style={[
        styles.wrapper,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor,
        },
      ]}
    >
      {!failed ? (
        <Image
          source={imgSource}
          onError={() => setFailed(true)}
          resizeMode="cover"
          style={{ width: size - 4, height: size - 4, borderRadius: (size - 4) / 2 }}
        />
      ) : (
        <Text style={styles.initials}>{getInitials(name)}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderWidth: 2,
    backgroundColor: CARBON_THEME.accentSilverSoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.28,
    shadowRadius: 6,
    elevation: 3,
  },
  initials: {
    fontSize: 14,
    fontWeight: '700',
    color: CARBON_THEME.textPrimary,
  },
});
