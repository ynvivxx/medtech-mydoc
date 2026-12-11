import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DOCTORS, QUICK_LOGIN_PRESETS, type QuickLoginPreset } from '../data/clinicalData';
import { LiquidGlassSurface, SmartAvatar, StatusBadge } from '../components/ui';
import { MEDIA } from '../theme/media';
import { CARBON_THEME, FONTS, RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

export function AuthScreen({
  storageReady,
  storageError,
  onRetryStorage,
  onQuickLogin,
  onOpenCatalog,
  onOpenOnlineAvailability,
  onOpenShared,
  onOpenTestVisit,
}: {
  storageReady: boolean;
  storageError: boolean;
  onRetryStorage: () => void;
  onQuickLogin: (preset: QuickLoginPreset) => void;
  onOpenCatalog: () => void;
  onOpenOnlineAvailability: () => void;
  onOpenShared: () => void;
  onOpenTestVisit?: () => void;
}) {
  const insets = useSafeAreaInsets();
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
            <StatusBadge label="Учебный доступ" variant="info" />
          </View>
          <Text style={styles.brandSubtitle}>Единая медицинская экосистема</Text>
        </View>
      </View>

      <Text style={styles.brandSubtitle}>Для просмотра каталога вход не нужен. Клинические кабинеты здесь учебные; вход в личный кабинет MyDoc пока недоступен.</Text>

      {/* Демо-профили */}
      <Text style={styles.quickHeading}>Учебные роли на этом устройстве</Text>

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
          {onOpenTestVisit && <Pressable accessibilityRole="button" onPress={onOpenTestVisit} style={styles.sharedLink}>
            <Text style={styles.sharedLinkText}>Проверить контрольный визит MyDoc</Text>
          </Pressable>}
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
