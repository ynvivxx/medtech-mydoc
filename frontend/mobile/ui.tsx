import type { ReactNode } from 'react';
import { Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing, typography } from './theme';

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: {
    paddingTop: Math.max(spacing.xxl + spacing.sm, (StatusBar.currentHeight ?? 0) + spacing.md),
    paddingBottom: spacing.xxl, paddingHorizontal: spacing.xl, gap: spacing.lg,
    width: '100%', maxWidth: 560, alignSelf: 'center',
  },
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  brand: typography.brand,
  badge: { ...typography.caption, backgroundColor: colors.tint, paddingHorizontal: spacing.base, paddingVertical: spacing.xs, borderRadius: radius.pill },
  intro: { gap: spacing.sm },
  title: typography.title,
  heading: typography.heading,
  body: typography.body,
  muted: typography.muted,
  caption: typography.caption,
  card: { padding: spacing.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: colors.surface, gap: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  button: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.base, borderRadius: radius.md, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  primary: { backgroundColor: colors.green, borderColor: colors.green },
  subtle: { backgroundColor: 'transparent', borderColor: 'transparent', paddingHorizontal: 0, alignSelf: 'flex-start' },
  disabled: { opacity: 0.48 },
  buttonPressed: { opacity: 0.78 },
  rowPressed: { backgroundColor: colors.tint },
  buttonLabel: typography.action,
  light: { color: colors.onGreen },
  input: { padding: spacing.md, borderRadius: radius.sm, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface, minHeight: 96, color: colors.ink, fontSize: typography.body.fontSize, textAlignVertical: 'top' },
});

type PageHeaderProps = {
  title: string;
  subtitle?: string;
  badge?: string;
  onBack?: () => void;
};

export function PageHeader({ title, subtitle, badge, onBack }: PageHeaderProps) {
  return (
    <>
      <View style={ui.top}>
        <Text style={ui.brand}>MyDoc</Text>
        {!!badge && <Text style={ui.badge}>{badge}</Text>}
      </View>
      {onBack && <Action label="‹ Назад" variant="subtle" onPress={onBack} />}
      <View style={ui.intro}>
        <Text accessibilityRole="header" style={ui.title}>{title}</Text>
        {subtitle && <Text style={ui.muted}>{subtitle}</Text>}
      </View>
    </>
  );
}

export function Page({ children, badge = 'Учебный режим', ...header }: PageHeaderProps & { children: ReactNode }) {
  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
      <PageHeader {...header} badge={badge} />
      {children}
    </ScrollView>
  );
}

export function Action({ label, variant = 'secondary', selected, disabled, onPress }: {
  label: string;
  variant?: 'primary' | 'secondary' | 'subtle';
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const primary = variant === 'primary' || selected;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [ui.button, primary && ui.primary, variant === 'subtle' && ui.subtle,
        pressed && ui.buttonPressed, disabled && ui.disabled]}
    >
      <Text style={[ui.buttonLabel, primary && ui.light]}>{label}</Text>
    </Pressable>
  );
}

export function LinkCard({ title, description, onPress }: {
  title: string;
  description: string;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={description}
      onPress={onPress} style={({ pressed }) => [ui.card, pressed && ui.rowPressed]}>
      <View style={ui.top}>
        <Text style={[ui.heading, { flex: 1 }]}>{title}</Text>
        <Text accessibilityElementsHidden importantForAccessibility="no" style={ui.buttonLabel}>›</Text>
      </View>
      <Text style={ui.muted}>{description}</Text>
    </Pressable>
  );
}
