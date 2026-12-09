import type { ReactNode } from 'react';
import { Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';

export const colors = {
  background: '#F1F6F4',
  surface: '#FFFFFF',
  ink: '#102D28',
  muted: '#49615A',
  green: '#135A4A',
  tint: '#E0EFE9',
  border: '#CFDFD9',
};

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingTop: Math.max(58, (StatusBar.currentHeight ?? 0) + 14), paddingBottom: 48, paddingHorizontal: 24, gap: 18, width: '100%', maxWidth: 560, alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  brand: { fontSize: 23, fontWeight: '800', color: colors.green },
  badge: { fontSize: 13, color: colors.green, backgroundColor: colors.tint, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20 },
  intro: { paddingTop: 6, gap: 8 },
  title: { fontSize: 34, lineHeight: 40, fontWeight: '800', color: colors.ink },
  heading: { fontSize: 21, lineHeight: 27, fontWeight: '700', color: colors.ink },
  body: { fontSize: 16, lineHeight: 23, color: colors.ink },
  muted: { fontSize: 15, lineHeight: 21, color: colors.muted },
  card: { padding: 18, borderWidth: 1, borderColor: colors.border, borderRadius: 20, backgroundColor: colors.surface, gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  button: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  primary: { backgroundColor: colors.green, borderColor: colors.green },
  subtle: { backgroundColor: 'transparent', borderColor: 'transparent', paddingHorizontal: 0, alignSelf: 'flex-start' },
  disabled: { opacity: 0.48 },
  buttonLabel: { fontSize: 16, fontWeight: '700', color: colors.green },
  light: { color: colors.surface },
  input: { padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, minHeight: 96, color: colors.ink, fontSize: 16, textAlignVertical: 'top' },
});

export function Page({ title, subtitle, onBack, children }: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  children: ReactNode;
}) {
  return (
    <ScrollView style={ui.screen} contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
      <View style={ui.top}>
        <Text style={ui.brand}>MyDoc</Text>
        <Text style={ui.badge}>Учебный режим</Text>
      </View>
      {onBack && <Action label="‹ Назад" variant="subtle" onPress={onBack} />}
      <View style={ui.intro}>
        <Text accessibilityRole="header" style={ui.title}>{title}</Text>
        {subtitle && <Text style={ui.muted}>{subtitle}</Text>}
      </View>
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
      style={[ui.button, primary && ui.primary, variant === 'subtle' && ui.subtle, disabled && ui.disabled]}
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
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={description} onPress={onPress} style={ui.card}>
      <View style={ui.top}>
        <Text style={[ui.heading, { flex: 1 }]}>{title}</Text>
        <Text accessibilityElementsHidden importantForAccessibility="no" style={ui.buttonLabel}>›</Text>
      </View>
      <Text style={ui.muted}>{description}</Text>
    </Pressable>
  );
}
