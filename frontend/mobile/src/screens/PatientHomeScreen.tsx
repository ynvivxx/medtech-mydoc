import React, { useState } from 'react';
import { FlatList, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  compareDemoVisits,
  formatShortDemoDay,
  isUpcomingDemoVisit,
  visitProtocol,
  type Clinic,
  type Visit,
} from '../../demo';
import {
  CLINIC_META,
  DOCTORS,
  LAB_RESULTS,
  PRIMARY_PATIENT,
  SERVICE_CATEGORIES,
  getDoctorById,
  getServiceById,
  type DoctorProfile,
  type LabResult,
  type ServiceCategoryId,
} from '../data/clinicalData';
import { ClinicSelectorPill, LiquidGlassSurface, SmartAvatar, StatusBadge } from '../components/ui';
import { MEDIA } from '../theme/media';
import { CARBON_THEME, FONTS, RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

const DoctorCarouselCard = React.memo(function DoctorCarouselCard({
  doc,
  onPress,
}: {
  doc: DoctorProfile;
  onPress: () => void;
}) {
  return (
    <LiquidGlassSurface
      variant="glass"
      radius={20}
      accessibilityRole="button"
      accessibilityLabel={`${doc.fullName}, ${doc.specialty}`}
      onPress={onPress}
      style={styles.doctorCard}
    >
      <View style={styles.doctorInner}>
        <View style={styles.doctorCardTop}>
          <SmartAvatar size={48} source={doc.photoUri} name={doc.fullName} />
          <View style={styles.ratingBadge}>
            <Ionicons name="star" size={11} color={CARBON_THEME.textPrimary} />
            <Text style={styles.ratingText}>{doc.rating}</Text>
          </View>
        </View>

        <View style={styles.doctorCardMid}>
          <Text style={styles.doctorName} numberOfLines={1}>
            {doc.fullName}
          </Text>
          <Text style={styles.doctorSpec} numberOfLines={1}>
            {doc.specialty} · {doc.cabinet}
          </Text>
        </View>

        <View style={styles.slotPill}>
          <Text style={styles.slotPillText} numberOfLines={1}>
            Выбрать время
          </Text>
        </View>
      </View>
    </LiquidGlassSurface>
  );
});

export function PatientHomeScreen({
  clinic,
  visits,
  onOpenClinicSwitcher,
  onStartBooking,
  onRescheduleVisit,
  onCancelVisit,
  onOpenVisit,
  onOpenRecords,
  onOpenLabResult,
  onRefreshSync,
  onOpenMyDoc,
  syncing,
  syncError,
}: {
  clinic: Clinic;
  visits: readonly Visit[];
  onOpenClinicSwitcher: () => void;
  onStartBooking: (opts?: { categoryId?: ServiceCategoryId; doctorId?: string }) => void;
  onRescheduleVisit: (visit: Visit) => void;
  onCancelVisit: (visit: Visit) => Promise<boolean | 'conflict'>;
  onOpenVisit: (id: string) => void;
  onOpenRecords: (tab?: 'visits' | 'protocols' | 'labs') => void;
  onOpenLabResult: (lab: LabResult) => void;
  onRefreshSync?: () => void;
  onOpenMyDoc?: () => void;
  syncing?: boolean;
  syncError?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [notifVisible, setNotifVisible] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Visit | null>(null);
  const [cancelPending, setCancelPending] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [readEvents, setReadEvents] = useState<ReadonlySet<string>>(new Set());

  const now = Date.now();
  const upcomingVisits = visits.filter((v) => isUpcomingDemoVisit(v, now)).sort(compareDemoVisits);
  const nextVisit = upcomingVisits[0];
  const nextDoctor = nextVisit ? getDoctorById(nextVisit.doctorId) : DOCTORS[0];
  const clinicDoctors = DOCTORS.filter((doc) => doc.clinicIds.includes(clinic.id));
  const recentProtocols = visits
    .filter((v) => !!visitProtocol(v))
    .sort((a, b) => compareDemoVisits(b, a))
    .slice(0, 2);

  const notifications = [...visits].sort((a, b) => compareDemoVisits(b, a)).slice(0, 5).map((visit) => {
    const protocol = visitProtocol(visit);
    const state = protocol ? 'Учебный протокол доступен' : visit.completed ? 'Учебный приём завершён' :
      isUpcomingDemoVisit(visit) ? 'Учебный приём запланирован' : 'Время учебного приёма прошло';
    const id = [visit.id, visit.day, visit.time, visit.revision ?? 0, state].join('/');
    return { id, visitId: visit.id, title: state, time: formatShortDemoDay(visit.day) + ' · ' + visit.time,
      icon: protocol ? 'document-text-outline' as const : 'calendar-outline' as const, unread: !readEvents.has(id) };
  });
  const unreadCount = notifications.filter((n) => n.unread).length;
  const clinicMeta = CLINIC_META[clinic.id];

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Math.max(insets.top, SPACING.lg),
            paddingBottom: Math.max(insets.bottom, 16) + 110,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.greeting}>Привет, {PRIMARY_PATIENT.firstName}</Text>
            <ClinicSelectorPill clinicName={clinicMeta.name} onPress={onOpenClinicSwitcher} />
          </View>
          <LiquidGlassSurface
            variant="glass"
            radius={20}
            accessibilityRole="button"
            accessibilityLabel="Уведомления"
            onPress={() => setNotifVisible(true)}
            style={styles.bellBtn}
          >
            <View style={styles.bellInner}>
              <Ionicons name="notifications-outline" size={20} color={CARBON_THEME.textPrimary} />
              {unreadCount > 0 && <View style={styles.unreadDot} />}
            </View>
          </LiquidGlassSurface>
        </View>

        {onRefreshSync && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Обновить данные клиники"
            onPress={onRefreshSync}
            disabled={syncing}
            style={styles.syncRow}
          >
            <Ionicons name="refresh-outline" size={15} color={CARBON_THEME.textPrimary} />
            <Text style={styles.syncText}>
              {syncing ? 'Синхронизация с клиникой…' : 'Обновить данные клиники'}
            </Text>
            {syncError && <Text style={styles.syncError}>Ошибка сети</Text>}
          </Pressable>
        )}

        {/* Hero-карточка ближайшего приёма */}
        {nextVisit ? (
          <LiquidGlassSurface
            variant="glass"
            radius={20}
            accessibilityRole="button"
            accessibilityLabel={`Ближайший приём: ${formatShortDemoDay(nextVisit.day)} · ${nextVisit.time}, ${nextDoctor.fullName}`}
            onPress={() => onOpenVisit(nextVisit.id)}
          >
            <View style={styles.heroInner}>
              <Image
                source={MEDIA.banners.therapy}
                resizeMode="cover"
                style={styles.heroBgImage}
              />
              <View style={styles.heroTop}>
                <View style={styles.heroBadge}>
                  <Text style={styles.heroBadgeText}>Ближайший приём</Text>
                </View>
                <Text style={styles.heroDateTime}>
                  {formatShortDemoDay(nextVisit.day)} · {nextVisit.time}
                </Text>
              </View>

              <View style={styles.heroDoctorRow}>
                <SmartAvatar
                  size={52}
                  source={nextDoctor.photoUri}
                  name={nextDoctor.fullName}
                  borderColor={CARBON_THEME.rimTopBright}
                />
                <View style={styles.heroDoctorInfo}>
                  <Text style={styles.heroDoctorName} numberOfLines={1}>
                    {nextDoctor.fullName}
                  </Text>
                  <Text style={styles.heroDoctorMeta} numberOfLines={1}>
                    {nextDoctor.specialty} · {nextDoctor.cabinet}
                  </Text>
                </View>
              </View>

              <View style={styles.heroActions}>
                <View style={{ flex: 1 }}>
                  <LiquidGlassSurface
                    variant="accent"
                    radius={12}
                    accessibilityRole="button"
                    accessibilityLabel="Перенести"
                    onPress={() => onRescheduleVisit(nextVisit)}
                  >
                    <View style={styles.heroBtnInner}>
                      <Text style={styles.heroDarkBtnText}>Перенести</Text>
                    </View>
                  </LiquidGlassSurface>
                </View>
                <View style={{ flex: 1 }}>
                  <LiquidGlassSurface
                    variant="glass"
                    radius={12}
                    accessibilityRole="button"
                    accessibilityLabel="Отменить"
                    onPress={() => { setCancelError(''); setCancelTarget(nextVisit); }}
                  >
                    <View style={styles.heroBtnInner}>
                      <Text style={styles.heroLightBtnText}>Отменить</Text>
                    </View>
                  </LiquidGlassSurface>
                </View>
              </View>
            </View>
          </LiquidGlassSurface>
        ) : (
          <LiquidGlassSurface variant="glass" radius={20}>
            <View style={styles.heroInner}>
              <Image
                source={MEDIA.banners.therapy}
                resizeMode="cover"
                style={styles.heroBgImage}
              />
              <View style={styles.heroBadge}>
                <Text style={styles.heroBadgeText}>Учебная запись</Text>
              </View>
              <Text style={styles.heroEmptyTitle}>Запланируйте учебный приём</Text>
              <Text style={styles.heroEmptySub}>
                Выберите специалиста и удобное время в {clinicMeta.name}
              </Text>
              <View style={{ marginTop: 14 }}>
                <LiquidGlassSurface
                  variant="accent"
                  radius={12}
                  accessibilityRole="button"
                  accessibilityLabel="Выбрать врача"
                  onPress={() => onStartBooking()}
                >
                  <View style={styles.heroPrimaryBtnInner}>
                    <Text style={styles.heroDarkBtnText}>Выбрать врача</Text>
                    <Ionicons name="arrow-forward" size={16} color={CARBON_THEME.accentTextOnWhite} />
                  </View>
                </LiquidGlassSurface>
              </View>
            </View>
          </LiquidGlassSurface>
        )}

        {onOpenMyDoc && <Pressable accessibilityRole="button" onPress={onOpenMyDoc} style={styles.syncRow}>
          <Ionicons name="globe-outline" size={16} color={CARBON_THEME.textPrimary} />
          <Text style={styles.syncText}>Открыть каталог MyDoc</Text>
        </Pressable>}

        {/* Сетка направлений 2x2 */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Записаться на приём</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => onStartBooking()}
              style={styles.sectionLinkBtn}
            >
              <Text style={styles.sectionLink}>Все услуги</Text>
              <Ionicons name="chevron-forward" size={15} color={CARBON_THEME.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.grid2x2}>
            {SERVICE_CATEGORIES.map((cat) => (
              <View key={cat.id} style={styles.tileWrap}>
                <LiquidGlassSurface
                  variant="glass"
                  radius={20}
                  accessibilityRole="button"
                  accessibilityLabel={`${cat.title}, ${cat.subtitle}`}
                  onPress={() => onStartBooking({ categoryId: cat.id })}
                >
                  <View style={styles.tileInner}>
                    <View style={styles.tileIconSquare}>
                      <Ionicons name={cat.icon} size={19} color={CARBON_THEME.textPrimary} />
                    </View>
                    <View style={styles.tileBottom}>
                      <Text style={styles.tileTitle} numberOfLines={1}>
                        {cat.title}
                      </Text>
                      <Text style={styles.tileSub} numberOfLines={1}>
                        {cat.subtitle}
                      </Text>
                    </View>
                  </View>
                </LiquidGlassSurface>
              </View>
            ))}
          </View>
        </View>

        {/* Врачи клиники (горизонтальная карусель) */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Врачи клиники</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => onStartBooking()}
              style={styles.sectionLinkBtn}
            >
              <Text style={styles.sectionLink}>Все</Text>
              <Ionicons name="chevron-forward" size={15} color={CARBON_THEME.textSecondary} />
            </Pressable>
          </View>

          <FlatList
            horizontal
            data={clinicDoctors}
            keyExtractor={(doc) => doc.id}
            showsHorizontalScrollIndicator={false}
            removeClippedSubviews
            initialNumToRender={6}
            contentContainerStyle={styles.carousel}
            renderItem={({ item: doc }) => (
              <DoctorCarouselCard
                doc={doc}
                onPress={() => onStartBooking({ doctorId: doc.id, categoryId: doc.categoryId })}
              />
            )}
          />
        </View>

        {/* Медкарта */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Медкарта</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => onOpenRecords('protocols')}
              style={styles.sectionLinkBtn}
            >
              <Text style={styles.sectionLink}>Все записи</Text>
              <Ionicons name="chevron-forward" size={15} color={CARBON_THEME.textSecondary} />
            </Pressable>
          </View>

          <LiquidGlassSurface variant="glass" radius={20}>
            <View style={styles.docsInner}>
              {recentProtocols.length > 0 ? (
                recentProtocols.map((visit, idx) => {
                  const srv = getServiceById(visit.serviceId);
                  return (
                    <Pressable
                      key={visit.id}
                      accessibilityRole="button"
                      onPress={() => onOpenVisit(visit.id)}
                      style={[styles.docRow, idx > 0 && styles.docRowBorder]}
                    >
                      <View style={styles.docIconBox}>
                        <Ionicons name="document-text-outline" size={18} color={CARBON_THEME.textPrimary} />
                      </View>
                      <View style={styles.docInfo}>
                        <Text style={styles.docTitle} numberOfLines={1}>
                          {srv.title}
                        </Text>
                        <Text style={styles.docDate}>
                          {formatShortDemoDay(visit.day)} · {visit.time}
                        </Text>
                      </View>
                      <View style={styles.docRight}>
                        <StatusBadge label="Готово" variant="success" />
                        <Ionicons name="chevron-forward" size={16} color={CARBON_THEME.textMuted} />
                      </View>
                    </Pressable>
                  );
                })
              ) : (
                LAB_RESULTS.filter((lab) => lab.clinicId === clinic.id).slice(0, 2).map((lab, idx) => (
                  <Pressable
                    key={lab.id}
                    accessibilityRole="button"
                    onPress={() => onOpenLabResult(lab)}
                    style={[styles.docRow, idx > 0 && styles.docRowBorder]}
                  >
                    <View style={styles.docIconBox}>
                      <Ionicons name="flask-outline" size={18} color={CARBON_THEME.textPrimary} />
                    </View>
                    <View style={styles.docInfo}>
                      <Text style={styles.docTitle} numberOfLines={1}>
                        {lab.title}
                      </Text>
                      <Text style={styles.docDate}>
                        {lab.date} · {lab.doctor}
                      </Text>
                    </View>
                    <View style={styles.docRight}>
                        <StatusBadge label="Учебный пример" variant="info" />
                      <Ionicons name="chevron-forward" size={16} color={CARBON_THEME.textMuted} />
                    </View>
                  </Pressable>
                ))
              )}
            </View>
          </LiquidGlassSurface>
        </View>
      </ScrollView>

      {/* Шторка уведомлений */}
      <Modal
        visible={notifVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setNotifVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={styles.modalDismiss} onPress={() => setNotifVisible(false)} />
          <LiquidGlassSurface
            variant="glass"
            radius={28}
            style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, SPACING.xl) }]}
          >
            <View style={styles.sheetInner}>
              <View style={styles.handle} />
              <View style={styles.sheetHeader}>
                  <Text style={styles.sheetTitle}>События учебных визитов</Text>
                <Pressable
                  onPress={() => {
                    setReadEvents((prev) => new Set([...prev, ...notifications.map(({ id }) => id)]));
                  }}
                >
                  <Text style={styles.markReadText}>Прочитать все</Text>
                </Pressable>
              </View>
              <Text style={styles.notifText}>События видны в приложении. WhatsApp и push-отправка не подключены.</Text>
              <ScrollView style={styles.notifScroll} contentContainerStyle={styles.notifList}>
                {notifications.length === 0 && <Text style={styles.notifText}>В этой клинике пока нет учебных событий.</Text>}
                {notifications.map((item) => (
                  <Pressable key={item.id} accessibilityRole="button" onPress={() => {
                    setReadEvents((prev) => new Set([...prev, item.id]));
                    setNotifVisible(false);
                    onOpenVisit(item.visitId);
                  }} style={[styles.notifRow, item.unread && styles.notifUnread]}>
                    <View style={styles.notifIcon}>
                      <Ionicons name={item.icon} size={18} color={CARBON_THEME.textPrimary} />
                    </View>
                    <View style={styles.notifBody}>
                      <View style={styles.notifTop}>
                        <Text style={styles.notifTitle}>{item.title}</Text>
                        <Text style={styles.notifTime}>{item.time}</Text>
                      </View>
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          </LiquidGlassSurface>
        </View>
      </Modal>

      {/* Подтверждение отмены записи */}
      <Modal
        visible={!!cancelTarget}
        transparent
        animationType="fade"
        onRequestClose={() => { if (!cancelPending) setCancelTarget(null); }}
      >
        <View style={styles.dialogBackdrop}>
          <LiquidGlassSurface variant="glass" radius={22} style={styles.dialogCard}>
            <View style={styles.dialogInner}>
              <Text style={styles.sheetTitle}>Отменить запись?</Text>
              <Text style={styles.dialogBody}>
                {cancelTarget
                  ? `Приём ${formatShortDemoDay(cancelTarget.day)} в ${cancelTarget.time} будет удалён из вашего расписания.`
                  : ''}
              </Text>
              {!!cancelError && <Text accessibilityRole="alert" style={styles.dialogBody}>{cancelError}</Text>}
              <View style={styles.dialogActions}>
                <View style={{ flex: 1 }}>
                  <LiquidGlassSurface variant="glass" radius={12} disabled={cancelPending} onPress={() => setCancelTarget(null)}>
                    <View style={styles.dialogBtnInner}>
                      <Text style={styles.dialogBtnText}>Оставить</Text>
                    </View>
                  </LiquidGlassSurface>
                </View>
                <Pressable
                  accessibilityRole="button"
                  disabled={cancelPending}
                  onPress={async () => {
                    if (!cancelTarget || cancelPending) return;
                    setCancelPending(true);
                    setCancelError('');
                    try {
                      const result = await onCancelVisit(cancelTarget);
                      if (result === true) setCancelTarget(null);
                      else setCancelError(result === 'conflict'
                        ? 'Визит изменился. Закройте окно и обновите расписание.'
                        : 'Отмена не подтверждена. Повторите запрос или обновите расписание.');
                    } finally {
                      setCancelPending(false);
                    }
                  }}
                  style={styles.dialogBtnDanger}
                >
                  <Text style={styles.dialogBtnDangerText}>{cancelPending ? 'Отменяем…' : 'Отменить приём'}</Text>
                </Pressable>
              </View>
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
    gap: 18,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  headerLeft: {
    flex: 1,
    gap: SPACING.xs,
  },
  greeting: {
    ...TYPOGRAPHY.heroTitle,
  },
  bellBtn: {
    width: 42,
    height: 42,
  },
  bellInner: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadDot: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: CARBON_THEME.statusDangerText,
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
  heroInner: {
    padding: 18,
    overflow: 'hidden',
  },
  heroBgImage: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: '65%',
    opacity: 0.18,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  heroBadge: {
    backgroundColor: CARBON_THEME.accentSilverSoft,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  heroBadgeText: {
    ...TYPOGRAPHY.micro,
    color: CARBON_THEME.textPrimary,
  },
  heroDateTime: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    color: CARBON_THEME.textPrimary,
  },
  heroDoctorRow: {
    marginTop: 16,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  heroDoctorInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  heroDoctorName: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    fontWeight: '700',
    color: CARBON_THEME.textPrimary,
  },
  heroDoctorMeta: {
    ...TYPOGRAPHY.caption,
    color: CARBON_THEME.textSecondary,
  },
  heroActions: {
    marginTop: 16,
    flexDirection: 'row',
    gap: 10,
  },
  heroBtnInner: {
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroDarkBtnText: {
    fontFamily: FONTS.semibold,
    fontSize: 13,
    fontWeight: '600',
    color: CARBON_THEME.accentTextOnWhite,
  },
  heroLightBtnText: {
    fontFamily: FONTS.semibold,
    fontSize: 13,
    fontWeight: '600',
    color: CARBON_THEME.textPrimary,
  },
  heroEmptyTitle: {
    marginTop: 14,
    ...TYPOGRAPHY.heroTitle,
    fontSize: 18,
    lineHeight: 24,
  },
  heroEmptySub: {
    marginTop: 4,
    ...TYPOGRAPHY.body,
    fontSize: 13,
    color: CARBON_THEME.textSecondary,
  },
  heroPrimaryBtnInner: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  section: {
    gap: SPACING.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    ...TYPOGRAPHY.sectionTitle,
  },
  sectionLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  sectionLink: {
    fontFamily: FONTS.semibold,
    fontSize: 13,
    fontWeight: '600',
    color: CARBON_THEME.textSecondary,
  },
  grid2x2: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
  },
  tileWrap: {
    width: '48.2%',
  },
  tileInner: {
    height: 106,
    padding: 14,
    justifyContent: 'space-between',
  },
  tileIconSquare: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileBottom: {
    gap: 2,
  },
  tileTitle: {
    ...TYPOGRAPHY.cardTitle,
  },
  tileSub: {
    ...TYPOGRAPHY.caption,
    fontVariant: ['tabular-nums'],
    color: CARBON_THEME.textSecondary,
  },
  carousel: {
    gap: 12,
    paddingRight: 4,
    paddingVertical: 4,
  },
  doctorCard: {
    width: 230,
  },
  doctorInner: {
    padding: 14,
  },
  doctorCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: CARBON_THEME.statusNeutralBg,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
  },
  ratingText: {
    ...TYPOGRAPHY.caption,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    color: CARBON_THEME.textPrimary,
  },
  doctorCardMid: {
    marginTop: 10,
    gap: 2,
  },
  doctorName: {
    fontFamily: FONTS.semibold,
    fontSize: 14,
    fontWeight: '600',
    color: CARBON_THEME.textPrimary,
  },
  doctorSpec: {
    ...TYPOGRAPHY.caption,
    color: CARBON_THEME.textSecondary,
  },
  slotPill: {
    marginTop: 10,
    backgroundColor: CARBON_THEME.statusNeutralBg,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
  },
  slotPillText: {
    ...TYPOGRAPHY.micro,
    fontVariant: ['tabular-nums'],
    color: CARBON_THEME.textPrimary,
  },
  docsInner: {
    paddingHorizontal: 14,
  },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: 12,
  },
  docRowBorder: {
    borderTopWidth: 1,
    borderTopColor: CARBON_THEME.divider,
  },
  docIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: CARBON_THEME.accentSilverSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  docInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  docTitle: {
    ...TYPOGRAPHY.cardTitle,
  },
  docDate: {
    ...TYPOGRAPHY.caption,
    fontVariant: ['tabular-nums'],
    color: CARBON_THEME.textSecondary,
  },
  docRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(9, 9, 11, 0.78)',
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
    gap: SPACING.lg,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: CARBON_THEME.rimBorderStrong,
    alignSelf: 'center',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetTitle: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 18,
  },
  markReadText: {
    fontFamily: FONTS.semibold,
    fontSize: 13,
    fontWeight: '600',
    color: CARBON_THEME.textPrimary,
  },
  notifList: {
    gap: SPACING.sm,
  },
  notifScroll: { maxHeight: 320 },
  notifRow: {
    flexDirection: 'row',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  notifUnread: {
    backgroundColor: CARBON_THEME.accentSilverSoft,
  },
  notifIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifBody: {
    flex: 1,
    gap: 2,
  },
  notifTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  notifTitle: {
    ...TYPOGRAPHY.body,
    fontWeight: '600',
    flex: 1,
  },
  notifTime: {
    ...TYPOGRAPHY.micro,
    color: CARBON_THEME.textMuted,
  },
  notifText: {
    ...TYPOGRAPHY.caption,
    color: CARBON_THEME.textSecondary,
  },
  dialogBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(9, 9, 11, 0.8)',
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  dialogCard: {
    maxWidth: 400,
    width: '100%',
    alignSelf: 'center',
  },
  dialogInner: {
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  dialogBody: {
    ...TYPOGRAPHY.body,
    color: CARBON_THEME.textSecondary,
  },
  dialogActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  dialogBtnInner: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogBtnText: {
    fontFamily: FONTS.semibold,
    fontSize: 14,
    fontWeight: '600',
    color: CARBON_THEME.textPrimary,
  },
  dialogBtnDanger: {
    flex: 1,
    height: 44,
    borderRadius: RADIUS.md,
    backgroundColor: CARBON_THEME.statusDangerBg,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogBtnDangerText: {
    fontFamily: FONTS.semibold,
    fontSize: 14,
    fontWeight: '600',
    color: CARBON_THEME.statusDangerText,
  },
});
