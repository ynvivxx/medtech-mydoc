import { useEffect, useRef } from 'react';
import type { ComponentProps, ComponentRef, ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, spacing, typography } from './theme';

export const ui = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingTop: spacing.lg, paddingBottom: spacing.xxl, paddingHorizontal: spacing.lg, gap: spacing.lg,
    width: '100%', maxWidth: 560, alignSelf: 'center',
  },
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  inline: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  brand: typography.brand,
  brandMark: { width: 32, height: 32, borderRadius: radius.sm, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center' },
  badge: { ...typography.caption, backgroundColor: colors.tint, paddingHorizontal: spacing.base, paddingVertical: spacing.xs, borderRadius: radius.pill },
  intro: { gap: spacing.xs },
  title: typography.title,
  heading: typography.heading,
  body: typography.body,
  muted: typography.muted,
  caption: typography.caption,
  card: { padding: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.surface, gap: spacing.sm },
  link: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: spacing.base },
  linkText: { flex: 1, minWidth: 0, gap: spacing.xs },
  symbol: { width: 42, height: 42, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tint },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  button: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.base, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  primary: { backgroundColor: colors.green, borderColor: colors.green },
  subtle: { backgroundColor: 'transparent', borderColor: 'transparent', paddingHorizontal: 0, alignSelf: 'flex-start' },
  disabled: { opacity: 0.48 },
  buttonPressed: { opacity: 0.78 },
  rowPressed: { backgroundColor: colors.tint },
  buttonLabel: { ...typography.action, flexShrink: 1, textAlign: 'center' },
  light: { color: colors.onGreen },
  input: { padding: spacing.md, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, minHeight: 48, color: colors.ink, fontSize: typography.body.fontSize },
  multiline: { minHeight: 112, textAlignVertical: 'top' },
});

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Icon({ name, size = 20, color = colors.green }: { name: IconName; size?: number; color?: string }) {
  return <Ionicons name={name} size={size} color={color} accessible={false}
    aria-hidden accessibilityElementsHidden importantForAccessibility="no" />;
}

export function Symbol({ name }: { name: IconName }) {
  return <View style={ui.symbol}><Icon name={name} /></View>;
}

type PageHeaderProps = {
  title: string;
  subtitle?: string;
  badge?: string;
  onBack?: () => void;
};

export function PageHeader({ title, subtitle, badge, onBack }: PageHeaderProps) {
  const heading = useRef<ComponentRef<typeof Text>>(null);
  const webFocusProps = Platform.OS === 'web' ? { tabIndex: -1 } : {};

  useEffect(() => {
    if (Platform.OS === 'web') heading.current?.focus();
  }, [title, subtitle]);

  return (
    <>
      <View style={ui.top}>
        <View style={ui.inline}>
          <View style={ui.brandMark}><Icon name="pulse" color={colors.onGreen} /></View>
          <Text style={ui.brand}>MyDoc</Text>
        </View>
        {!!badge && <Text style={ui.badge}>{badge}</Text>}
      </View>
      {onBack && <Action label="Назад" icon="arrow-back" variant="subtle" onPress={onBack} />}
      <View style={ui.intro}>
        <Text ref={heading} {...webFocusProps} accessibilityRole="header" style={ui.title}>{title}</Text>
        {subtitle && <Text style={ui.muted}>{subtitle}</Text>}
      </View>
    </>
  );
}

export function Page({ children, badge = 'Учебный режим', bottomTabs, ...header }: PageHeaderProps & { children: ReactNode; bottomTabs?: boolean }) {
  const insets = useSafeAreaInsets();
  const bottomPad = bottomTabs ? Math.max(insets.bottom, 12) + 96 : Math.max(insets.bottom, spacing.xxl);
  return (
    <ScrollView style={ui.screen} contentContainerStyle={[ui.content, { paddingBottom: bottomPad }]}
      keyboardShouldPersistTaps="handled">
      <PageHeader {...header} badge={badge} />
      {children}
    </ScrollView>
  );
}

export function Action({ label, icon, variant = 'secondary', selected, disabled, onPress }: {
  label: string;
  icon?: IconName;
  variant?: 'primary' | 'secondary' | 'subtle';
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const primary = variant === 'primary' || selected;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [ui.button, primary && ui.primary, variant === 'subtle' && ui.subtle,
        pressed && ui.buttonPressed, disabled && ui.disabled]}
    >
      {icon && <Icon name={icon} color={primary ? colors.onGreen : colors.green} />}
      <Text style={[ui.buttonLabel, primary && ui.light]}>{label}</Text>
    </Pressable>
  );
}

export function LinkCard({ title, description, icon, onPress }: {
  title: string;
  description: string;
  icon?: IconName;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={description}
      onPress={onPress} style={({ pressed }) => [ui.card, ui.link, pressed && ui.rowPressed]}>
      {icon && <Symbol name={icon} />}
      <View style={ui.linkText}>
        <Text style={ui.heading}>{title}</Text>
        <Text style={ui.muted}>{description}</Text>
      </View>
      <Icon name="chevron-forward" size={16} color={colors.muted} />
    </Pressable>
  );
}
