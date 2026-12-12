import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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
  LAB_RESULTS,
  formatPriceKzt,
  getDoctorById,
  getServiceById,
  type LabResult,
} from '../data/clinicalData';
import { AnimatedSegment, ClinicSelectorPill, EmptyStateView, LiquidGlassSurface, StatusBadge } from '../components/ui';
import { FONTS, LIQUID_THEME, RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';
import { MEDIA } from '../theme/media';
import { exportTextFile } from '../../file-export';

export type MedicalRecordTab = 'visits' | 'protocols' | 'labs' | 'media';

export function MedicalRecordScreen({
  clinic,
  visits,
  initialTab = 'visits',
  selectedLab,
  onClearSelectedLab,
  onOpenClinicSwitcher,
  onOpenVisit,
  onStartBooking,
  onBack,
}: {
  clinic: Clinic;
  visits: readonly Visit[];
  initialTab?: MedicalRecordTab;
  selectedLab?: LabResult | null;
  onClearSelectedLab?: () => void;
  onOpenClinicSwitcher: () => void;
  onOpenVisit: (id: string) => void;
  onStartBooking?: () => void;
  onBack?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<MedicalRecordTab>(initialTab);
  const [activeLab, setActiveLab] = useState<LabResult | null>(selectedLab ?? null);
  const [mediaClinic, setMediaClinic] = useState<Clinic['id']>();
  const [labExportError, setLabExportError] = useState(false);

  useEffect(() => {
    if (selectedLab) setActiveLab(selectedLab);
  }, [selectedLab]);

  const clinicMeta = CLINIC_META[clinic.id];

  const now = Date.now();
  const upcoming = visits.filter((v) => isUpcomingDemoVisit(v, now)).sort(compareDemoVisits);
  const past = visits
    .filter((v) => !isUpcomingDemoVisit(v, now))
    .sort((a, b) => compareDemoVisits(b, a));
  const protocols = visits
    .filter((v) => !!visitProtocol(v))
    .sort((a, b) => compareDemoVisits(b, a));

  const labModalItem = activeLab?.clinicId === clinic.id ? activeLab : null;
  const labs = LAB_RESULTS.filter((lab) => lab.clinicId === clinic.id);

  function closeLabModal() {
    setActiveLab(null);
    setLabExportError(false);
    onClearSelectedLab?.();
  }

  return (
    <View style={styles.container}>
      <LiquidGlassSurface
        variant="glass"
        radius={24}
        style={[styles.topBar, { paddingTop: Math.max(insets.top, SPACING.md) }]}
      >
        <View style={styles.topBarInner}>
          <View style={styles.topRow}>
            {onBack && <Pressable accessibilityRole="button" accessibilityLabel="Назад" onPress={onBack}>
              <Ionicons name="arrow-back" size={23} color={LIQUID_THEME.textPrimary} />
            </Pressable>}
            <Text style={styles.screenTitle}>Медкарта</Text>
            <ClinicSelectorPill clinicName={clinicMeta.name} onPress={onOpenClinicSwitcher} />
          </View>

          <AnimatedSegment
            options={[
              { key: 'visits', label: 'Визиты' },
              { key: 'protocols', label: 'Протоколы' },
              { key: 'labs', label: 'Анализы' },
              { key: 'media', label: 'Медиа' },
            ]}
            value={tab}
            onChange={setTab}
          />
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
        {tab === 'visits' && (
          <>
            {visits.length === 0 ? (
              <EmptyStateView
                icon="calendar-outline"
                title="Записей пока нет"
                description={onStartBooking ? `Запишитесь на приём в ${clinicMeta.name}.` : 'По этой учебной карте визитов пока нет.'}
                actionLabel={onStartBooking ? 'Записаться на приём' : undefined}
                onAction={onStartBooking}
              />
            ) : (
              <>
                <Text style={styles.sectionTitle}>Предстоящие</Text>
                {upcoming.length > 0 ? (
                  <View style={styles.list}>
                    {upcoming.map((visit) => {
                      const srv = getServiceById(visit.serviceId);
                      const doc = getDoctorById(visit.doctorId);
                      return (
                        <LiquidGlassSurface
                          key={visit.id}
                          variant="glass"
                          radius={20}
                          accessibilityRole="button"
                          onPress={() => onOpenVisit(visit.id)}
                        >
                          <View style={styles.cardInner}>
                            <View style={styles.cardBody}>
                              <Text style={styles.cardPrimary}>{srv.title}</Text>
                              <Text style={styles.cardSecondary}>
                                {formatShortDemoDay(visit.day)}, {visit.time} · {doc.shortName} · {doc.cabinet}
                              </Text>
                            </View>
                            <View style={styles.cardRight}>
                              <Text style={styles.price}>{formatPriceKzt(srv.price)}</Text>
                              <StatusBadge label="Запланирован" variant="warning" />
                            </View>
                          </View>
                        </LiquidGlassSurface>
                      );
                    })}
                  </View>
                ) : (
                  <Text style={styles.emptyHint}>Предстоящих визитов пока нет.</Text>
                )}

                <Text style={styles.sectionTitle}>История приёмов</Text>
                {past.length > 0 ? (
                  <View style={styles.list}>
                    {past.map((visit) => {
                      const srv = getServiceById(visit.serviceId);
                      const doc = getDoctorById(visit.doctorId);
                      const hasProtocol = !!visitProtocol(visit);
                      return (
                        <LiquidGlassSurface
                          key={visit.id}
                          variant="glass"
                          radius={20}
                          accessibilityRole="button"
                          onPress={() => onOpenVisit(visit.id)}
                        >
                          <View style={styles.cardInner}>
                            <View style={styles.cardBody}>
                              <Text style={styles.cardPrimary}>{srv.title}</Text>
                              <Text style={styles.cardSecondary}>
                                {formatShortDemoDay(visit.day)}, {visit.time} · {doc.shortName}
                              </Text>
                            </View>
                            <View style={styles.cardRight}>
                              <Text style={styles.price}>{formatPriceKzt(srv.price)}</Text>
                              <StatusBadge
                                label={hasProtocol ? 'Протокол готов' : visit.completed ? 'Завершён' : 'Время прошло'}
                                variant={hasProtocol ? 'success' : 'info'}
                              />
                            </View>
                          </View>
                        </LiquidGlassSurface>
                      );
                    })}
                  </View>
                ) : (
                  <Text style={styles.emptyHint}>Здесь появятся прошедшие и завершённые приёмы.</Text>
                )}
              </>
            )}
          </>
        )}

        {tab === 'protocols' && (
          <>
            {protocols.length === 0 ? (
              <EmptyStateView
                icon="document-text-outline"
                title="Протоколов пока нет"
                description={`После приёма врач заполнит заключение и рекомендации, и они появятся в медкарте ${clinicMeta.name}.`}
                actionLabel={onStartBooking ? 'Записаться на приём' : undefined}
                onAction={onStartBooking}
              />
            ) : (
              <View style={styles.list}>
                {protocols.map((visit) => {
                  const protocol = visitProtocol(visit)!;
                  const srv = getServiceById(visit.serviceId);
                  const doc = getDoctorById(visit.doctorId);
                  return (
                    <LiquidGlassSurface
                      key={visit.id}
                      variant="glass"
                      radius={20}
                      accessibilityRole="button"
                      onPress={() => onOpenVisit(visit.id)}
                    >
                      <View style={styles.cardInner}>
                        <View style={styles.iconBox}>
                          <Ionicons name="document-text-outline" size={20} color={LIQUID_THEME.accentPrimary} />
                        </View>
                        <View style={styles.cardBody}>
                          <Text style={styles.cardPrimary}>{srv.title}</Text>
                          <Text style={styles.cardSecondary} numberOfLines={2}>
                            {formatShortDemoDay(visit.day)} · {doc.shortName} · {protocol.conclusion}
                          </Text>
                        </View>
                        <View style={styles.cardRight}>
                          <StatusBadge label="Готово" variant="success" />
                          <Ionicons name="chevron-forward" size={16} color={LIQUID_THEME.textMuted} />
                        </View>
                      </View>
                    </LiquidGlassSurface>
                  );
                })}
              </View>
            )}
          </>
        )}

        {tab === 'labs' && (
          <View style={styles.list}>
            <Text style={styles.cardSecondary}>Учебные примеры анализов. Данные из MyDoc не загружаются.</Text>
            {labs.map((lab) => (
              <LiquidGlassSurface
                key={lab.id}
                variant="glass"
                radius={20}
                accessibilityRole="button"
                onPress={() => setActiveLab(lab)}
              >
                <View style={styles.cardInner}>
                  <View style={styles.iconBox}>
                    <Ionicons name="flask-outline" size={20} color={LIQUID_THEME.accentPrimary} />
                  </View>
                  <View style={styles.cardBody}>
                    <Text style={styles.cardPrimary}>{lab.title}</Text>
                    <Text style={styles.cardSecondary}>
                      {lab.date} · {lab.doctor}
                    </Text>
                  </View>
                  <View style={styles.cardRight}>
                    <StatusBadge label="Пример" variant="info" />
                    <Ionicons name="chevron-forward" size={16} color={LIQUID_THEME.textMuted} />
                  </View>
                </View>
              </LiquidGlassSurface>
            ))}
          </View>
        )}
        {tab === 'media' && <View style={styles.list}>
          <Text style={styles.cardSecondary}>Фото и видео исследований из MyDoc пока недоступны.</Text>
          {clinic.id === 'north' ? <>
            <LiquidGlassSurface variant="glass" radius={20} accessibilityRole="button"
              onPress={() => setMediaClinic(mediaClinic === clinic.id ? undefined : clinic.id)}>
              <View style={styles.cardInner}>
                <View style={styles.iconBox}><Ionicons name="image-outline" size={20} color={LIQUID_THEME.accentPrimary} /></View>
                <View style={styles.cardBody}><Text style={styles.cardPrimary}>
                  {mediaClinic === clinic.id ? 'Скрыть учебное изображение' : 'Открыть учебное изображение'}
                </Text><Text style={styles.cardSecondary}>Пример предпросмотра файла</Text></View>
              </View>
            </LiquidGlassSurface>
            {mediaClinic === clinic.id && <>
              <Image source={MEDIA.banners.mri} resizeMode="cover" style={styles.previewImage}
                accessibilityLabel="Учебная иллюстрация для предпросмотра" />
              <Text style={styles.cardSecondary}>Иллюстрация приложения без данных пациента.</Text>
            </>}
          </> : <Text style={styles.cardSecondary}>В этой клинике нет учебных медиафайлов.</Text>}
          <Text style={styles.cardSecondary}>Видео не предоставлено для просмотра.</Text>
        </View>}
      </ScrollView>

      {/* Детальный бланк анализа */}
      <Modal
        visible={!!labModalItem}
        transparent
        animationType="slide"
        onRequestClose={closeLabModal}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={styles.modalDismiss} onPress={closeLabModal} />
          <LiquidGlassSurface
            variant="glass"
            radius={28}
            style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, SPACING.xl) }]}
          >
            <View style={styles.sheetInner}>
              <View style={styles.handle} />
              {labModalItem && (
                <>
                  <View style={styles.sheetHeader}>
                    <View style={styles.sheetTitleCol}>
                      <Text style={styles.sheetTitle}>{labModalItem.title}</Text>
                      <Text style={styles.cardSecondary}>
                        {labModalItem.date} · {labModalItem.doctor}
                      </Text>
                    </View>
                    <StatusBadge label="Учебный пример" variant="info" />
                  </View>

                  <View style={styles.indicatorsCard}>
                    {labModalItem.indicators.map((ind, idx) => (
                      <View
                        key={ind.name}
                        style={[styles.indRow, idx > 0 && styles.indRowBorder]}
                      >
                        <View style={styles.indLeft}>
                          <Text style={styles.indName}>{ind.name}</Text>
                          <Text style={styles.indNorm}>Норма: {ind.norm}</Text>
                        </View>
                        <Text style={styles.indValue}>{ind.value}</Text>
                      </View>
                    ))}
                  </View>

                  <LiquidGlassSurface variant="glass" radius={14} accessibilityRole="button" onPress={() => {
                    setLabExportError(false);
                    const text = ['Учебный пример анализа · Синтетические данные', labModalItem.title, labModalItem.date,
                      ...labModalItem.indicators.map(({ name, value }) => `${name}: ${value}`)].join('\n');
                    void exportTextFile(labModalItem.id + '-training.txt', text,
                      { mimeType: 'text/plain', UTI: 'public.plain-text', dialogTitle: 'Учебный анализ' })
                      .catch(() => setLabExportError(true));
                  }}><View style={styles.closeBtnInner}><Text style={styles.cardPrimary}>Скачать учебный анализ</Text></View></LiquidGlassSurface>
                  {labExportError && <Text accessibilityRole="alert" style={styles.cardSecondary}>Не удалось скачать пример.</Text>}

                  <LiquidGlassSurface variant="accent" radius={14} accessibilityRole="button" onPress={closeLabModal}>
                    <View style={styles.closeBtnInner}>
                      <Text style={styles.closeBtnText}>Закрыть</Text>
                    </View>
                  </LiquidGlassSurface>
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
  previewImage: { width: '100%', height: 220, borderRadius: RADIUS.lg },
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
  sectionTitle: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 16,
    marginTop: 4,
  },
  emptyHint: {
    ...TYPOGRAPHY.body,
    color: LIQUID_THEME.textSecondary,
  },
  list: {
    gap: SPACING.md,
  },
  cardInner: {
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: LIQUID_THEME.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  cardPrimary: {
    ...TYPOGRAPHY.cardTitle,
  },
  cardSecondary: {
    ...TYPOGRAPHY.caption,
    color: LIQUID_THEME.textSecondary,
  },
  cardRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  price: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    fontWeight: '700',
    color: LIQUID_THEME.accentPrimary,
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
    gap: SPACING.lg,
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
  indicatorsCard: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: RADIUS.lg,
    paddingHorizontal: 14,
  },
  indRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    gap: SPACING.sm,
  },
  indRowBorder: {
    borderTopWidth: 1,
    borderTopColor: LIQUID_THEME.hairlineDivider,
  },
  indLeft: {
    flex: 1,
    gap: 2,
  },
  indName: {
    fontFamily: FONTS.semibold,
    fontSize: 14,
    fontWeight: '600',
    color: LIQUID_THEME.textPrimary,
  },
  indNorm: {
    ...TYPOGRAPHY.caption,
    color: LIQUID_THEME.textSecondary,
  },
  indValue: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    fontWeight: '700',
    color: LIQUID_THEME.accentPrimary,
  },
  closeBtnInner: {
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: {
    fontFamily: FONTS.semibold,
    fontSize: 15,
    fontWeight: '600',
    color: LIQUID_THEME.bgVoid,
  },
});
