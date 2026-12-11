import React, { useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  compareDemoVisits,
  formatShortDemoDay,
  visitProtocol,
  type Clinic,
  type Visit,
} from '../../demo';
import {
  CLINIC_META,
  PRIMARY_PATIENT,
  getDoctorById,
  getServiceById,
} from '../data/clinicalData';
import { ClinicSelectorPill, EmptyStateView, LiquidGlassSurface, SmartAvatar, StatusBadge } from '../components/ui';
import { MEDIA } from '../theme/media';
import { CARBON_THEME, FONTS, RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

export function DoctorScheduleScreen({
  clinic,
  doctorId,
  visits,
  onOpenClinicSwitcher,
  onOpenVisit,
  onRefreshSync,
  syncing,
  syncError,
}: {
  clinic: Clinic;
  doctorId?: string;
  visits: readonly Visit[];
  onOpenClinicSwitcher: () => void;
  onOpenVisit: (id: string) => void;
  onRefreshSync?: () => void;
  syncing?: boolean;
  syncError?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [selectedDay, setSelectedDay] = useState<string>('all');
  const clinicMeta = CLINIC_META[clinic.id];
  const doctor = getDoctorById(doctorId);

  const sorted = [...visits].sort(compareDemoVisits);
  const uniqueDays = Array.from(new Set(sorted.map((v) => v.day)));
  const visibleVisits =
    selectedDay === 'all' ? sorted : sorted.filter((v) => v.day === selectedDay);

  const firstPendingId = visibleVisits.find((v) => !visitProtocol(v) && v.patientName !== 'Свободное окно')?.id;

  return (
    <View style={styles.container}>
      <LiquidGlassSurface
        variant="glass"
        radius={24}
        style={[styles.topBar, { paddingTop: Math.max(insets.top, SPACING.md) }]}
      >
        <View style={styles.topBarInner}>
          <View style={styles.topRow}>
            <View style={styles.topLeftGroup}>
              <SmartAvatar size={40} source={doctor.photoUri} name={doctor.fullName} />
              <View style={styles.topLeft}>
                <Text style={styles.headerTitle} numberOfLines={1}>
                  Расписание
                </Text>
                <Text style={styles.headerSub} numberOfLines={1}>
                  {doctor.shortName} · {doctor.specialty}
                </Text>
              </View>
            </View>
            <View style={styles.pillWrap}>
              <ClinicSelectorPill clinicName={clinicMeta.name} onPress={onOpenClinicSwitcher} />
            </View>
          </View>

          {uniqueDays.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.daysRow}
            >
              <LiquidGlassSurface
                variant={selectedDay === 'all' ? 'accent' : 'glass'}
                radius={999}
                accessibilityRole="button"
                onPress={() => setSelectedDay('all')}
              >
                <View style={styles.dayChipInner}>
                  <Text style={[styles.dayChipText, selectedDay === 'all' && styles.dayChipTextActive]}>
                    Все дни ({sorted.length})
                  </Text>
                </View>
              </LiquidGlassSurface>
              {uniqueDays.map((day) => {
                const active = selectedDay === day;
                return (
                  <LiquidGlassSurface
                    key={day}
                    variant={active ? 'accent' : 'glass'}
                    radius={999}
                    accessibilityRole="button"
                    onPress={() => setSelectedDay(day)}
                  >
                    <View style={styles.dayChipInner}>
                      <Text style={[styles.dayChipText, active && styles.dayChipTextActive]}>
                        {formatShortDemoDay(day)}
                      </Text>
                    </View>
                  </LiquidGlassSurface>
                );
              })}
            </ScrollView>
          )}
        </View>
      </LiquidGlassSurface>

      <FlatList
        style={styles.scroll}
        data={visibleVisits}
        keyExtractor={(visit) => visit.id}
        removeClippedSubviews
        initialNumToRender={6}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 16) + 110 },
        ]}
        ListHeaderComponent={
          onRefreshSync ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Обновить записи"
              onPress={onRefreshSync}
              disabled={syncing}
              style={styles.syncRow}
            >
              <Ionicons name="refresh-outline" size={15} color={CARBON_THEME.textPrimary} />
              <Text style={styles.syncText}>
                {syncing ? 'Обновляем расписание…' : 'Обновить записи'}
              </Text>
              {syncError && <Text style={styles.syncError}>Ошибка сети</Text>}
            </Pressable>
          ) : undefined
        }
        ListEmptyComponent={
          <EmptyStateView
            icon="time-outline"
            title="Приёмов пока нет"
            description={`В ${clinicMeta.name} на выбранный период записей нет. Новые записи пациентов появятся здесь автоматически.`}
          />
        }
        renderItem={({ item: visit, index }) => {
          const hasProtocol = !!visitProtocol(visit);
          const isFreeSlot = visit.patientName === 'Свободное окно';
          const patientLabel = visit.patientName ?? PRIMARY_PATIENT.fullName;
          const srv = getServiceById(visit.serviceId);
          const visitDoc = visit.doctorId ? getDoctorById(visit.doctorId) : doctor;
          const isLast = index === visibleVisits.length - 1;
          const isActivePending = visit.id === firstPendingId;

          return (
            <View style={styles.timelineRow}>
              <View style={styles.timeCol}>
                <Text style={styles.timeText}>{visit.time}</Text>
                <Text style={styles.daySubText}>{formatShortDemoDay(visit.day)}</Text>
              </View>

              <View style={styles.axisCol}>
                <View
                  style={[
                    styles.dot,
                    isActivePending ? styles.dotActive : styles.dotIdle,
                  ]}
                />
                {!isLast && <View style={styles.line} />}
              </View>

              <View style={{ flex: 1, marginBottom: 14 }}>
                {isFreeSlot ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => onOpenVisit(visit.id)}
                    style={styles.freeSlotCard}
                  >
                    <View style={styles.freeSlotLeft}>
                      <Text style={styles.freeSlotTitle}>Свободное окно</Text>
                      <Text style={styles.freeSlotSub}>30 мин · {visitDoc.cabinet}</Text>
                    </View>
                    <View style={styles.freeSlotBadge}>
                      <Text style={styles.freeSlotBtnText}>+ Записать</Text>
                    </View>
                  </Pressable>
                ) : (
                  <LiquidGlassSurface
                    variant="glass"
                    radius={20}
                    accessibilityRole="button"
                    accessibilityLabel={`${visit.time}, ${patientLabel}, ${srv.title}, ${hasProtocol ? 'Протокол готов' : 'Ожидает приёма'}`}
                    onPress={() => onOpenVisit(visit.id)}
                  >
                    <View style={styles.visitInner}>
                      <View style={styles.visitTop}>
                        <SmartAvatar
                          size={36}
                          source={MEDIA.patients.azamat}
                          name={patientLabel}
                        />
                        <View style={styles.visitInfo}>
                          <Text style={styles.patientName} numberOfLines={1}>
                            {patientLabel}
                          </Text>
                          <Text style={styles.visitMeta} numberOfLines={1}>
                            {srv.title} · {visitDoc.cabinet}
                          </Text>
                        </View>
                        <Ionicons name="chevron-forward" size={16} color={CARBON_THEME.textMuted} />
                      </View>

                      <View style={styles.visitBottom}>
                        <StatusBadge
                          label={hasProtocol ? 'Протокол готов' : 'Ожидает приёма'}
                          variant={hasProtocol ? 'success' : 'warning'}
                        />
                        <Text style={styles.durationText}>{srv.durationMinutes} мин</Text>
                      </View>

                      {isActivePending && (
                        <LiquidGlassSurface variant="accent" radius={12}>
                          <View style={styles.openProtocolInner}>
                            <Ionicons
                              name="document-text-outline"
                              size={16}
                              color={CARBON_THEME.accentTextOnWhite}
                            />
                            <Text style={styles.openProtocolText}>Открыть протокол</Text>
                          </View>
                        </LiquidGlassSurface>
                      )}
                    </View>
                  </LiquidGlassSurface>
                )}
              </View>
            </View>
          );
        }}
      />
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
    paddingBottom: SPACING.lg,
    gap: SPACING.md,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  topLeftGroup: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  topLeft: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  pillWrap: {
    flexShrink: 0,
  },
  headerTitle: {
    ...TYPOGRAPHY.heroTitle,
    fontSize: 20,
  },
  headerSub: {
    ...TYPOGRAPHY.caption,
    color: CARBON_THEME.textSecondary,
  },
  daysRow: {
    gap: SPACING.sm,
  },
  dayChipInner: {
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  dayChipText: {
    ...TYPOGRAPHY.caption,
    fontVariant: ['tabular-nums'],
    color: CARBON_THEME.textPrimary,
  },
  dayChipTextActive: {
    fontWeight: '600',
    color: CARBON_THEME.accentTextOnWhite,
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
  syncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
  },
  syncText: {
    ...TYPOGRAPHY.caption,
    color: CARBON_THEME.textPrimary,
  },
  syncError: {
    ...TYPOGRAPHY.caption,
    color: CARBON_THEME.statusDangerText,
  },
  timeline: {
    gap: 0,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
  },
  timeCol: {
    width: 52,
    paddingTop: 14,
    alignItems: 'flex-end',
  },
  timeText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    fontWeight: '700',
    color: CARBON_THEME.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  daySubText: {
    ...TYPOGRAPHY.micro,
    fontVariant: ['tabular-nums'],
    color: CARBON_THEME.textMuted,
  },
  axisCol: {
    width: 14,
    alignItems: 'center',
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 18,
  },
  dotActive: {
    backgroundColor: CARBON_THEME.accentWhite,
  },
  dotIdle: {
    backgroundColor: '#52525B',
  },
  line: {
    width: 2,
    flex: 1,
    backgroundColor: CARBON_THEME.divider,
    marginTop: 4,
  },
  visitInner: {
    padding: 14,
    gap: 10,
  },
  visitTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  visitInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  patientName: {
    ...TYPOGRAPHY.cardTitle,
  },
  visitMeta: {
    ...TYPOGRAPHY.caption,
    color: CARBON_THEME.textSecondary,
  },
  visitBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  durationText: {
    ...TYPOGRAPHY.caption,
    fontVariant: ['tabular-nums'],
    color: CARBON_THEME.textMuted,
  },
  openProtocolInner: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  openProtocolText: {
    fontFamily: FONTS.semibold,
    fontSize: 13,
    fontWeight: '600',
    color: CARBON_THEME.accentTextOnWhite,
  },
  freeSlotCard: {
    borderRadius: 20,
    padding: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 255, 255, 0.2)',
    backgroundColor: 'rgba(24, 24, 27, 0.45)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  freeSlotLeft: {
    flex: 1,
    gap: 2,
  },
  freeSlotTitle: {
    ...TYPOGRAPHY.cardTitle,
    color: CARBON_THEME.textSecondary,
  },
  freeSlotSub: {
    ...TYPOGRAPHY.caption,
    fontVariant: ['tabular-nums'],
    color: CARBON_THEME.textMuted,
  },
  freeSlotBadge: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.sm,
    backgroundColor: CARBON_THEME.accentSilverSoft,
  },
  freeSlotBtnText: {
    ...TYPOGRAPHY.caption,
    fontWeight: '600',
    color: CARBON_THEME.textPrimary,
  },
});
