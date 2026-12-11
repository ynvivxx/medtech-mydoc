import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing, typography } from './theme';
import { Icon } from './ui';
import type { Role } from './screens';

const tabs = {
  patient: [
    { key: 'dashboard', label: 'Главная', icon: 'home-outline' },
    { key: 'visits', label: 'Записи', icon: 'calendar-outline' },
    { key: 'documents', label: 'Документы', icon: 'document-text-outline' },
    { key: 'profile', label: 'Профиль', icon: 'person-circle-outline' },
  ],
  doctor: [
    { key: 'dashboard', label: 'Расписание', icon: 'calendar-outline' },
    { key: 'documents', label: 'Протоколы', icon: 'document-text-outline' },
    { key: 'profile', label: 'Профиль', icon: 'person-circle-outline' },
  ],
} as const;
export type RoleTab = (typeof tabs.patient)[number]['key'];

export function RoleTabs({ role, selected, onTab, children }: {
  role: Role; selected: RoleTab; onTab: (tab: RoleTab) => void; children: ReactNode;
}) {
  return <View style={styles.frame}>
    {children}
    <View style={styles.bar}>
      {tabs[role].map(({ key, label, icon }) => (
        <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: key === selected }}
          style={({ pressed }) => [styles.tab, key === selected && styles.selected, pressed && styles.selected]}
          onPress={() => onTab(key)} accessibilityLabel={label}>
          <Icon name={icon} size={19} color={key === selected ? colors.green : colors.muted} />
          <Text style={[styles.label, key === selected && styles.labelSelected]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: colors.background },
  bar: { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface,
    flexDirection: 'row', gap: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  tab: { flex: 1, minWidth: 0, minHeight: 52, justifyContent: 'center', alignItems: 'center',
    paddingHorizontal: spacing.xs, gap: spacing.xs, borderRadius: radius.md },
  selected: { backgroundColor: colors.tint },
  label: { ...typography.caption, color: colors.muted, textAlign: 'center' },
  labelSelected: { color: colors.greenDark },
});
