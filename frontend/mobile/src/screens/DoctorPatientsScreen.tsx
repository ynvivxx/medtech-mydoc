import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatShortDemoDay, visitProtocol, type Clinic, type Visit } from '../../demo';
import {
  CLINIC_META,
  CLINIC_PATIENTS,
  PRIMARY_PATIENT,
  getServiceById,
  type PatientProfile,
} from '../data/clinicalData';
import { ClinicSelectorPill, LiquidGlassSurface, SmartAvatar, StatusBadge } from '../components/ui';
import { FONTS, LIQUID_THEME, RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

export function DoctorPatientsScreen({
  clinic,
  visits,
  onOpenClinicSwitcher,
  onOpenVisit,
  onOpenRecords,
}: {
  clinic: Clinic;
  visits: readonly Visit[];
  onOpenClinicSwitcher: () => void;
  onOpenVisit: (id: string) => void;
  onOpenRecords: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<PatientProfile | null>(null);
  const clinicMeta = CLINIC_META[clinic.id];

  const normalized = query.trim().toLowerCase();
  const visiblePatient = selectedPatient?.clinicIds.includes(clinic.id) ? selectedPatient : null;
  const filtered = CLINIC_PATIENTS.filter(
    (p) => p.clinicIds.includes(clinic.id) && (
      !normalized ||
      p.fullName.toLowerCase().includes(normalized) ||
      p.iin.toLowerCase().includes(normalized)),
  );

  return (
    <View style={styles.container}>
      <LiquidGlassSurface
        variant="glass"
        radius={24}
        style={[styles.topBar, { paddingTop: Math.max(insets.top, SPACING.md) }]}
      >
        <View style={styles.topBarInner}>
          <View style={styles.topRow}>
            <Text style={styles.screenTitle}>Учебные карты</Text>
            <ClinicSelectorPill clinicName={clinicMeta.name} onPress={onOpenClinicSwitcher} />
          </View>

          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={18} color={LIQUID_THEME.textSecondary} />
            <TextInput
              accessibilityLabel="Поиск по имени или коду карты"
              placeholder="Поиск по имени или коду карты"
              placeholderTextColor={LIQUID_THEME.textMuted}
              value={query}
              onChangeText={setQuery}
              style={styles.searchInput}
            />
            {query.length > 0 && (
              <Pressable onPress={() => setQuery('')} accessibilityLabel="Очистить поиск">
                <Ionicons name="close-circle" size={18} color={LIQUID_THEME.textSecondary} />
              </Pressable>
            )}
          </View>
        </View>
      </LiquidGlassSurface>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 16) + 92 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {filtered.map((patient) => {
          const isPrimary = patient.id === PRIMARY_PATIENT.id;
          const activeVisitsCount = isPrimary ? visits.length : 0;

          return (
            <LiquidGlassSurface
              key={patient.id}
              variant="glass"
              radius={20}
              accessibilityRole="button"
              onPress={() => setSelectedPatient(patient)}
            >
              <View style={styles.cardInner}>
                <SmartAvatar size={40} name={patient.fullName} />
                <View style={styles.cardBody}>
                  <Text style={styles.cardPrimary} numberOfLines={1}>
                    {patient.fullName}
                  </Text>
                  <Text style={styles.cardSecondary} numberOfLines={1}>
                    {patient.age} года · {patient.iin}
                  </Text>
                  <Text style={styles.cardMeta} numberOfLines={1}>
                    {patient.diagnosis}
                  </Text>
                </View>
                <View style={styles.cardRight}>
                  <StatusBadge
                    label={activeVisitsCount > 0 ? `Приёмов: ${activeVisitsCount}` : patient.status}
                    variant={activeVisitsCount > 0 ? 'info' : 'success'}
                  />
                  <Ionicons name="chevron-forward" size={16} color={LIQUID_THEME.textMuted} />
                </View>
              </View>
            </LiquidGlassSurface>
          );
        })}
      </ScrollView>

      {/* Карточка пациента */}
      <Modal
        visible={!!visiblePatient}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedPatient(null)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={styles.modalDismiss} onPress={() => setSelectedPatient(null)} />
          <LiquidGlassSurface
            variant="glass"
            radius={28}
            style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, SPACING.xl) }]}
          >
            <View style={styles.sheetInner}>
              <View style={styles.handle} />
              {visiblePatient && (
                <>
                  <View style={styles.sheetHeader}>
                    <View style={styles.sheetTitleCol}>
                      <Text style={styles.sheetTitle}>{visiblePatient.fullName}</Text>
                      <Text style={styles.cardSecondary}>
                        Учебная карта {visiblePatient.iin} · {visiblePatient.birthDate}
                      </Text>
                    </View>
                    <Pressable onPress={() => setSelectedPatient(null)} style={styles.closeIconBtn}>
                      <Ionicons name="close" size={20} color={LIQUID_THEME.textSecondary} />
                    </Pressable>
                  </View>

                  <View style={styles.infoGrid}>
                    <View style={styles.infoCell}>
                      <Text style={styles.infoLabel}>Группа крови</Text>
                      <Text style={styles.infoValue}>{visiblePatient.bloodType}</Text>
                    </View>
                    <View style={styles.infoCell}>
                      <Text style={styles.infoLabel}>Телефон</Text>
                      <Text style={styles.infoValue}>{visiblePatient.phone}</Text>
                    </View>
                  </View>

                  <View style={styles.allergyBox}>
                    <Ionicons name="alert-circle-outline" size={16} color={LIQUID_THEME.warningText} />
                    <Text style={styles.allergyText}>
                      Учебный аллергоанамнез: {visiblePatient.allergies}
                    </Text>
                  </View>

                  <Text style={styles.subHeading}>Визиты в {clinicMeta.name}</Text>
                  {visiblePatient.id === PRIMARY_PATIENT.id && <Pressable accessibilityRole="button" style={styles.visitRow}
                    onPress={() => { setSelectedPatient(null); onOpenRecords(); }}>
                    <Text style={styles.visitRowTitle}>Учебные анализы и материалы</Text>
                    <Ionicons name="chevron-forward" size={16} color={LIQUID_THEME.textMuted} />
                  </Pressable>}
                  {visiblePatient.id === PRIMARY_PATIENT.id && visits.length > 0 ? (
                    <View style={styles.visitList}>
                      {visits.slice(0, 4).map((v) => {
                        const srv = getServiceById(v.serviceId);
                        const hasProto = !!visitProtocol(v);
                        return (
                          <Pressable
                            key={v.id}
                            accessibilityRole="button"
                            onPress={() => {
                              setSelectedPatient(null);
                              onOpenVisit(v.id);
                            }}
                            style={styles.visitRow}
                          >
                            <View style={styles.visitRowLeft}>
                              <Text style={styles.visitRowTitle}>{srv.title}</Text>
                              <Text style={styles.visitRowSub}>
                                {formatShortDemoDay(v.day)}, {v.time}
                              </Text>
                            </View>
                            <StatusBadge
                              label={hasProto ? 'Протокол готов' : v.completed ? 'Завершён' : 'Без протокола'}
                              variant={hasProto || v.completed ? 'success' : 'warning'}
                            />
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : (
                    <Text style={styles.noVisitsText}>
                      Здесь пока нет сохранённых учебных визитов.
                    </Text>
                  )}
                </>
              )}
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
  topBar: {
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
  },
  topBarInner: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
    gap: SPACING.md,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  screenTitle: {
    ...TYPOGRAPHY.heroTitle,
  },
  searchBox: {
    height: 44,
    borderRadius: RADIUS.md,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: LIQUID_THEME.rimSideSoft,
    paddingHorizontal: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  searchInput: {
    fontFamily: FONTS.regular,
    flex: 1,
    fontSize: 14,
    color: LIQUID_THEME.textPrimary,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: SPACING.lg,
    gap: SPACING.md,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  cardInner: {
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  cardBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  cardPrimary: {
    ...TYPOGRAPHY.cardTitle,
  },
  cardSecondary: {
    ...TYPOGRAPHY.caption,
    color: LIQUID_THEME.textSecondary,
  },
  cardMeta: {
    ...TYPOGRAPHY.caption,
    color: LIQUID_THEME.textMuted,
  },
  cardRight: {
    alignItems: 'flex-end',
    gap: 4,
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
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  sheetTitleCol: {
    flex: 1,
    gap: 2,
  },
  sheetTitle: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 18,
  },
  closeIconBtn: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.pill,
    backgroundColor: LIQUID_THEME.bgSurfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoGrid: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  infoCell: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: 2,
  },
  infoLabel: {
    ...TYPOGRAPHY.micro,
    color: LIQUID_THEME.textMuted,
  },
  infoValue: {
    fontFamily: FONTS.semibold,
    fontSize: 14,
    fontWeight: '600',
    color: LIQUID_THEME.textPrimary,
  },
  allergyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: LIQUID_THEME.warningBg,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
  },
  allergyText: {
    ...TYPOGRAPHY.caption,
    color: LIQUID_THEME.warningText,
    flex: 1,
  },
  subHeading: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 16,
  },
  visitList: {
    gap: SPACING.sm,
  },
  visitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: RADIUS.md,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: LIQUID_THEME.hairlineDivider,
  },
  visitRowLeft: {
    flex: 1,
    gap: 2,
  },
  visitRowTitle: {
    ...TYPOGRAPHY.cardTitle,
    fontSize: 14,
  },
  visitRowSub: {
    ...TYPOGRAPHY.caption,
    color: LIQUID_THEME.textSecondary,
  },
  noVisitsText: {
    ...TYPOGRAPHY.body,
    color: LIQUID_THEME.textSecondary,
  },
});
