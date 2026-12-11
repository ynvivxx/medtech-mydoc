import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Clinic } from '../../demo';
import {
  CLINIC_META,
  PRIMARY_PATIENT,
  getDoctorById,
  type ClinicId,
} from '../data/clinicalData';
import { ClinicSelectorPill, LiquidGlassSurface, SmartAvatar, StatusBadge } from '../components/ui';
import { FONTS, LIQUID_THEME, RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

export function ProfileScreen({
  role,
  clinic,
  doctorId,
  allowedClinicIds,
  sharedMode,
  onOpenClinicSwitcher,
  onOpenShared,
  onLogout,
}: {
  role: 'patient' | 'doctor';
  clinic: Clinic;
  doctorId?: string;
  allowedClinicIds?: readonly ClinicId[];
  sharedMode: boolean;
  onOpenClinicSwitcher: () => void;
  onOpenShared: () => void;
  onLogout: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [paymentMethod, setPaymentMethod] = useState<'Kaspi QR' | 'Карта •••• 4821'>('Kaspi QR');
  const [paymentSheetVisible, setPaymentSheetVisible] = useState(false);
  const [whatsappEnabled, setWhatsappEnabled] = useState(true);
  const [pushEnabled, setPushEnabled] = useState(true);

  const clinicMeta = CLINIC_META[clinic.id];
  const doctor = role === 'doctor' ? getDoctorById(doctorId) : undefined;

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Math.max(insets.top, SPACING.lg),
            paddingBottom: Math.max(insets.bottom, 16) + 92,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <Text style={styles.screenTitle}>Профиль</Text>
          <StatusBadge label="Демо-режим" variant="info" />
        </View>

        {/* Карточка пользователя */}
        <LiquidGlassSurface variant="glass" radius={22}>
          <View style={styles.profileInner}>
            <SmartAvatar
              size={56}
              source={role === 'doctor' && doctor ? doctor.photoUri : undefined}
              name={role === 'doctor' && doctor ? doctor.fullName : PRIMARY_PATIENT.fullName}
            />
            <View style={styles.profileInfo}>
              <Text style={styles.profileName}>
                {role === 'doctor' && doctor ? doctor.fullName : PRIMARY_PATIENT.fullName}
              </Text>
              <Text style={styles.profileMeta}>
                {role === 'doctor' && doctor
                  ? `${doctor.specialty} · ${doctor.cabinet}`
                  : `ИИН ${PRIMARY_PATIENT.iin} · ${PRIMARY_PATIENT.phone}`}
              </Text>
              {role === 'patient' && (
                <Text style={styles.profileExtra}>
                  Группа крови: {PRIMARY_PATIENT.bloodType}
                </Text>
              )}
            </View>
          </View>
        </LiquidGlassSurface>

        {/* Активная клиника */}
        <LiquidGlassSurface variant="glass" radius={20}>
          <View style={styles.sectionInner}>
            <Text style={styles.sectionLabel}>Активная клиника</Text>
            <View style={styles.clinicRow}>
              <View style={styles.clinicText}>
                <Text style={styles.clinicTitle}>
                  {clinicMeta.name} · {clinicMeta.branch}
                </Text>
                <Text style={styles.clinicAddress}>{clinicMeta.address}</Text>
              </View>
              <ClinicSelectorPill clinicName="Сменить" onPress={onOpenClinicSwitcher} />
            </View>
          </View>
        </LiquidGlassSurface>

        {/* Права доступа врача по клиникам */}
        {role === 'doctor' && (
          <LiquidGlassSurface variant="glass" radius={20}>
            <View style={styles.sectionInner}>
              <Text style={styles.sectionLabel}>Права доступа в МИС MyDoc</Text>
              {(['north', 'city'] as const).map((id, idx) => {
                const meta = CLINIC_META[id];
                const allowed = !allowedClinicIds || allowedClinicIds.includes(id);
                return (
                  <View key={id} style={[styles.accessRow, idx > 0 && styles.rowBorder]}>
                    <View style={styles.accessInfo}>
                      <Text style={styles.rowTitle}>{meta.name}</Text>
                      <Text style={styles.rowSub}>{meta.branch}</Text>
                    </View>
                    <StatusBadge
                      label={allowed ? 'Доступ разрешён' : 'Нет доступа'}
                      variant={allowed ? 'success' : 'danger'}
                    />
                  </View>
                );
              })}
            </View>
          </LiquidGlassSurface>
        )}

        {/* Настройки и сервисы */}
        <LiquidGlassSurface variant="glass" radius={20}>
          <View style={styles.sectionInner}>
            <Text style={styles.sectionLabel}>Настройки и сервисы</Text>

            {role === 'patient' && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setPaymentSheetVisible(true)}
                style={styles.settingRow}
              >
                <View style={styles.settingIcon}>
                  <Ionicons name="wallet-outline" size={18} color={LIQUID_THEME.accentPrimary} />
                </View>
                <View style={styles.settingInfo}>
                  <Text style={styles.rowTitle}>Способ оплаты</Text>
                  <Text style={styles.rowSub}>{paymentMethod} · Kaspi / WebKassa</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={LIQUID_THEME.textMuted} />
              </Pressable>
            )}

            <View style={[styles.settingRow, role === 'patient' && styles.rowBorder]}>
              <View style={styles.settingIcon}>
                <Ionicons name="logo-whatsapp" size={18} color={LIQUID_THEME.successText} />
              </View>
              <View style={styles.settingInfo}>
                <Text style={styles.rowTitle}>Уведомления в WhatsApp</Text>
                <Text style={styles.rowSub}>Напоминания о визите и готовности</Text>
              </View>
              <Switch
                value={whatsappEnabled}
                onValueChange={setWhatsappEnabled}
                trackColor={{ false: LIQUID_THEME.bgSurfaceElevated, true: LIQUID_THEME.accentPrimary }}
                thumbColor={LIQUID_THEME.textPrimary}
              />
            </View>

            <View style={[styles.settingRow, styles.rowBorder]}>
              <View style={styles.settingIcon}>
                <Ionicons name="notifications-outline" size={18} color={LIQUID_THEME.accentPrimary} />
              </View>
              <View style={styles.settingInfo}>
                <Text style={styles.rowTitle}>Push-уведомления</Text>
                <Text style={styles.rowSub}>Статус приёмов и протоколов</Text>
              </View>
              <Switch
                value={pushEnabled}
                onValueChange={setPushEnabled}
                trackColor={{ false: LIQUID_THEME.bgSurfaceElevated, true: LIQUID_THEME.accentPrimary }}
                thumbColor={LIQUID_THEME.textPrimary}
              />
            </View>

            {!sharedMode && (
              <Pressable
                accessibilityRole="button"
                onPress={onOpenShared}
                style={[styles.settingRow, styles.rowBorder]}
              >
                <View style={styles.settingIcon}>
                  <Ionicons name="sync-outline" size={18} color={LIQUID_THEME.accentPrimary} />
                </View>
                <View style={styles.settingInfo}>
                  <Text style={styles.rowTitle}>Совместная проверка</Text>
                  <Text style={styles.rowSub}>Подключение второго устройства по коду</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={LIQUID_THEME.textMuted} />
              </Pressable>
            )}
          </View>
        </LiquidGlassSurface>

        <LiquidGlassSurface
          variant="glass"
          radius={14}
          accessibilityRole="button"
          accessibilityLabel="Выйти"
          onPress={onLogout}
        >
          <View style={styles.logoutInner}>
            <Ionicons name="log-out-outline" size={18} color={LIQUID_THEME.dangerText} />
            <Text style={styles.logoutText}>Выйти из аккаунта</Text>
          </View>
        </LiquidGlassSurface>
      </ScrollView>

      {/* Выбор способа оплаты */}
      <Modal
        visible={paymentSheetVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setPaymentSheetVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={styles.modalDismiss} onPress={() => setPaymentSheetVisible(false)} />
          <LiquidGlassSurface
            variant="glass"
            radius={28}
            style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, SPACING.xl) }]}
          >
            <View style={styles.sheetInner}>
              <View style={styles.handle} />
              <Text style={styles.sheetTitle}>Способ оплаты</Text>
              {(['Kaspi QR', 'Карта •••• 4821'] as const).map((method) => {
                const selected = paymentMethod === method;
                return (
                  <LiquidGlassSurface
                    key={method}
                    variant={selected ? 'accent' : 'glass'}
                    radius={16}
                    accessibilityRole="button"
                    onPress={() => {
                      setPaymentMethod(method);
                      setPaymentSheetVisible(false);
                    }}
                  >
                    <View style={styles.paymentInner}>
                      <Ionicons
                        name={method === 'Kaspi QR' ? 'qr-code-outline' : 'card-outline'}
                        size={20}
                        color={selected ? LIQUID_THEME.bgVoid : LIQUID_THEME.textPrimary}
                      />
                      <Text style={[styles.paymentTitle, selected && styles.paymentTitleActive]}>{method}</Text>
                      {selected && (
                        <Ionicons name="checkmark-circle" size={20} color={LIQUID_THEME.bgVoid} />
                      )}
                    </View>
                  </LiquidGlassSurface>
                );
              })}
            </View>
          </LiquidGlassSurface>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: SPACING.lg,
    gap: SPACING.lg,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  screenTitle: {
    ...TYPOGRAPHY.heroTitle,
  },
  profileInner: {
    padding: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  profileInfo: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  profileName: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 17,
  },
  profileMeta: {
    ...TYPOGRAPHY.caption,
    color: LIQUID_THEME.textSecondary,
  },
  profileExtra: {
    ...TYPOGRAPHY.caption,
    color: LIQUID_THEME.accentPrimary,
  },
  sectionInner: {
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  sectionLabel: {
    ...TYPOGRAPHY.micro,
    color: LIQUID_THEME.textMuted,
    textTransform: 'uppercase',
  },
  clinicRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  clinicText: {
    flex: 1,
    gap: 2,
  },
  clinicTitle: {
    ...TYPOGRAPHY.cardTitle,
  },
  clinicAddress: {
    ...TYPOGRAPHY.caption,
    color: LIQUID_THEME.textSecondary,
  },
  accessRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    gap: SPACING.sm,
  },
  accessInfo: {
    flex: 1,
    gap: 2,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: 10,
  },
  rowBorder: {
    borderTopWidth: 1,
    borderTopColor: LIQUID_THEME.hairlineDivider,
  },
  settingIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: LIQUID_THEME.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingInfo: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    ...TYPOGRAPHY.cardTitle,
  },
  rowSub: {
    ...TYPOGRAPHY.caption,
    color: LIQUID_THEME.textSecondary,
  },
  logoutInner: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  logoutText: {
    fontFamily: FONTS.semibold,
    fontSize: 15,
    fontWeight: '600',
    color: LIQUID_THEME.dangerText,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 7, 14, 0.72)',
    justifyContent: 'flex-end',
  },
  modalDismiss: {
    flex: 1,
  },
  sheet: {
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  sheetInner: {
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: LIQUID_THEME.rimSideSoft,
    alignSelf: 'center',
  },
  sheetTitle: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 18,
  },
  paymentInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: 14,
  },
  paymentTitle: {
    flex: 1,
    ...TYPOGRAPHY.cardTitle,
  },
  paymentTitleActive: {
    color: LIQUID_THEME.bgVoid,
  },
});
