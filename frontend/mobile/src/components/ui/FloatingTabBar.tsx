import React, { useEffect, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CARBON_THEME, FONTS } from '../../theme/tokens';
import { LiquidGlassSurface } from './LiquidGlassShader';

export type Role = 'patient' | 'doctor';
export type RoleTab = 'dashboard' | 'booking' | 'visits' | 'documents' | 'patients' | 'profile';

type TabIconName = ComponentProps<typeof Ionicons>['name'];

const TABS: Record<Role, readonly { key: RoleTab; label: string; icon: TabIconName }[]> = {
  patient: [
    { key: 'dashboard', label: 'Главная', icon: 'home-outline' },
    { key: 'booking', label: 'Запись', icon: 'calendar-outline' },
    { key: 'visits', label: 'Визиты', icon: 'list-outline' },
    { key: 'documents', label: 'Медкарта', icon: 'document-text-outline' },
    { key: 'profile', label: 'Профиль', icon: 'person-outline' },
  ],
  doctor: [
    { key: 'dashboard', label: 'Расписание', icon: 'time-outline' },
    { key: 'patients', label: 'Пациенты', icon: 'people-outline' },
    { key: 'profile', label: 'Профиль', icon: 'person-outline' },
  ],
};

export const FloatingTabBar = React.memo(function FloatingTabBar({
  role,
  selected,
  onTab,
}: {
  role: Role;
  selected: RoleTab;
  onTab: (tab: RoleTab) => void;
}) {
  const insets = useSafeAreaInsets();
  const roleTabs = TABS[role];
  const activeIndex = Math.max(
    0,
    roleTabs.findIndex((t) => t.key === selected),
  );
  const [barWidth, setBarWidth] = useState(0);
  const translateX = useRef(new Animated.Value(0)).current;

  const horizontalPadding = 6;
  const innerWidth = Math.max(0, barWidth - horizontalPadding * 2);
  const tabWidth = roleTabs.length > 0 ? innerWidth / roleTabs.length : 0;

  useEffect(() => {
    if (tabWidth <= 0 || Platform.OS === 'web') return;
    Animated.spring(translateX, {
      toValue: activeIndex * tabWidth,
      useNativeDriver: true,
      damping: 18,
      stiffness: 180,
      mass: 0.8,
    }).start();
  }, [activeIndex, tabWidth, translateX]);

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { bottom: Math.max(insets.bottom, 16) }]}
    >
      <LiquidGlassSurface variant="glass" radius={31} style={styles.capsule}>
        {Platform.OS !== 'web' && (
          <BlurView
            intensity={45}
            tint="dark"
            style={[StyleSheet.absoluteFill, { borderRadius: 31 }]}
          />
        )}
        <View
          onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
          style={styles.capsuleInner}
        >
          {tabWidth > 0 && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.sliderWrap,
                {
                  width: tabWidth,
                  transform: [{ translateX: Platform.OS === 'web' ? activeIndex * tabWidth : translateX }],
                },
              ]}
            >
              <LiquidGlassSurface variant="accent" radius={24} style={styles.sliderSurface} />
            </Animated.View>
          )}

          {roleTabs.map(({ key, label, icon }) => {
            const isSelected = key === selected;
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={label}
                onPress={() => onTab(key)}
                style={styles.tab}
              >
                <Ionicons
                  name={icon}
                  size={isSelected ? 18 : 20}
                  color={isSelected ? CARBON_THEME.accentTextOnWhite : CARBON_THEME.textMuted}
                />
                <Text style={[styles.label, isSelected && styles.activeLabel]} numberOfLines={1}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </LiquidGlassSurface>
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  capsule: {
    width: '100%',
    maxWidth: 528,
    height: 62,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  capsuleInner: {
    height: 62,
    paddingHorizontal: 6,
    flexDirection: 'row',
    alignItems: 'center',
  },
  sliderWrap: {
    position: 'absolute',
    left: 6,
    top: 7,
    height: 48,
    paddingHorizontal: 2,
  },
  sliderSurface: {
    height: 48,
    width: '100%',
  },
  tab: {
    flex: 1,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    zIndex: 1,
  },
  label: {
    fontFamily: FONTS.semibold,
    fontSize: 10,
    fontWeight: '600',
    color: CARBON_THEME.textSecondary,
  },
  activeLabel: {
    color: CARBON_THEME.accentTextOnWhite,
  },
});
