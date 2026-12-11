import React, { useState } from 'react';
import { FlatList, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDemoDay, formatShortDemoDay, freeSlots, upcomingDemoDays, type Clinic, type Visit } from '../../demo';
import {
  CLINICAL_SERVICES,
  CLINIC_META,
  DOCTORS,
  SERVICE_CATEGORIES,
  formatPriceKzt,
  getDoctorById,
  getServiceById,
  type ClinicalService,
  type ServiceCategory,
  type ServiceCategoryId,
} from '../data/clinicalData';
import { ClinicSelectorPill, EmptyStateView, LiquidGlassSurface, SmartAvatar, StatusBadge, StickyFooter } from '../components/ui';
import { CARBON_THEME, FONTS, RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

const ServiceListCard = React.memo(function ServiceListCard({
  srv,
  cat,
  onPress,
}: {
  srv: ClinicalService;
  cat: ServiceCategory;
  onPress: () => void;
}) {
  return (
    <LiquidGlassSurface
      variant="glass"
      radius={20}
      accessibilityRole="button"
      accessibilityLabel={`${srv.title}, ${formatPriceKzt(srv.price)}`}
      onPress={onPress}
    >
      <View style={styles.mediaCardInner}>
        <View style={styles.thumbWrap}>
          <Image source={cat.banner} resizeMode="cover" style={styles.thumbImg} />
          <View style={styles.durationBadge}>
            <Text style={styles.durationText}>{srv.durationMinutes} мин</Text>
          </View>
        </View>

        <View style={styles.mediaCardBody}>
          <Text style={styles.cardPrimary} numberOfLines={1}>
            {srv.title}
          </Text>
          <Text style={styles.cardMeta} numberOfLines={1}>
            {srv.cabinet}
          </Text>
        </View>

        <View style={styles.pricePill}>
          <Text style={styles.priceText}>{formatPriceKzt(srv.price)}</Text>
        </View>
      </View>
    </LiquidGlassSurface>
  );
});

type BookingStep = 'service' | 'doctor' | 'slot' | 'review';

export function BookingScreen({
  clinic,
  visits,
  initialCategoryId,
  initialDoctorId,
  rescheduleVisit,
  saving,
  saveError,
  onOpenClinicSwitcher,
  onBack,
  onConfirmBook,
  onConfirmReschedule,
}: {
  clinic: Clinic;
  visits: readonly Visit[];
  initialCategoryId?: ServiceCategoryId;
  initialDoctorId?: string;
  rescheduleVisit?: Visit;
  saving: boolean;
  saveError: boolean;
  onOpenClinicSwitcher: () => void;
  onBack?: () => void;
  onConfirmBook: (payload: { clinic: Clinic; day: string; time: string; serviceId: string; doctorId: string }) => void;
  onConfirmReschedule: (payload: { clinic: Clinic; visitId: string; day: string; time: string }) => void;
}) {
  const insets = useSafeAreaInsets();
  const days = upcomingDemoDays();
  const clinicServices = CLINICAL_SERVICES.filter((srv) => srv.clinicIds.includes(clinic.id));
  const clinicDoctors = DOCTORS.filter((doc) => doc.clinicIds.includes(clinic.id));

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ServiceCategoryId | 'all'>(initialCategoryId ?? 'all');
  const [selectedServiceId, setSelectedServiceId] = useState<string>(
    rescheduleVisit?.serviceId ?? clinicServices[0]?.id ?? CLINICAL_SERVICES[0].id,
  );
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>(
    rescheduleVisit?.doctorId ?? initialDoctorId ?? clinicDoctors[0]?.id ?? DOCTORS[0].id,
  );
  const [selectedDay, setSelectedDay] = useState<string>(days[0]);
  const [selectedTime, setSelectedTime] = useState<string | undefined>(undefined);
  const [step, setStep] = useState<BookingStep>(
    rescheduleVisit ? 'slot' : initialDoctorId ? 'slot' : 'service',
  );

  const selectedService = getServiceById(selectedServiceId);
  const selectedDoctor = getDoctorById(selectedDoctorId);
  const clinicMeta = CLINIC_META[clinic.id];

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredServices = clinicServices.filter((s) => {
    const matchCategory = categoryFilter === 'all' || s.categoryId === categoryFilter;
    const matchSearch =
      !normalizedQuery ||
      s.title.toLowerCase().includes(normalizedQuery) ||
      s.cabinet.toLowerCase().includes(normalizedQuery);
    return matchCategory && matchSearch;
  });

  const matchingDoctors = clinicDoctors.filter(
    (d) => d.categoryId === selectedService.categoryId || clinicDoctors.length <= 2,
  );
  const visibleDoctors = matchingDoctors.length > 0 ? matchingDoctors : clinicDoctors;
  const availableSlots = freeSlots(visits, clinic, selectedDay);

  const morningSlots = clinic.slots.filter((s) => Number(s.slice(0, 2)) < 12);
  const daySlots = clinic.slots.filter((s) => {
    const h = Number(s.slice(0, 2));
    return h >= 12 && h < 17;
  });
  const eveningSlots = clinic.slots.filter((s) => Number(s.slice(0, 2)) >= 17);

  function handleStepBack() {
    if (rescheduleVisit) {
      if (step === 'review') setStep('slot');
      else onBack?.();
      return;
    }
    if (step === 'review') setStep('slot');
    else if (step === 'slot') setStep('doctor');
    else if (step === 'doctor') setStep('service');
    else onBack?.();
  }

  return (
    <View style={styles.container}>
      <LiquidGlassSurface
        variant="glass"
        radius={28}
        style={[styles.glassHeader, { paddingTop: Math.max(insets.top, SPACING.md) }]}
      >
        <View style={styles.headerInner}>
          <View style={styles.headerTopRow}>
            {(step !== 'service' || !!onBack) && (
              <LiquidGlassSurface
                variant="glass"
                radius={18}
                accessibilityRole="button"
                accessibilityLabel="Назад"
                onPress={handleStepBack}
                style={styles.backBtn}
              >
                <View style={styles.backBtnInner}>
                  <Ionicons name="arrow-back" size={20} color={CARBON_THEME.textPrimary} />
                </View>
              </LiquidGlassSurface>
            )}
            <Text style={styles.headerTitle} numberOfLines={1}>
              {rescheduleVisit
                ? 'Перенос приёма'
                : step === 'service'
                  ? 'Запись на приём'
                  : step === 'doctor'
                    ? 'Выбор врача'
                    : step === 'slot'
                      ? 'Дата и время'
                      : 'Подтверждение'}
            </Text>
            {rescheduleVisit ? <Text style={styles.cardMeta}>{clinicMeta.name}</Text>
              : <ClinicSelectorPill clinicName={clinicMeta.name} onPress={onOpenClinicSwitcher} />}
          </View>

          {step === 'service' && (
            <>
              <View style={styles.glassSearch}>
                <Ionicons name="search-outline" size={18} color={CARBON_THEME.textSecondary} />
                <TextInput
                  accessibilityLabel="Поиск услуги или специалиста"
                  placeholder="Поиск услуги или специалиста…"
                  placeholderTextColor={CARBON_THEME.textMuted}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  style={styles.glassSearchInput}
                />
                {searchQuery.length > 0 && (
                  <Pressable onPress={() => setSearchQuery('')}>
                    <Ionicons name="close-circle" size={18} color={CARBON_THEME.textSecondary} />
                  </Pressable>
                )}
              </View>

              <FlatList
                horizontal
                data={SERVICE_CATEGORIES}
                keyExtractor={(cat) => cat.id}
                showsHorizontalScrollIndicator={false}
                removeClippedSubviews
                initialNumToRender={6}
                contentContainerStyle={styles.catScroll}
                renderItem={({ item: cat }) => {
                  const active = categoryFilter === cat.id;
                  return (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setCategoryFilter(active ? 'all' : cat.id)}
                      style={[styles.catCard, active && styles.catCardActive]}
                    >
                      <Image source={cat.banner} resizeMode="cover" style={styles.catImage} />
                      <LinearGradient
                        colors={['transparent', 'rgba(9, 9, 11, 0.92)']}
                        style={styles.catOverlay}
                      />
                      <View style={styles.catTextWrap}>
                        <Text style={styles.catTitle} numberOfLines={1}>
                          {cat.title}
                        </Text>
                        <Text style={styles.catSub} numberOfLines={1}>
                          {cat.subtitle}
                        </Text>
                      </View>
                    </Pressable>
                  );
                }}
              />
            </>
          )}
        </View>
      </LiquidGlassSurface>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {step === 'service' && (
          <View style={styles.list}>
            {filteredServices.map((srv) => {
              const cat = SERVICE_CATEGORIES.find((c) => c.id === srv.categoryId) ?? SERVICE_CATEGORIES[0];
              return (
                <ServiceListCard
                  key={srv.id}
                  srv={srv}
                  cat={cat}
                  onPress={() => {
                    setSelectedServiceId(srv.id);
                    const matching = clinicDoctors.find((d) => d.categoryId === srv.categoryId);
                    if (matching) setSelectedDoctorId(matching.id);
                    setStep('doctor');
                  }}
                />
              );
            })}
          </View>
        )}

        {step === 'doctor' && (
          <View style={styles.list}>
            <View style={styles.contextBanner}>
              <Ionicons name="medical-outline" size={16} color={CARBON_THEME.textPrimary} />
              <Text style={styles.contextBannerText} numberOfLines={1}>
                {selectedService.title} · {formatPriceKzt(selectedService.price)}
              </Text>
            </View>
            {visibleDoctors.map((doc) => (
              <LiquidGlassSurface
                key={doc.id}
                variant="glass"
                radius={20}
                accessibilityRole="button"
                accessibilityLabel={`${doc.fullName}, ${doc.specialty}`}
                onPress={() => {
                  setSelectedDoctorId(doc.id);
                  setSelectedTime(undefined);
                  setStep('slot');
                }}
              >
                <View style={styles.doctorRowInner}>
                  <SmartAvatar size={48} source={doc.photoUri} name={doc.fullName} />
                  <View style={styles.mediaCardBody}>
                    <Text style={styles.cardPrimary} numberOfLines={1}>
                      {doc.fullName}
                    </Text>
                    <Text style={styles.cardMeta} numberOfLines={1}>
                      {doc.specialty} · {doc.cabinet} · {doc.experience}
                    </Text>
                  </View>
                  <View style={styles.docRight}>
                    <StatusBadge label={`★ ${doc.rating}`} variant="warning" />
                    <Text style={styles.slotHint}>Выбрать время</Text>
                  </View>
                </View>
              </LiquidGlassSurface>
            ))}
          </View>
        )}

        {step === 'slot' && (
          <View style={styles.slotStep}>
            <LiquidGlassSurface variant="glass" radius={20}>
              <View style={styles.doctorRowInner}>
                <SmartAvatar size={48} source={selectedDoctor.photoUri} name={selectedDoctor.fullName} />
                <View style={styles.mediaCardBody}>
                  <Text style={styles.cardPrimary} numberOfLines={1}>
                    {selectedDoctor.fullName}
                  </Text>
                  <Text style={styles.cardMeta} numberOfLines={1}>
                    {selectedService.title} · {selectedDoctor.cabinet}
                  </Text>
                </View>
                <View style={styles.pricePill}>
                  <Text style={styles.priceText}>{formatPriceKzt(selectedService.price)}</Text>
                </View>
              </View>
            </LiquidGlassSurface>

            <Text style={styles.subHeading}>Выберите дату</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.daysRow}
            >
              {days.map((day) => {
                const isSelected = day === selectedDay;
                const count = freeSlots(visits, clinic, day).length;
                const [dayNum, monthLabel] = formatShortDemoDay(day).split(' ');
                return (
                  <LiquidGlassSurface
                    key={day}
                    variant={isSelected ? 'accent' : 'glass'}
                    radius={20}
                    accessibilityRole="button"
                    accessibilityLabel={formatDemoDay(day)}
                    onPress={() => {
                      setSelectedDay(day);
                      setSelectedTime(undefined);
                    }}
                    style={styles.dateCapsule}
                  >
                    <View style={styles.dateCapsuleInner}>
                      <Text style={[styles.dateNum, isSelected && styles.textOnWhite]}>{dayNum}</Text>
                      <Text style={[styles.dateMonth, isSelected && styles.subOnWhite]}>{monthLabel}</Text>
                      <Text style={[styles.dateCount, isSelected && styles.textOnWhite]}>
                        {count} мест
                      </Text>
                    </View>
                  </LiquidGlassSurface>
                );
              })}
            </ScrollView>

            <Text style={styles.subHeading}>Свободное время</Text>
            {availableSlots.length === 0 ? (
              <EmptyStateView
                icon="calendar-outline"
                title="На этот день свободных окон нет"
                description="Выберите другую дату выше или переключите клинику."
              />
            ) : (
              <View style={styles.slotGroups}>
                {[
                  { label: 'Утро', items: morningSlots },
                  { label: 'День', items: daySlots },
                  { label: 'Вечер', items: eveningSlots },
                ]
                  .filter((g) => g.items.length > 0)
                  .map((group) => (
                    <View key={group.label} style={styles.slotGroup}>
                      <Text style={styles.slotGroupLabel}>{group.label}</Text>
                      <View style={styles.slotsWrap}>
                        {group.items.map((slot) => {
                          const isFree = availableSlots.includes(slot);
                          const isSelected = selectedTime === slot;
                          return (
                            <LiquidGlassSurface
                              key={slot}
                              variant={isSelected ? 'accent' : 'glass'}
                              radius={14}
                              accessibilityRole="button"
                              accessibilityLabel={slot}
                              disabled={!isFree}
                              onPress={() => setSelectedTime(slot)}
                              style={[styles.slotChip, !isFree && styles.slotDisabled]}
                            >
                              <View style={styles.slotChipInner}>
                                <Text
                                  style={[
                                    styles.slotText,
                                    isSelected && styles.textOnWhite,
                                    !isFree && styles.slotTextDisabled,
                                  ]}
                                >
                                  {slot}
                                </Text>
                              </View>
                            </LiquidGlassSurface>
                          );
                        })}
                      </View>
                    </View>
                  ))}
              </View>
            )}
          </View>
        )}

        {step === 'review' && (
          <LiquidGlassSurface variant="glass" radius={20}>
            <View style={styles.reviewInner}>
              <View style={styles.reviewHeader}>
                <StatusBadge
                  label={rescheduleVisit ? 'Перенос визита' : 'Детали записи'}
                  variant="info"
                />
                <Text style={styles.reviewDate}>
                  {formatDemoDay(selectedDay)}, {selectedTime}
                </Text>
              </View>

              <View style={styles.reviewDivider} />

              <View style={styles.reviewRow}>
                <Ionicons name="business-outline" size={18} color={CARBON_THEME.textPrimary} />
                <View style={styles.reviewInfo}>
                  <Text style={styles.reviewLabel}>Клиника</Text>
                  <Text style={styles.reviewValue}>
                    {clinicMeta.name} · {clinicMeta.branch}
                  </Text>
                  <Text style={styles.cardMeta}>{clinicMeta.address}</Text>
                </View>
              </View>

              <View style={styles.reviewRow}>
                <Ionicons name="medkit-outline" size={18} color={CARBON_THEME.textPrimary} />
                <View style={styles.reviewInfo}>
                  <Text style={styles.reviewLabel}>Услуга</Text>
                  <Text style={styles.reviewValue}>{selectedService.title}</Text>
                  <Text style={styles.cardMeta}>
                    Длительность: {selectedService.durationMinutes} мин
                  </Text>
                </View>
              </View>

              <View style={styles.reviewRow}>
                <SmartAvatar size={36} source={selectedDoctor.photoUri} name={selectedDoctor.fullName} />
                <View style={styles.reviewInfo}>
                  <Text style={styles.reviewLabel}>Специалист</Text>
                  <Text style={styles.reviewValue}>{selectedDoctor.fullName}</Text>
                  <Text style={styles.cardMeta}>
                    {selectedDoctor.specialty} · {selectedDoctor.cabinet}
                  </Text>
                </View>
              </View>

              {saveError && (
                <View style={styles.errorBox} accessibilityRole="alert">
                  <Ionicons name="alert-circle-outline" size={16} color={CARBON_THEME.statusDangerText} />
                  <Text style={styles.errorText}>
                    Запись не удалось обновить. Повторите запрос или вернитесь и обновите список, если время уже занято.
                  </Text>
                </View>
              )}
            </View>
          </LiquidGlassSurface>
        )}
      </ScrollView>

      {step === 'slot' && (
        <StickyFooter
          summaryTitle={selectedTime ? `${formatShortDemoDay(selectedDay)}, ${selectedTime}` : 'Выберите время'}
          summarySubtitle={formatPriceKzt(selectedService.price)}
          actionLabel="Далее"
          disabled={!selectedTime}
          onPress={() => setStep('review')}
        />
      )}

      {step === 'review' && selectedTime && (
        <StickyFooter
          summaryTitle={formatPriceKzt(selectedService.price)}
          summarySubtitle={`${formatShortDemoDay(selectedDay)}, ${selectedTime}`}
          actionLabel={
            saving
              ? 'Сохраняем…'
              : rescheduleVisit
                ? 'Подтвердить перенос'
                : 'Подтвердить запись'
          }
          disabled={saving}
          onPress={() => {
            if (rescheduleVisit) {
              onConfirmReschedule({
                clinic,
                visitId: rescheduleVisit.id,
                day: selectedDay,
                time: selectedTime,
              });
            } else {
              onConfirmBook({
                clinic,
                day: selectedDay,
                time: selectedTime,
                serviceId: selectedService.id,
                doctorId: selectedDoctor.id,
              });
            }
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  glassHeader: {
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
  },
  headerInner: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: 20,
    gap: 14,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  backBtn: {
    width: 36,
    height: 36,
  },
  backBtnInner: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: FONTS.bold,
    flex: 1,
    fontSize: 19,
    fontWeight: '700',
    color: CARBON_THEME.textPrimary,
  },
  glassSearch: {
    height: 44,
    borderRadius: RADIUS.md,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: CARBON_THEME.rimBorder,
    paddingHorizontal: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  glassSearchInput: {
    fontFamily: FONTS.regular,
    flex: 1,
    fontSize: 14,
    color: CARBON_THEME.textPrimary,
  },
  catScroll: {
    gap: 12,
    paddingRight: 4,
  },
  catCard: {
    width: 160,
    height: 110,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: CARBON_THEME.surfaceElevated,
    borderWidth: 1,
    borderColor: CARBON_THEME.rimBorder,
  },
  catCardActive: {
    borderWidth: 1.5,
    borderColor: CARBON_THEME.accentWhite,
  },
  catImage: {
    width: '100%',
    height: '100%',
  },
  catOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  catTextWrap: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 10,
  },
  catTitle: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    fontWeight: '700',
    color: CARBON_THEME.textPrimary,
  },
  catSub: {
    ...TYPOGRAPHY.micro,
    fontVariant: ['tabular-nums'],
    color: CARBON_THEME.textSecondary,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: SPACING.lg,
    paddingBottom: 28,
    gap: SPACING.lg,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  list: {
    gap: SPACING.md,
  },
  mediaCardInner: {
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  thumbWrap: {
    width: 56,
    height: 56,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: CARBON_THEME.surfaceElevated,
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  durationBadge: {
    position: 'absolute',
    left: 3,
    right: 3,
    bottom: 3,
    backgroundColor: 'rgba(9, 9, 11, 0.85)',
    borderRadius: 5,
    paddingVertical: 1,
    alignItems: 'center',
  },
  durationText: {
    fontFamily: FONTS.semibold,
    fontSize: 10,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    color: CARBON_THEME.textPrimary,
  },
  mediaCardBody: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  cardPrimary: {
    ...TYPOGRAPHY.cardTitle,
  },
  cardMeta: {
    ...TYPOGRAPHY.caption,
    color: CARBON_THEME.textSecondary,
  },
  pricePill: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  priceText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    color: CARBON_THEME.textPrimary,
  },
  contextBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: CARBON_THEME.accentSilverSoft,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
  },
  contextBannerText: {
    ...TYPOGRAPHY.caption,
    color: CARBON_THEME.textPrimary,
    flex: 1,
  },
  doctorRowInner: {
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  docRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  slotHint: {
    ...TYPOGRAPHY.micro,
    color: CARBON_THEME.textSecondary,
  },
  slotStep: {
    gap: SPACING.lg,
  },
  subHeading: {
    ...TYPOGRAPHY.sectionTitle,
  },
  daysRow: {
    gap: 10,
    paddingVertical: 4,
  },
  dateCapsule: {
    width: 64,
    height: 82,
  },
  dateCapsuleInner: {
    width: 64,
    height: 82,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  dateNum: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    color: CARBON_THEME.textPrimary,
  },
  dateMonth: {
    ...TYPOGRAPHY.micro,
    color: CARBON_THEME.textSecondary,
  },
  dateCount: {
    fontFamily: FONTS.semibold,
    fontSize: 10,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    color: CARBON_THEME.textSecondary,
  },
  textOnWhite: {
    color: CARBON_THEME.accentTextOnWhite,
  },
  subOnWhite: {
    color: '#3F3F46',
  },
  slotGroups: {
    gap: SPACING.md,
  },
  slotGroup: {
    gap: SPACING.sm,
  },
  slotGroupLabel: {
    ...TYPOGRAPHY.caption,
    color: CARBON_THEME.textSecondary,
    textTransform: 'uppercase',
  },
  slotsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  slotChip: {
    height: 42,
    minWidth: 88,
  },
  slotChipInner: {
    height: 42,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotDisabled: {
    opacity: 0.35,
  },
  slotText: {
    fontFamily: FONTS.semibold,
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    color: CARBON_THEME.textPrimary,
  },
  slotTextDisabled: {
    color: CARBON_THEME.textMuted,
    textDecorationLine: 'line-through',
  },
  reviewInner: {
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  reviewHeader: {
    gap: 6,
  },
  reviewDate: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 18,
    fontVariant: ['tabular-nums'],
  },
  reviewDivider: {
    height: 1,
    backgroundColor: CARBON_THEME.divider,
  },
  reviewRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  reviewInfo: {
    flex: 1,
    gap: 2,
  },
  reviewLabel: {
    ...TYPOGRAPHY.micro,
    color: CARBON_THEME.textMuted,
    textTransform: 'uppercase',
  },
  reviewValue: {
    ...TYPOGRAPHY.cardTitle,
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
});
