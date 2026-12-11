import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { FloatingTabBar, type Role, type RoleTab } from './src/components/ui';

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
});
