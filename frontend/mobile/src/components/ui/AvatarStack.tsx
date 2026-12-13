import { useState } from 'react';
import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import { CARBON_THEME } from '../../theme/tokens';
import { MEDIA } from '../../theme/media';

export function AvatarStack({
  sources,
  size = 32,
}: {
  sources: readonly ImageSourcePropType[];
  size?: number;
}) {
  const items = sources.slice(0, 3);
  return (
    <View style={styles.row}>
      {items.map((source, index) => (
        <StackItem key={index} source={source} size={size} overlap={index > 0} />
      ))}
    </View>
  );
}

function StackItem({
  source,
  size,
  overlap,
}: {
  source: ImageSourcePropType;
  size: number;
  overlap: boolean;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <View
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          marginLeft: overlap ? -10 : 0,
        },
      ]}
    >
      {!failed && (
        <Image
          source={source ?? MEDIA.doctors.defaultAvatar}
          onError={() => setFailed(true)}
          style={{ width: size, height: size, borderRadius: size / 2 }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  circle: {
    borderWidth: 2,
    borderColor: CARBON_THEME.surfaceCard,
    backgroundColor: CARBON_THEME.accentSilverSoft,
    overflow: 'hidden',
  },
});
