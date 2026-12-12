import { useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DOCTORS, QUICK_LOGIN_PRESETS, type QuickLoginPreset } from '../data/clinicalData';
import { LiquidGlassSurface, SmartAvatar, StatusBadge } from '../components/ui';
import { readVisit, TestVisitError, type TestVisitSession } from '../../test-visit';
import { Action, Icon, ui } from '../../ui';
import { MEDIA } from '../theme/media';
import { CARBON_THEME, FONTS, RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

const signInArt = require('../../assets/images/mydoc-sign-in.webp');

export function AuthScreen({
  storageReady,
  storageError,
  onRetryStorage,
  onQuickLogin,
  onOpenCatalog,
  onOpenOnlineAvailability,
  onOpenShared,
  onMyDocLogin,
}: {
  storageReady: boolean;
  storageError: boolean;
  onRetryStorage: () => void;
  onQuickLogin: (preset: QuickLoginPreset) => void;
  onOpenCatalog: () => void;
  onOpenOnlineAvailability: () => void;
  onOpenShared: () => void;
  onMyDocLogin?: (session: TestVisitSession) => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const artHeight = height < 470 || fontScale > 1.45 ? 0 : width < 360 || height < 660 ? 80 : 126;
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; connection?: boolean }>();
  const [showTraining, setShowTraining] = useState(false);
  const locked = useRef(false);

  async function signIn() {
    if (!onMyDocLogin || locked.current) return;
    const access = code.trim();
    if (!/^[A-Za-z0-9_-]{43}$/.test(access)) {
      setError({ message: 'Код не подходит. Проверьте его и попробуйте ещё раз.' });
      return;
    }
    locked.current = true;
    setPending(true);
    setError(undefined);
    try {
      const receipt = await readVisit(access);
      onMyDocLogin({ code: access, receipt });
    } catch (failure) {
      setError(failure instanceof TestVisitError ? { message: failure.message, connection: failure.reason === 'server' } :
        { message: 'Не удалось подключиться. Проверьте интернет и повторите.', connection: true });
    } finally {
      locked.current = false;
      setPending(false);
    }
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: Math.max(insets.top, SPACING.xxl),
          paddingBottom: Math.max(insets.bottom, SPACING.xxl),
        },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      {/* Логотип */}
      <View style={styles.brandRow}>
        <LiquidGlassSurface variant="accent" radius={14} style={styles.logoBox}>
          <View style={styles.logoInner}>
            <Ionicons name="pulse" size={24} color={CARBON_THEME.accentTextOnWhite} />
          </View>
        </LiquidGlassSurface>
        <View style={styles.brandTextCol}>
          <Text style={styles.brandTitle}>MyDoc</Text>
        </View>
      </View>
      {artHeight > 0 && <Image source={signInArt} resizeMode="cover" accessible={false} aria-hidden
        style={[styles.heroArt, { height: artHeight }]} />}
      <Text accessibilityRole="header" style={styles.loginTitle}>Вход в MyDoc</Text>
      <Text style={styles.brandSubtitle}>Запись на приём, визиты и медкарта клиники.</Text>
      <TextInput accessibilityLabel="Код доступа" placeholder="Код доступа" secureTextEntry
        placeholderTextColor={CARBON_THEME.textSecondary} autoCapitalize="none" autoCorrect={false}
        editable={!!onMyDocLogin && !pending} value={code} style={ui.input}
        onChangeText={(value) => { setCode(value); setError(undefined); }} onSubmitEditing={() => void signIn()} />
      <Action label={pending ? 'Входим…' : 'Войти'} variant="primary"
        disabled={!onMyDocLogin || pending || !code.trim()} onPress={() => void signIn()} />
      {pending && <ActivityIndicator accessibilityLabel="Проверяем код доступа" color={CARBON_THEME.textPrimary} />}
      {error && <View style={styles.errorBox}>
        <Icon name={error.connection ? 'cloud-offline-outline' : 'alert-circle-outline'}
          size={19} color={CARBON_THEME.statusDangerText} />
        <Text accessibilityRole="alert" style={styles.errorText}>{error.message}</Text>
      </View>}
      <Text style={styles.brandSubtitle}>{onMyDocLogin
        ? 'Тестовый доступ. Используйте код пациента или врача.'
        : 'В этой сборке вход в MyDoc недоступен.'}</Text>
      <Action label="Посмотреть клиники и услуги" variant="subtle" disabled={pending} onPress={onOpenCatalog} />
      <Action label="Найти время приёма" variant="subtle" disabled={pending} onPress={onOpenOnlineAvailability} />
      <Action label="Учебный режим" variant="subtle" disabled={pending}
        onPress={() => setShowTraining((visible) => !visible)} />

      {/* Вторичный режим: Учебный режим с вымышленными данными */}
      {showTraining && <View style={styles.secondarySection}>
        <View style={styles.brandTitleRow}>
          <Text style={styles.quickHeading}>Учебный режим · вымышленные данные</Text>
          <StatusBadge label="Локальный макет" variant="warning" />
        </View>
        <Text style={styles.brandSubtitle}>
          Автономный режим с вымышленными пациентами и визитами. Не подключён к MyDoc.
        </Text>

        {storageError && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>Не удалось загрузить локальные записи.</Text>
            <Pressable onPress={onRetryStorage}>
              <Text style={styles.retryLink}>Повторить</Text>
            </Pressable>
          </View>
        )}

        <View style={styles.presets}>
          {QUICK_LOGIN_PRESETS.map((preset) => {
            const doc = preset.doctorId ? DOCTORS.find((d) => d.id === preset.doctorId) : undefined;
            const imgSource = doc ? doc.photoUri : MEDIA.patients.azamat;
            return (
              <LiquidGlassSurface
                key={preset.id}
                variant="glass"
                radius={16}
                accessibilityRole="button"
                accessibilityLabel={preset.title}
                disabled={!storageReady}
                onPress={() => onQuickLogin(preset)}
              >
                <View style={styles.presetInner}>
                  <SmartAvatar size={36} source={imgSource} name={preset.title} />
                  <View style={styles.presetBody}>
                    <Text style={styles.presetTitle} numberOfLines={1}>
                      {preset.title}
                    </Text>
                    <Text style={styles.presetSub} numberOfLines={1}>
                      {preset.subtitle}
                    </Text>
                  </View>
                  <StatusBadge
                    label={preset.badge}
                    variant={preset.allowedClinics.length === 1 ? 'warning' : 'success'}
                  />
                </View>
              </LiquidGlassSurface>
            );
          })}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Совместная проверка по коду"
          onPress={onOpenShared}
          style={styles.sharedLink}
        >
          <Ionicons name="sync-outline" size={15} color={CARBON_THEME.textSecondary} />
          <Text style={styles.sharedLinkText}>Совместная проверка по коду (учебная БД)</Text>
        </Pressable>
      </View>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  content: {
    paddingHorizontal: SPACING.lg,
    gap: SPACING.lg,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  heroArt: {
    width: '100%',
    borderRadius: RADIUS.lg,
    backgroundColor: CARBON_THEME.bgCanvas,
  },
  logoBox: {
    width: 44,
    height: 44,
  },
  logoInner: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTextCol: {
    flex: 1,
    gap: 2,
  },
  brandTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  brandTitle: {
    ...TYPOGRAPHY.heroTitle,
    fontSize: 22,
  },
  brandSubtitle: {
    ...TYPOGRAPHY.caption,
    color: CARBON_THEME.textSecondary,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: CARBON_THEME.statusDangerBg,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
  },
  errorText: {
    ...TYPOGRAPHY.caption,
    color: CARBON_THEME.statusDangerText,
    flex: 1,
  },
  retryLink: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    color: CARBON_THEME.statusDangerText,
  },
  quickHeading: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 15,
  },
  secondarySection: {
    gap: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: CARBON_THEME.divider,
  },
  presets: {
    gap: SPACING.sm,
  },
  presetInner: {
    height: 60,
    paddingHorizontal: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  presetBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  presetTitle: {
    fontFamily: FONTS.semibold,
    fontSize: 14,
    fontWeight: '600',
    color: CARBON_THEME.textPrimary,
  },
  presetSub: {
    ...TYPOGRAPHY.caption,
    color: CARBON_THEME.textSecondary,
  },
  loginTitle: {
    ...TYPOGRAPHY.heroTitle,
    marginTop: SPACING.md,
  },
  sharedLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 2,
  },
  sharedLinkText: {
    ...TYPOGRAPHY.caption,
    color: CARBON_THEME.textSecondary,
  },
});
