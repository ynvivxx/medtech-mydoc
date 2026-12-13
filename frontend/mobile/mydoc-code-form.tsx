import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { readVisit, TestVisitError, type TestVisitSession } from './test-visit';
import { Action, Icon, ui } from './ui';
import { CARBON_THEME, RADIUS, SPACING, TYPOGRAPHY } from './src/theme/tokens';

export function MyDocCodeForm({ onLogin, booking = false, onPendingChange }: {
  onLogin?: (session: TestVisitSession) => void;
  booking?: boolean;
  onPendingChange?: (pending: boolean) => void;
}) {
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; connection?: boolean }>();
  const request = useRef<AbortController>(undefined);

  useEffect(() => () => request.current?.abort(), []);

  async function signIn() {
    if (!onLogin || request.current) return;
    const access = code.trim();
    if (!/^[A-Za-z0-9_-]{43}$/.test(access)) {
      setError({ message: 'Код не подходит. Проверьте его и попробуйте ещё раз.' });
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    onPendingChange?.(true);
    setError(undefined);
    try {
      const receipt = await readVisit(access, undefined, undefined, controller.signal);
      if (controller.signal.aborted) return;
      if (booking && (receipt.role !== 'patient' || !receipt.booking)) {
        setError({ message: 'Этот код не даёт доступа к отправке записи. Нужен отдельный код записи пациента.' });
        return;
      }
      onLogin({ code: access, receipt });
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof TestVisitError ? { message: failure.message, connection: failure.reason === 'server' } :
          { message: 'Не удалось подключиться. Проверьте интернет и повторите.', connection: true });
      }
    } finally {
      request.current = undefined;
      if (!controller.signal.aborted) {
        setPending(false);
        onPendingChange?.(false);
      }
    }
  }

  const label = booking ? 'Код записи пациента' : 'Код доступа';
  return <>
    <TextInput accessibilityLabel={label} placeholder={label} secureTextEntry
      placeholderTextColor={CARBON_THEME.textSecondary} autoCapitalize="none" autoCorrect={false}
      editable={!!onLogin && !pending} value={code} style={ui.input}
      onChangeText={(value) => { setCode(value); setError(undefined); }} onSubmitEditing={() => void signIn()} />
    <Action label={pending ? (booking ? 'Проверяем код…' : 'Входим…') : booking ? 'Проверить код записи' : 'Войти'} variant="primary"
      disabled={!onLogin || pending || !code.trim()} onPress={() => void signIn()} />
    {pending && <ActivityIndicator accessibilityLabel="Проверяем код доступа" color={CARBON_THEME.textPrimary} />}
    {error && <View style={styles.errorBox}>
      <Icon name={error.connection ? 'cloud-offline-outline' : 'alert-circle-outline'}
        size={19} color={CARBON_THEME.statusDangerText} />
      <Text accessibilityRole="alert" style={styles.errorText}>
        {error.message}
      </Text>
    </View>}
  </>;
}

const styles = StyleSheet.create({
  errorBox: {
    flexDirection: 'row', alignItems: 'center', gap: SPACING.sm,
    backgroundColor: CARBON_THEME.statusDangerBg, borderRadius: RADIUS.md, padding: SPACING.md,
  },
  errorText: { ...TYPOGRAPHY.caption, color: CARBON_THEME.statusDangerText, flex: 1 },
});
