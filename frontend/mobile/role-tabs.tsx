import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FloatingTabBar, type Role, type RoleTab } from './src/components/ui';
import { CARBON_THEME } from './src/theme/tokens';

export type { Role, RoleTab };

export function RoleTabs({
  role,
  selected,
  onTab,
  children,
}: {
  role: Role;
  selected: RoleTab;
  onTab: (tab: RoleTab) => void;
  children: ReactNode;
}) {
  return (
    <View style={styles.frame}>
      <Text style={styles.source}>Учебный кабинет · вымышленные данные</Text>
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
  },
  source: {
    color: CARBON_THEME.textSecondary, textAlign: 'center', fontSize: 12, paddingTop: 4,
  },
});
