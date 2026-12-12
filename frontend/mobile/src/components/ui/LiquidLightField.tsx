import React from 'react';
import type { ReactNode } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import { CARBON_THEME } from '../../theme/tokens';

export const LiquidLightField = React.memo(function LiquidLightField({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <View style={styles.root}>
      <LinearGradient pointerEvents="none" style={StyleSheet.absoluteFill}
        colors={['#1B1D22', CARBON_THEME.bgCanvas, '#14151A']} locations={[0, 0.62, 1]}
        start={{ x: 0.93, y: 0 }} end={{ x: 0.14, y: 1 }} />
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
  content: {
    flex: 1,
  },
});
