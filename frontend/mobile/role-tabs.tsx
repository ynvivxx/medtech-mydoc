import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FloatingTabBar, type Role, type RoleTab } from './src/components/ui';
import { CARBON_THEME } from './src/theme/tokens';

export type { Role, RoleTab };

export function RoleTabs({
  role,
  selected,
  onTab,
  children,
  source = 'Учебный кабинет · вымышленные данные',
}: {
  role: Role;
  selected: RoleTab;
  onTab: (tab: RoleTab) => void;
  children: ReactNode;
  source?: string;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.frame}>
      <Text style={[styles.source, source.startsWith('MyDoc') && { paddingTop: Math.max(insets.top, 4) }]}>{source}</Text>
      <View style={styles.content}>{children}</View>
      <FloatingTabBar role={role} selected={selected} onTab={onTab} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  content: {
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
  },
  source: {
    color: CARBON_THEME.textSecondary, textAlign: 'center', fontSize: 12, paddingTop: 4, paddingBottom: 6,
  },
});
