import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { CARBON_THEME, FONTS } from '../../theme/tokens';
import { LiquidGlassSurface } from './LiquidGlassShader';

export type SegmentOption<T extends string> = {
  key: T;
  label: string;
};

export function AnimatedSegment<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
}) {
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.key === value),
  );
  const [width, setWidth] = useState(0);
  const translateX = useRef(new Animated.Value(0)).current;

  const padding = 4;
  const innerWidth = Math.max(0, width - padding * 2);
  const itemWidth = options.length > 0 ? innerWidth / options.length : 0;

  useEffect(() => {
    if (itemWidth <= 0 || Platform.OS === 'web') return;
    Animated.spring(translateX, {
      toValue: activeIndex * itemWidth,
      useNativeDriver: true,
      damping: 20,
      stiffness: 200,
      mass: 0.8,
    }).start();
  }, [activeIndex, itemWidth, translateX]);

  return (
    <LiquidGlassSurface variant="glass" radius={14} style={styles.trackWrap}>
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={styles.track}
      >
        {itemWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.sliderWrap,
              {
                width: itemWidth,
                transform: [{ translateX: Platform.OS === 'web' ? activeIndex * itemWidth : translateX }],
              },
            ]}
          >
            <LiquidGlassSurface variant="accent" radius={10} style={styles.slider} />
          </Animated.View>
        )}
        {options.map((option) => {
          const selected = option.key === value;
          return (
            <Pressable
              key={option.key}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onChange(option.key)}
              style={styles.item}
            >
              <Text style={[styles.label, selected && styles.labelSelected]} numberOfLines={1}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </LiquidGlassSurface>
  );
}

const styles = StyleSheet.create({
  trackWrap: {
    height: 44,
  },
  track: {
    height: 44,
    padding: 4,
    flexDirection: 'row',
    alignItems: 'center',
  },
  sliderWrap: {
    position: 'absolute',
    left: 4,
    top: 4,
    height: 36,
  },
  slider: {
    height: 36,
    width: '100%',
  },
  item: {
    flex: 1,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  label: {
    fontFamily: FONTS.semibold,
    fontSize: 13,
    fontWeight: '600',
    color: CARBON_THEME.textSecondary,
  },
  labelSelected: {
    color: CARBON_THEME.accentTextOnWhite,
  },
});
