import React from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { CARBON_THEME } from '../../theme/tokens';

const webOrbTopRight = {
  position: 'absolute',
  borderRadius: 999,
  width: 440,
  height: 440,
  right: -100,
  top: -80,
  background: 'radial-gradient(circle, rgba(255, 255, 255, 0.055) 0%, rgba(255, 255, 255, 0) 70%)',
  filter: 'blur(110px)',
} as unknown as ViewStyle;

const webOrbBottomLeft = {
  position: 'absolute',
  borderRadius: 999,
  width: 400,
  height: 400,
  left: -100,
  bottom: -80,
  background: 'radial-gradient(circle, rgba(161, 161, 170, 0.04) 0%, rgba(161, 161, 170, 0) 70%)',
  filter: 'blur(110px)',
} as unknown as ViewStyle;

export const LiquidLightField = React.memo(function LiquidLightField({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <View style={styles.root}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.webOrbsContainer]}>
        <View style={webOrbTopRight} />
        <View style={webOrbBottomLeft} />
      </View>
      <View style={styles.content}>{children}</View>
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: CARBON_THEME.bgCanvas,
    overflow: 'hidden',
  },
  webOrbsContainer: {
    overflow: 'hidden',
  },
  content: {
    flex: 1,
  },
});
