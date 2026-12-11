import React, { useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { LiquidGlassSurfaceProps } from './LiquidGlassShader';

const GLASS_GRADIENT = ['rgba(30, 30, 34, 0.92)', 'rgba(18, 18, 21, 0.94)'] as const;
const ACCENT_GRADIENT = ['#FFFFFF', '#E4E4E7'] as const;
const DISABLED_ACCENT_GRADIENT = ['rgba(255, 255, 255, 0.14)', 'rgba(255, 255, 255, 0.10)'] as const;

export const LiquidGlassSurface = React.memo(function LiquidGlassSurface({
  variant = 'glass',
  radius = 20,
  style,
  contentStyle,
  onPress,
  disabled,
  accessibilityRole,
  accessibilityLabel,
  accessibilityState,
  children,
}: LiquidGlassSurfaceProps) {
  const scaleAnim = useRef(new Animated.Value(1)).current;

  function handlePressIn() {
    if (!onPress || disabled) return;
    Animated.spring(scaleAnim, {
      toValue: 0.94,
      tension: 300,
      friction: 15,
      useNativeDriver: true,
    }).start();
  }

  function handlePressOut() {
    if (!onPress || disabled) return;
    Animated.spring(scaleAnim, {
      toValue: 1,
      tension: 300,
      friction: 15,
      useNativeDriver: true,
    }).start();
  }

  const isAccent = variant === 'accent';
  const gradientColors = isAccent
    ? disabled
      ? DISABLED_ACCENT_GRADIENT
      : ACCENT_GRADIENT
    : GLASS_GRADIENT;

  const surface = (
    <Animated.View
      style={[
        styles.base,
        {
          borderRadius: radius,
          borderColor: isAccent
            ? disabled
              ? 'rgba(255, 255, 255, 0.12)'
              : 'rgba(255, 255, 255, 0.55)'
            : 'rgba(255, 255, 255, 0.09)',
          borderTopWidth: 1.2,
          borderTopColor: isAccent
            ? disabled
              ? 'rgba(255, 255, 255, 0.18)'
              : '#FFFFFF'
            : 'rgba(255, 255, 255, 0.34)',
          transform: [{ scale: scaleAnim }],
        },
        isAccent && !disabled && styles.accentGlow,
        disabled && !isAccent && styles.disabled,
        style,
      ]}
    >
      <LinearGradient
        colors={gradientColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
      />
      <View style={[styles.content, contentStyle]}>{children}</View>
    </Animated.View>
  );

  if (!onPress) return surface;

  return (
    <Pressable
      accessibilityRole={accessibilityRole ?? 'button'}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      disabled={disabled}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
    >
      {surface}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
    borderWidth: 1,
  },
  accentGlow: {
    shadowColor: '#FFFFFF',
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  content: {
    position: 'relative',
  },
  disabled: {
    opacity: 0.45,
  },
});
