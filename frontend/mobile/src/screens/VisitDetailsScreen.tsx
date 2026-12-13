import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  demoProtocolFields,
  emptyDemoProtocol,
  formatDemoDay,
  formatShortDemoDay,
  isUpcomingDemoVisit,
  parseDemoProtocol,
  protocolFieldLimit,
  visitProtocol,
  type Clinic,
  type DemoProtocol,
  type Visit,
} from '../../demo';
import {
  CLINIC_META,
  PRIMARY_PATIENT,
  formatPriceKzt,
  getDoctorById,
  getServiceById,
} from '../data/clinicalData';
import { LiquidGlassSurface, SmartAvatar, StatusBadge } from '../components/ui';
import { exportDemoProtocol } from '../../protocol-export';
import { openDemoCalendar } from '../../demo-calendar';
import { VisitQuestions } from '../../visit-questions';
import { FONTS, LIQUID_THEME, RADIUS, SPACING, TYPOGRAPHY } from '../theme/tokens';

export function VisitDetailsScreen({
  role,
  clinic,
  visit,
  history,
  saving,
  onSave,
  onComplete,
  onReload,
  onHistory,
  onBack,
  onDraftDirty,
  sharedCode,
}: {
  role: 'patient' | 'doctor';
  clinic: Clinic;
  visit: Visit;
  history: readonly Visit[];
  saving: boolean;
  onSave: (draft: DemoProtocol, revision?: number) => Promise<boolean | 'conflict'>;
  onComplete: () => Promise<boolean | 'conflict'>;
  onReload?: () => Promise<boolean>;
  onHistory: (id: string) => void;
  onBack: () => void;
  onDraftDirty: (dirty: boolean) => void;
  sharedCode?: string;
}) {
  const insets = useSafeAreaInsets();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(emptyDemoProtocol);
  const [baseRevision, setBaseRevision] = useState<number>();
  const [saveError, setSaveError] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [comparison, setComparison] = useState<'ready' | 'failed'>();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const [openingCalendar, setOpeningCalendar] = useState(false);
  const [calendarError, setCalendarError] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState(false);

  const isDoctor = role === 'doctor';
  const saved = visitProtocol(visit);
  const validDraft = parseDemoProtocol(draft);
  const previousVisits = history.filter((item) => !isUpcomingDemoVisit(item));
  const upcoming = isUpcomingDemoVisit(visit);

  const clinicMeta = CLINIC_META[clinic.id];
  const service = getServiceById(visit.serviceId);
  const doctor = getDoctorById(visit.doctorId);

  return (
    <View style={styles.container}>
      <LiquidGlassSurface
        variant="glass"
        radius={24}
        style={[styles.topBar, { paddingTop: Math.max(insets.top, SPACING.md) }]}
      >
        <View style={styles.topBarInner}>
          <LiquidGlassSurface
            variant="glass"
            radius={18}
            accessibilityRole="button"
            accessibilityLabel="Назад"
            onPress={onBack}
            style={styles.backBtn}
          >
            <View style={styles.backBtnInner}>
              <Ionicons name="arrow-back" size={20} color={LIQUID_THEME.textPrimary} />
            </View>
          </LiquidGlassSurface>
          <View style={styles.topTitles}>
            <Text style={styles.headerTitle}>Детали приёма</Text>
            <Text style={styles.mutedText}>Учебный визит</Text>
            <Text style={styles.headerSub}>
              {clinicMeta.name} · {clinicMeta.branch}
            </Text>
          </View>
          <StatusBadge
            label={saved ? 'Протокол готов' : visit.completed ? 'Завершён' : upcoming ? 'Запланирован' : 'Время прошло'}
            variant={saved || visit.completed ? 'success' : upcoming ? 'warning' : 'info'}
          />
        </View>
      </LiquidGlassSurface>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, SPACING.xl) },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {/* Карточка приёма */}
        <LiquidGlassSurface variant="glass" radius={22}>
          <View style={styles.cardInner}>
            <View style={styles.dateRow}>
              <Ionicons name="calendar-outline" size={20} color={LIQUID_THEME.accentPrimary} />
              <Text style={styles.dateTitle}>
                {formatDemoDay(visit.day)}, {visit.time}
              </Text>
            </View>

            <View style={styles.doctorRow}>
              <SmartAvatar size={48} source={doctor.photoUri} name={doctor.fullName} />
              <View style={styles.doctorInfo}>
                <Text style={styles.doctorName}>{doctor.fullName}</Text>
                <Text style={styles.doctorMeta}>
                  {doctor.specialty} · {doctor.cabinet}
                </Text>
              </View>
              <Text style={styles.priceText}>{formatPriceKzt(service.price)}</Text>
            </View>

            <View style={styles.servicePill}>
              <Text style={styles.serviceText}>
                {service.title} ({service.durationMinutes} мин)
              </Text>
            </View>

            {isDoctor && !saved && !visit.completed && !editing && <LiquidGlassSurface variant="glass" radius={12}
              accessibilityRole="button" disabled={saving || completing} onPress={async () => {
                setCompleting(true);
                setCompleteError(false);
                try { setCompleteError(await onComplete() !== true); } finally { setCompleting(false); }
              }}>
              <View style={styles.secondaryBtnInner}><Text style={styles.secondaryBtnText}>
                {completing ? 'Сохраняем статус…' : 'Завершить учебный приём'}
              </Text></View>
            </LiquidGlassSurface>}
            {completeError && !visit.completed && <Text accessibilityRole="alert" style={styles.mutedText}>
              Не удалось сохранить статус. Обновите визит и повторите проверку.
            </Text>}

            {!isDoctor && !upcoming && !saved && (
              <Text style={styles.mutedText}>
                {visit.completed ? 'Врач завершил учебный приём. Протокол ещё не добавлен.' :
                  'Время приёма прошло. Протокол ещё не добавлен.'}
              </Text>
            )}

            {!isDoctor && upcoming && (
              <View style={styles.calendarBox}>
                {!!sharedCode && <Text style={styles.cardHeading}>Подготовка к визиту</Text>}
                <LiquidGlassSurface
                  variant="glass"
                  radius={12}
                  accessibilityRole="button"
                  accessibilityLabel="Добавить в календарь"
                  disabled={openingCalendar}
                  onPress={async () => {
                    setOpeningCalendar(true);
                    setCalendarError(false);
                    try {
                      await openDemoCalendar(clinic, visit);
                    } catch {
                      setCalendarError(true);
                    } finally {
                      setOpeningCalendar(false);
                    }
                  }}
                >
                  <View style={styles.secondaryBtnInner}>
                    <Ionicons name="calendar-outline" size={18} color={LIQUID_THEME.accentPrimary} />
                    <Text style={styles.secondaryBtnText}>Добавить в календарь</Text>
                  </View>
                </LiquidGlassSurface>
                {calendarError && (
                  <Text accessibilityRole="alert" style={styles.errorText}>
                    Не удалось открыть системный календарь.
                  </Text>
                )}
                {!!sharedCode && <VisitQuestions key={sharedCode} code={sharedCode}
                  server={process.env.EXPO_PUBLIC_CATALOG_URL ?? 'demo'} branchId={clinic.id} appointmentId={visit.id} />}
              </View>
            )}
          </View>
        </LiquidGlassSurface>

        {/* Карточка пациента и история для врача */}
        {isDoctor && !editing && (
          <LiquidGlassSurface variant="glass" radius={22}>
            <View style={styles.cardInner}>
              <Text style={styles.cardHeading}>Пациент</Text>
              <View style={styles.patientHeader}>
                <SmartAvatar size={40} name={PRIMARY_PATIENT.fullName} />
                <View style={styles.doctorInfo}>
                  <Text style={styles.doctorName}>{PRIMARY_PATIENT.fullName}</Text>
                  <Text style={styles.doctorMeta}>
                    Учебная карта {PRIMARY_PATIENT.iin} · {PRIMARY_PATIENT.age} года
                  </Text>
                </View>
              </View>

              <Pressable
                accessibilityRole="button"
                onPress={() => setHistoryOpen((prev) => !prev)}
                style={styles.accordionHeader}
              >
                <Text style={styles.accordionTitle}>
                  История обращений ({previousVisits.length})
                </Text>
                <Ionicons
                  name={historyOpen ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={LIQUID_THEME.textSecondary}
                />
              </Pressable>

              {historyOpen && (
                <View style={styles.historyList}>
                  {previousVisits.length > 0 ? (
                    previousVisits.map((item) => {
                      const itemSrv = getServiceById(item.serviceId);
                      return (
                        <Pressable
                          key={item.id}
                          accessibilityRole="button"
                          onPress={() => onHistory(item.id)}
                          style={styles.historyRow}
                        >
                          <View style={styles.historyInfo}>
                            <Text style={styles.historyTitle}>{itemSrv.title}</Text>
                            <Text style={styles.historySub}>
                              {formatShortDemoDay(item.day)}, {item.time}
                            </Text>
                          </View>
                          <Ionicons name="chevron-forward" size={16} color={LIQUID_THEME.textMuted} />
                        </Pressable>
                      );
                    })
                  ) : (
                    <Text style={styles.mutedText}>
                      Других завершённых визитов в этой клинике пока нет.
                    </Text>
                  )}
                </View>
              )}
            </View>
          </LiquidGlassSurface>
        )}

        {/* Протокол осмотра */}
        <LiquidGlassSurface variant="glass" radius={22}>
          <View style={styles.cardInner}>
            <Text style={styles.cardHeading}>Учебный протокол</Text>

            {editing ? (
              <View style={styles.form}>
                <Text style={styles.mutedText}>
                  {saved
                    ? 'Обновление протокола сразу отобразится в медкарте пациента.'
                    : 'Заполните обязательное поле «Заключение», чтобы завершить приём.'}
                </Text>

                {demoProtocolFields.map(({ key, label }) => (
                  <View key={key} style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>
                      {label}
                      {key === 'conclusion' ? ' *' : ''}
                    </Text>
                    <TextInput
                      accessibilityLabel={label}
                      multiline
                      editable={!saving}
                      value={draft[key]}
                      maxLength={protocolFieldLimit}
                      placeholder={`Введите ${label.toLowerCase()}…`}
                      placeholderTextColor={LIQUID_THEME.textMuted}
                      style={styles.textArea}
                      onChangeText={(text) => {
                        const next = { ...draft, [key]: text };
                        setDraft(next);
                        onDraftDirty(
                          demoProtocolFields.some(
                            ({ key: field }) => next[field].trim() !== (saved?.[field]?.trim() ?? ''),
                          ),
                        );
                      }}
                    />
                  </View>
                ))}

                {saveError && (
                  <View style={styles.errorBox} accessibilityRole="alert">
                    <Ionicons name="alert-circle-outline" size={16} color={LIQUID_THEME.dangerText} />
                    <Text style={styles.errorText}>
                      Не удалось сохранить протокол. Текст сохранён в форме, попробуйте повторно.
                    </Text>
                  </View>
                )}

                {conflict && (
                  <View style={styles.conflictBox}>
                    <Text accessibilityRole="alert" style={styles.errorText}>
                      Протокол изменился в другом кабинете. Ваш черновик сохранён в форме.
                    </Text>
                    {comparison === 'failed' && (
                      <Text style={styles.mutedText}>Не удалось загрузить сохранённую версию.</Text>
                    )}
                    {comparison === 'ready' ? (
                      <>
                        <Text style={styles.cardHeading}>Сохранённая версия</Text>
                        {saved && <ProtocolFields protocol={saved} />}
                        <LiquidGlassSurface
                          variant="glass"
                          radius={12}
                          disabled={saving}
                          onPress={() => {
                            setBaseRevision(visit.revision);
                            setComparison(undefined);
                            setConflict(false);
                          }}
                        >
                          <View style={styles.secondaryBtnInner}>
                            <Text style={styles.secondaryBtnText}>Продолжить со своим черновиком</Text>
                          </View>
                        </LiquidGlassSurface>
                      </>
                    ) : (
                      onReload && (
                        <LiquidGlassSurface
                          variant="glass"
                          radius={12}
                          disabled={saving}
                          onPress={async () => setComparison((await onReload()) ? 'ready' : 'failed')}
                        >
                          <View style={styles.secondaryBtnInner}>
                            <Text style={styles.secondaryBtnText}>Сверить сохранённую версию</Text>
                          </View>
                        </LiquidGlassSurface>
                      )
                    )}
                  </View>
                )}

                <LiquidGlassSurface
                  variant="accent"
                  radius={14}
                  accessibilityRole="button"
                  accessibilityLabel="Сохранить протокол"
                  disabled={saving || conflict || !validDraft}
                  onPress={async () => {
                    if (!validDraft || conflict) return;
                    setSaveError(false);
                    const outcome = await onSave(validDraft, baseRevision);
                    if (outcome !== true) {
                      if (outcome === 'conflict') {
                        setConflict(true);
                        setComparison(undefined);
                      } else {
                        setSaveError(true);
                      }
                      return;
                    }
                    onDraftDirty(false);
                    setEditing(false);
                  }}
                >
                  <View style={styles.primaryBtnInner}>
                    <Text style={[styles.primaryBtnText, (saving || conflict || !validDraft) && styles.primaryBtnDisabled]}>
                      {saving ? 'Сохраняем протокол…' : 'Сохранить протокол'}
                    </Text>
                  </View>
                </LiquidGlassSurface>

                <Pressable
                  accessibilityRole="button"
                  disabled={saving}
                  onPress={() => {
                    onDraftDirty(false);
                    setEditing(false);
                  }}
                  style={styles.cancelLink}
                >
                  <Text style={styles.cancelLinkText}>Отменить правку</Text>
                </Pressable>
              </View>
            ) : (
              <>
                {saved ? (
                  <ProtocolFields protocol={saved} />
                ) : (
                  <Text style={styles.mutedText}>Протокол ещё не заполнен.</Text>
                )}

                {!isDoctor && !!saved && (
                  <View style={styles.exportWrap}>
                    {exportError && (
                      <Text accessibilityRole="alert" style={styles.errorText}>
                        Не удалось выгрузить файл протокола. Попробуйте ещё раз.
                      </Text>
                    )}
                    <LiquidGlassSurface
                      variant="glass"
                      radius={12}
                      accessibilityRole="button"
                      accessibilityLabel="Скачать протокол"
                      disabled={exporting}
                      onPress={async () => {
                        setExporting(true);
                        setExportError(false);
                        try {
                          await exportDemoProtocol(clinic, visit);
                        } catch {
                          setExportError(true);
                        } finally {
                          setExporting(false);
                        }
                      }}
                    >
                      <View style={styles.secondaryBtnInner}>
                        <Ionicons name="download-outline" size={18} color={LIQUID_THEME.accentPrimary} />
                        <Text style={styles.secondaryBtnText}>
                          {exporting ? 'Подготовка файла…' : 'Скачать протокол'}
                        </Text>
                      </View>
                    </LiquidGlassSurface>
                  </View>
                )}

                {isDoctor && (
                  <LiquidGlassSurface
                    variant="accent"
                    radius={14}
                    accessibilityRole="button"
                    accessibilityLabel={saved ? 'Изменить протокол' : 'Заполнить протокол'}
                    onPress={() => {
                      setDraft(saved ?? emptyDemoProtocol());
                      setBaseRevision(visit.revision);
                      setSaveError(false);
                      setConflict(false);
                      setComparison(undefined);
                      setEditing(true);
                    }}
                  >
                    <View style={styles.primaryBtnInner}>
                      <Text style={styles.primaryBtnText}>
                        {saved ? 'Изменить протокол' : 'Заполнить протокол'}
                      </Text>
                    </View>
                  </LiquidGlassSurface>
                )}
              </>
            )}
          </View>
        </LiquidGlassSurface>
      </ScrollView>
    </View>
  );
}

function ProtocolFields({ protocol }: { protocol: DemoProtocol }) {
  return (
    <View style={styles.protocolFields}>
      {demoProtocolFields
        .filter(({ key }) => protocol[key])
        .map(({ key, label }) => (
          <View key={key} style={styles.protocolItem}>
            <Text style={styles.protocolLabel}>{label}</Text>
            <Text selectable style={styles.protocolValue}>
              {protocol[key]}
            </Text>
          </View>
        ))}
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
  topTitles: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  headerTitle: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 18,
  },
  headerSub: {
    ...TYPOGRAPHY.caption,
    color: LIQUID_THEME.textSecondary,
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
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  cardHeading: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 16,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  dateTitle: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 18,
  },
  doctorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  doctorInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  doctorName: {
    ...TYPOGRAPHY.cardTitle,
  },
  doctorMeta: {
    ...TYPOGRAPHY.caption,
    color: LIQUID_THEME.textSecondary,
  },
  priceText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    fontWeight: '700',
    color: LIQUID_THEME.accentPrimary,
  },
  servicePill: {
    backgroundColor: LIQUID_THEME.accentSoft,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: 10,
    alignSelf: 'flex-start',
  },
  serviceText: {
    ...TYPOGRAPHY.caption,
    color: LIQUID_THEME.textPrimary,
  },
  mutedText: {
    ...TYPOGRAPHY.body,
    fontSize: 13,
    color: LIQUID_THEME.textSecondary,
  },
  calendarBox: {
    gap: SPACING.sm,
  },
  patientHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: LIQUID_THEME.hairlineDivider,
  },
  accordionTitle: {
    ...TYPOGRAPHY.cardTitle,
    fontSize: 14,
  },
  historyList: {
    gap: SPACING.sm,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: RADIUS.md,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  historyInfo: {
    flex: 1,
    gap: 2,
  },
  historyTitle: {
    ...TYPOGRAPHY.cardTitle,
    fontSize: 14,
  },
  historySub: {
    ...TYPOGRAPHY.caption,
    color: LIQUID_THEME.textSecondary,
  },
  form: {
    gap: SPACING.md,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    ...TYPOGRAPHY.caption,
    color: LIQUID_THEME.textSecondary,
  },
  textArea: {
    fontFamily: FONTS.regular,
    minHeight: 88,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: LIQUID_THEME.rimSideSoft,
    backgroundColor: LIQUID_THEME.bgSurfaceElevated,
    padding: SPACING.md,
    fontSize: 14,
    color: LIQUID_THEME.textPrimary,
    textAlignVertical: 'top',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: LIQUID_THEME.dangerBg,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
  },
  errorText: {
    ...TYPOGRAPHY.caption,
    color: LIQUID_THEME.dangerText,
    flex: 1,
  },
  conflictBox: {
    backgroundColor: LIQUID_THEME.warningBg,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  primaryBtnInner: {
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontFamily: FONTS.semibold,
    fontSize: 15,
    fontWeight: '600',
    color: LIQUID_THEME.bgVoid,
  },
  primaryBtnDisabled: {
    color: LIQUID_THEME.textMuted,
  },
  secondaryBtnInner: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
  },
  secondaryBtnText: {
    fontFamily: FONTS.semibold,
    fontSize: 14,
    fontWeight: '600',
    color: LIQUID_THEME.textPrimary,
  },
  cancelLink: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  cancelLinkText: {
    ...TYPOGRAPHY.caption,
    fontSize: 14,
    color: LIQUID_THEME.textSecondary,
  },
  exportWrap: {
    gap: SPACING.sm,
  },
  protocolFields: {
    gap: SPACING.md,
  },
  protocolItem: {
    gap: 2,
    backgroundColor: 'rgba(255,255,255,0.05)',
    padding: SPACING.md,
    borderRadius: RADIUS.md,
  },
  protocolLabel: {
    ...TYPOGRAPHY.micro,
    color: LIQUID_THEME.accentPrimary,
    textTransform: 'uppercase',
  },
  protocolValue: {
    ...TYPOGRAPHY.body,
  },
});
