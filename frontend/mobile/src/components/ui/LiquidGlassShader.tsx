import React, { useRef } from 'react';
import type { ReactNode } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
  type AccessibilityRole,
  type AccessibilityState,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

export type LiquidGlassVariant = 'glass' | 'accent';

export type LiquidGlassSurfaceProps = {
  variant?: LiquidGlassVariant;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  accessibilityState?: AccessibilityState;
  children?: ReactNode;
};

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

  const webGlassStyle = (
    variant === 'accent'
      ? {
          backdropFilter: 'blur(24px) saturate(140%)',
          WebkitBackdropFilter: 'blur(24px) saturate(140%)',
          background: disabled
            ? 'rgba(255, 255, 255, 0.12)'
            : 'linear-gradient(180deg, #FFFFFF 0%, #E4E4E7 100%)',
          boxShadow: disabled
            ? 'none'
            : 'inset 0 1px 1px #FFFFFF, 0 8px 20px rgba(255, 255, 255, 0.14)',
          borderRadius: radius,
          borderWidth: 1,
          borderColor: disabled ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.6)',
          borderTopColor: disabled ? 'rgba(255,255,255,0.16)' : '#FFFFFF',
        }
      : {
          backdropFilter: 'blur(24px) saturate(140%)',
          WebkitBackdropFilter: 'blur(24px) saturate(140%)',
          background: 'rgba(24, 24, 27, 0.84)',
          boxShadow:
            'inset 0 1px 1px rgba(255,255,255,0.18), inset 0 -2px 5px rgba(0,0,0,0.5), 0 8px 20px rgba(0,0,0,0.4)',
          borderRadius: radius,
          borderWidth: 1,
          borderColor: 'rgba(255,255,255,0.09)',
          borderTopColor: 'rgba(255,255,255,0.28)',
        }
  ) as unknown as ViewStyle;

  const surface = (
    <Animated.View
      style={[
        styles.base,
        webGlassStyle,
        disabled && variant !== 'accent' && styles.disabled,
        { transform: [{ scale: scaleAnim }] },
        style,
      ]}
    >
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
  },
  content: {
    position: 'relative',
  },
  disabled: {
    opacity: 0.45,
  },
});
