import React from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { BlurMask, Canvas, Circle } from '@shopify/react-native-skia';
import { CARBON_THEME } from '../../theme/tokens';

const StaticAmbientCanvas = React.memo(function StaticAmbientCanvas({
  width,
  height,
}: {
  width: number;
  height: number;
}) {
  return (
    <Canvas pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Circle cx={width * 0.85} cy={height * 0.12} r={220} color="rgba(255, 255, 255, 0.055)">
        <BlurMask blur={110} style="normal" />
      </Circle>
      <Circle cx={width * 0.15} cy={height * 0.82} r={200} color="rgba(161, 161, 170, 0.04)">
        <BlurMask blur={110} style="normal" />
      </Circle>
    </Canvas>
  );
});

export const LiquidLightField = React.memo(function LiquidLightField({
  children,
}: {
  children: ReactNode;
}) {
  const { width, height } = useWindowDimensions();

  return (
    <View style={styles.root}>
      <StaticAmbientCanvas width={width} height={height} />
      <View style={styles.content}>{children}</View>
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: CARBON_THEME.bgCanvas,
  },
  content: {
    flex: 1,
  },
});
