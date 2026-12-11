import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DOCTORS, QUICK_LOGIN_PRESETS, type QuickLoginPreset } from '../data/clinicalData';
import { AnimatedSegment, LiquidGlassSurface, SmartAvatar, StatusBadge } from '../components/ui';
import { MEDIA } from '../theme/media';
import { CARBON_THEME, FONTS, RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

function formatKzPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  const local = digits.startsWith('7') || digits.startsWith('8') ? digits.slice(1, 11) : digits.slice(0, 10);
  if (!local.length) return '';
  let out = '+7';
  if (local.length > 0) out += ' (' + local.slice(0, 3);
  if (local.length >= 3) out += ') ';
  if (local.length > 3) out += local.slice(3, 6);
  if (local.length > 6) out += '-' + local.slice(6, 8);
  if (local.length > 8) out += '-' + local.slice(8, 10);
  return out;
}

export function AuthScreen({
  storageReady,
  storageError,
  onRetryStorage,
  onQuickLogin,
  onOpenCatalog,
  onOpenOnlineAvailability,
  onOpenShared,
}: {
  storageReady: boolean;
  storageError: boolean;
  onRetryStorage: () => void;
  onQuickLogin: (preset: QuickLoginPreset) => void;
  onOpenCatalog: () => void;
  onOpenOnlineAvailability: () => void;
  onOpenShared: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [role, setRole] = useState<'patient' | 'doctor'>('patient');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [whatsappMode, setWhatsappMode] = useState(false);
  const [whatsappCode, setWhatsappCode] = useState('');
  const [error, setError] = useState('');

  function handleSignIn() {
    if (!storageReady) {
      setError('Локальное хранилище ещё загружается. Повторите через секунду.');
      return;
    }
    const cleanDigits = phone.replace(/\D/g, '');
    if (cleanDigits.length < 11) {
      setError('Введите номер телефона в формате +7 (701) 000-00-00.');
      return;
    }
    if (whatsappMode) {
      if (whatsappCode.trim().length < 4) {
        setError('Введите 4-значный код из WhatsApp.');
        return;
      }
    } else if (password.trim().length < 4) {
      setError('Введите пароль (минимум 4 символа) или выберите профиль ниже.');
      return;
    }
    setError('');
    const preset = role === 'patient' ? QUICK_LOGIN_PRESETS[0] : QUICK_LOGIN_PRESETS[1];
    onQuickLogin(preset);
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
          <View style={styles.brandTitleRow}>
            <Text style={styles.brandTitle}>MyDoc</Text>
            <StatusBadge label="v1.1 API" variant="info" />
          </View>
          <Text style={styles.brandSubtitle}>Единая медицинская экосистема</Text>
        </View>
      </View>

      {/* Переключатель ролей */}
      <AnimatedSegment
        options={[
          { key: 'patient', label: 'Я пациент' },
          { key: 'doctor', label: 'Я врач' },
        ]}
        value={role}
        onChange={(next) => {
          setRole(next);
          if (next === 'patient') setWhatsappMode(false);
          setError('');
        }}
      />

      {/* Форма входа */}
      <LiquidGlassSurface variant="glass" radius={20}>
        <View style={styles.formInner}>
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Номер телефона</Text>
            <TextInput
              accessibilityLabel="Номер телефона"
              placeholder="+7 (701) 000-00-00"
              placeholderTextColor={CARBON_THEME.textMuted}
              keyboardType="phone-pad"
              value={phone}
              onChangeText={(value) => {
                setPhone(formatKzPhone(value));
                setError('');
              }}
              style={styles.input}
            />
          </View>

          {whatsappMode && role === 'doctor' ? (
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Одноразовый код WhatsApp</Text>
              <TextInput
                accessibilityLabel="Одноразовый код WhatsApp"
                placeholder="Введите 4 цифры"
                placeholderTextColor={CARBON_THEME.textMuted}
                keyboardType="number-pad"
                maxLength={6}
                value={whatsappCode}
                onChangeText={(v) => {
                  setWhatsappCode(v);
                  setError('');
                }}
                style={styles.input}
              />
            </View>
          ) : (
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Пароль</Text>
              <TextInput
                accessibilityLabel="Пароль"
                placeholder="Введите пароль"
                placeholderTextColor={CARBON_THEME.textMuted}
                secureTextEntry
                value={password}
                onChangeText={(v) => {
                  setPassword(v);
                  setError('');
                }}
                style={styles.input}
              />
            </View>
          )}

          {!!error && (
            <View style={styles.errorBox} accessibilityRole="alert">
              <Ionicons name="alert-circle-outline" size={16} color={CARBON_THEME.statusDangerText} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <LiquidGlassSurface
            variant="accent"
            radius={12}
            accessibilityRole="button"
            accessibilityLabel="Войти"
            onPress={handleSignIn}
          >
            <View style={styles.primaryBtnInner}>
              <Text style={styles.primaryBtnText}>Войти</Text>
            </View>
          </LiquidGlassSurface>

          {role === 'doctor' && (
            <LiquidGlassSurface
              variant="glass"
              radius={12}
              accessibilityRole="button"
              onPress={() => {
                setWhatsappMode((prev) => !prev);
                setError('');
              }}
            >
              <View style={styles.whatsappInner}>
                <Ionicons name="logo-whatsapp" size={18} color={CARBON_THEME.textPrimary} />
                <Text style={styles.whatsappText}>
                  {whatsappMode ? 'Войти по паролю' : 'Войти по одноразовому коду WhatsApp'}
                </Text>
              </View>
            </LiquidGlassSurface>
          )}
        </View>
      </LiquidGlassSurface>

      {/* Демо-профили */}
      <Text style={styles.quickHeading}>Демо-профили для проверки</Text>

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

      {/* Онлайн-справочник MyDoc */}
      <LiquidGlassSurface variant="glass" radius={20}>
        <View style={styles.liveCatalogInner}>
          <View style={styles.liveCatalogHeader}>
            <Ionicons name="globe-outline" size={18} color={CARBON_THEME.textPrimary} />
            <Text style={styles.liveCatalogTitle}>Онлайн-справочник клиник MyDoc</Text>
          </View>
          <View style={styles.liveCatalogActions}>
            <View style={{ flex: 1 }}>
              <LiquidGlassSurface
                variant="accent"
                radius={12}
                accessibilityRole="button"
                accessibilityLabel="Найти время приёма"
                onPress={onOpenOnlineAvailability}
              >
                <View style={styles.liveBtnInner}>
                  <Ionicons name="calendar-outline" size={16} color={CARBON_THEME.accentTextOnWhite} />
                  <Text style={styles.liveBtnDarkText}>Найти время приёма</Text>
                </View>
              </LiquidGlassSurface>
            </View>
            <View style={{ flex: 1 }}>
              <LiquidGlassSurface
                variant="glass"
                radius={12}
                accessibilityRole="button"
                accessibilityLabel="Открыть каталог услуг"
                onPress={onOpenCatalog}
              >
                <View style={styles.liveBtnInner}>
                  <Ionicons name="medical-outline" size={16} color={CARBON_THEME.textPrimary} />
                  <Text style={styles.liveBtnLightText}>Каталог услуг</Text>
                </View>
              </LiquidGlassSurface>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Совместная проверка по коду"
            onPress={onOpenShared}
            style={styles.sharedLink}
          >
            <Ionicons name="sync-outline" size={15} color={CARBON_THEME.textSecondary} />
            <Text style={styles.sharedLinkText}>Совместная проверка по коду</Text>
          </Pressable>
        </View>
      </LiquidGlassSurface>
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
  formInner: {
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    ...TYPOGRAPHY.caption,
    color: CARBON_THEME.textSecondary,
  },
  input: {
    fontFamily: FONTS.regular,
    height: 48,
    borderRadius: RADIUS.md,
    backgroundColor: CARBON_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: CARBON_THEME.rimBorder,
    paddingHorizontal: SPACING.md,
    fontSize: 14,
    color: CARBON_THEME.textPrimary,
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
  primaryBtnInner: {
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontFamily: FONTS.semibold,
    fontSize: 15,
    fontWeight: '600',
    color: CARBON_THEME.accentTextOnWhite,
  },
  whatsappInner: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  whatsappText: {
    fontFamily: FONTS.semibold,
    fontSize: 13,
    fontWeight: '600',
    color: CARBON_THEME.textPrimary,
  },
  quickHeading: {
    ...TYPOGRAPHY.sectionTitle,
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
  liveCatalogInner: {
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  liveCatalogHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  liveCatalogTitle: {
    ...TYPOGRAPHY.cardTitle,
  },
  liveCatalogActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  liveBtnInner: {
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SPACING.sm,
  },
  liveBtnDarkText: {
    fontFamily: FONTS.semibold,
    fontSize: 12,
    fontWeight: '600',
    color: CARBON_THEME.accentTextOnWhite,
  },
  liveBtnLightText: {
    fontFamily: FONTS.semibold,
    fontSize: 12,
    fontWeight: '600',
    color: CARBON_THEME.textPrimary,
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
