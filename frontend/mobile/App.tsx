import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AppState, Text } from 'react-native';
import {
  bookVisit,
  cancelVisit,
  completeDemoVisit,
  clinics,
  demoVisitId,
  rescheduleVisit,
  saveProtocol,
  visitsForClinic,
} from './demo';
import type { Clinic, Visit } from './demo';
import { loadDemoVisits, persistDemoVisits } from './demo-storage';
import { CatalogScreen, CatalogServices, CatalogStaff, CatalogWindows } from './catalog-screen';
import type { CatalogBranch } from './catalog-screen';
import { Action, Page, ui } from './ui';
import { useAppNavigation } from './app-navigation';
import { DemoProtocolConflict, fetchSharedDemo, SharedDemoAccess } from './shared-demo';
import type { DemoSnapshot } from './shared-demo';
import { RoleTabs } from './role-tabs';
import type { Role, RoleTab } from './role-tabs';
import { ClinicSwitcherSheet, LiquidLightField } from './src/components/ui';
import type { ClinicId, LabResult, QuickLoginPreset, ServiceCategoryId } from './src/data/clinicalData';
import { AuthScreen } from './src/screens/AuthScreen';
import { TestVisit, testVisitEnabled, type TestVisitSession } from './test-visit';
import { MyDocPayments } from './mydoc-payments';
import { PatientHomeScreen } from './src/screens/PatientHomeScreen';
import { BookingScreen } from './src/screens/BookingScreen';
import { MedicalRecordScreen, type MedicalRecordTab } from './src/screens/MedicalRecordScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { DemoBillingScreen } from './src/screens/DemoBillingScreen';
import { DoctorScheduleScreen } from './src/screens/DoctorScheduleScreen';
import { DoctorPatientsScreen } from './src/screens/DoctorPatientsScreen';
import { VisitDetailsScreen } from './src/screens/VisitDetailsScreen';

type Route =
  | { screen: 'auth' | 'shared' | 'test-visit' | 'patients' | 'profile' | 'demo-billing' | 'mydoc-payments' | 'catalog' | 'catalog-online' }
  | { screen: 'test-visit-details'; appointmentId?: number }
  | { screen: 'dashboard'; role: Role; sharedCode?: string; myDoc?: boolean; refresh?: boolean }
  | { screen: 'documents'; initialTab?: MedicalRecordTab; selectedLab?: LabResult }
  | { screen: 'visit'; id: string }
  | { screen: 'booking'; categoryId?: ServiceCategoryId; doctorId?: string; rescheduleVisit?: Visit }
  | { screen: 'catalog-services'; branch: CatalogBranch; online?: boolean }
  | { screen: 'catalog-staff'; branch: CatalogBranch; service: CatalogBranch }
  | { screen: 'catalog-windows'; branch: CatalogBranch; service: CatalogBranch; staff: CatalogBranch }
  | { screen: 'catalog-review'; branch: CatalogBranch; service: CatalogBranch; staff: CatalogBranch; day: string; time: string };

export default function App({ bookingSession }: { bookingSession?: string }) {
  const { routes, go, replace, reset, back, finishFlow, setDraftDirty } = useAppNavigation<Route>({ screen: 'auth' });
  const [selectedClinic, setClinic] = useState<Clinic>(clinics[0]);
  const [doctorId, setDoctorId] = useState<string>('ahmetov');
  const [allowedClinics, setAllowedClinics] = useState<readonly ClinicId[]>(['north', 'city']);
  const [clinicSheetOpen, setClinicSheetOpen] = useState(false);

  const [localVisits, setLocalVisits] = useState<readonly Visit[]>([]);
  const [shared, setShared] = useState<(DemoSnapshot & { code: string })>();
  const [testVisitSession, setTestVisitSession] = useState<TestVisitSession>();
  const [storage, setStorage] = useState<'loading' | 'ready' | 'error'>('loading');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [refreshError, setRefreshError] = useState(false);
  const [, setDemoClock] = useState(Date.now);
  const writing = useRef(false);

  async function reloadDemo() {
    setStorage('loading');
    try {
      setLocalVisits(await loadDemoVisits());
      setStorage('ready');
    } catch {
      setStorage('error');
    }
  }

  useEffect(() => {
    void reloadDemo();
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      clearTimeout(timer);
      const now = Date.now();
      setDemoClock(now);
      timer = setTimeout(tick, 60_000 - (now % 60_000) + 1);
    }
    tick();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') tick();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);

  async function storeVisits(next: readonly Visit[]) {
    if (writing.current || storage !== 'ready') return false;
    writing.current = true;
    setSaving(true);
    setSaveError(false);
    try {
      await persistDemoVisits(next);
      setLocalVisits(next);
      return true;
    } catch {
      setSaveError(true);
      return false;
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  const route = routes[routes.length - 1];
  useEffect(() => {
    if (route.screen === 'auth') setTestVisitSession(undefined);
  }, [route.screen]);
  const dashboard = routes.find((item) => item.screen === 'dashboard');
  const role: Role = dashboard?.role ?? 'patient';
  const myDocCabinet = dashboard?.myDoc === true;
  const sharedCode = dashboard?.sharedCode;
  const activeShared = sharedCode && shared?.code === sharedCode ? shared : undefined;

  const effectiveAllowedClinics: readonly ClinicId[] = activeShared
    ? activeShared.clinicIds
    : allowedClinics;
  const availableClinics = clinics.filter(({ id }) => effectiveAllowedClinics.includes(id));
  const clinic =
    availableClinics.find(({ id }) => id === selectedClinic.id) ?? availableClinics[0] ?? clinics[0];
  const visits = activeShared?.visits ?? localVisits;
  const clinicVisits = visitsForClinic(visits, clinic);

  async function syncShared(update?: Parameters<typeof fetchSharedDemo>[1], onSnapshot?: (snapshot: DemoSnapshot) => void) {
    if (!sharedCode || writing.current) return false;
    writing.current = true;
    setSaving(true);
    setSaveError(false);
    setRefreshError(false);
    try {
      const snapshot = await fetchSharedDemo(sharedCode, update);
      setShared((current) => (current?.code === sharedCode ? { code: sharedCode, ...snapshot } : current));
      onSnapshot?.(snapshot);
      return true;
    } catch (error) {
      if (update) setSaveError(true);
      else setRefreshError(true);
      return error instanceof DemoProtocolConflict ? ('conflict' as const) : false;
    } finally {
      setSaving(false);
      writing.current = false;
    }
  }

  function handleQuickLogin(preset: QuickLoginPreset) {
    setAllowedClinics(preset.allowedClinics);
    if (preset.doctorId) setDoctorId(preset.doctorId);
    const firstAllowed = clinics.find((c) => preset.allowedClinics.includes(c.id)) ?? clinics[0];
    setClinic(firstAllowed);
    setSaveError(false);
    setRefreshError(false);
    go({ screen: 'dashboard', role: preset.role });
  }

  function handleLogout() {
    setShared(undefined);
    setTestVisitSession(undefined);
    setSaveError(false);
    setRefreshError(false);
    reset({ screen: 'auth' });
  }

  function withTabs(selected: RoleTab, content: ReactNode) {
    return (
      <>
        <RoleTabs
          role={role}
          selected={selected}
          source={myDocCabinet ? 'Тестовый доступ · данные MyDoc' : undefined}
          onTab={(tab) => {
            if (tab === selected) return;
            if (tab === 'dashboard') {
              back();
            } else if (selected === 'dashboard') {
              go({ screen: tab } as Route);
            } else {
              replace({ screen: tab } as Route);
            }
          }}
        >
          {content}
        </RoleTabs>
        {!myDocCabinet && <ClinicSwitcherSheet
          visible={clinicSheetOpen}
          clinics={clinics}
          selectedClinicId={clinic.id}
          allowedClinicIds={effectiveAllowedClinics}
          onSelect={(next) => setClinic(next)}
          onClose={() => setClinicSheetOpen(false)}
        />}
      </>
    );
  }

  function myDocPanel(section: 'visits' | 'documents' | 'patients', refreshOnMount = true) {
    return <TestVisit key={section} section={section} session={testVisitSession}
      bottomTabs refreshOnMount={refreshOnMount} onOpen={setTestVisitSession}
      onCatalog={() => go({ screen: 'catalog-online' })}
      onDetails={(appointmentId) => go({ screen: 'test-visit-details', appointmentId })} />;
  }

  if ((sharedCode && !activeShared) || (myDocCabinet && !testVisitSession)) {
    return (
      <Page title="Сессия завершена" onBack={back}>
        <Text style={ui.body}>Вернитесь на экран входа и введите код доступа повторно.</Text>
      </Page>
    );
  }

  function renderScreen(): ReactNode {
  switch (route.screen) {
    case 'auth':
      return (
        <AuthScreen
          storageReady={storage === 'ready'}
          storageError={storage === 'error'}
          onRetryStorage={() => void reloadDemo()}
          onQuickLogin={handleQuickLogin}
          onOpenCatalog={() => go({ screen: 'catalog' })}
          onOpenOnlineAvailability={() => go({ screen: 'catalog-online' })}
          onOpenShared={() => go({ screen: 'shared' })}
          onOpenTestVisit={testVisitEnabled ? () => go({ screen: 'test-visit' }) : undefined}
        />
      );

    case 'test-visit':
    case 'test-visit-details':
      return <TestVisit key={route.screen === 'test-visit-details' ? route.screen + (route.appointmentId ?? '') : route.screen}
        appointmentId={route.screen === 'test-visit-details' ? route.appointmentId : undefined} onBack={back} session={testVisitSession}
        detail={route.screen === 'test-visit-details'} onOpen={(session) => {
          setTestVisitSession(session);
          if (route.screen === 'test-visit') reset({ screen: 'dashboard', role: session.receipt.role, myDoc: true });
        }}
        onCatalog={() => go({ screen: 'catalog-online' })} onDetails={(appointmentId) => go({ screen: 'test-visit-details', appointmentId })} />;

    case 'shared':
      return (
        <SharedDemoAccess
          onBack={back}
          onOpen={(code, snapshot) => {
            setShared({ code, ...snapshot });
            setAllowedClinics(snapshot.clinicIds);
            setDoctorId(snapshot.clinicIds.length === 1 && snapshot.clinicIds[0] === 'north' ? 'karimova' : 'ahmetov');
            setClinic(clinics.find((c) => snapshot.clinicIds.includes(c.id)) ?? clinics[0]);
            setRefreshError(false);
            finishFlow(route, 0, { screen: 'dashboard', role: snapshot.role, sharedCode: code });
          }}
        />
      );

    case 'dashboard':
      if (myDocCabinet) return withTabs('dashboard', myDocPanel('visits', route.refresh ?? false));
      return withTabs(
        'dashboard',
        role === 'patient' ? (
          <PatientHomeScreen
            clinic={clinic}
            visits={clinicVisits}
            onOpenClinicSwitcher={() => setClinicSheetOpen(true)}
            onStartBooking={(opts) =>
              go({ screen: 'booking', categoryId: opts?.categoryId, doctorId: opts?.doctorId })
            }
            onRescheduleVisit={(visit) => go({ screen: 'booking', rescheduleVisit: visit })}
            onCancelVisit={async (visit) => {
              if (role !== 'patient' || visit.clinicId !== clinic.id) return false;
              if (sharedCode) return syncShared({ kind: 'cancel', visitId: visit.id, revision: visit.revision ?? 0,
                clinicId: clinic.id, day: visit.day, time: visit.time });
              const next = cancelVisit(visits, clinic, visit.id);
              return next !== visits && await storeVisits(next);
            }}
            onOpenVisit={(id) => go({ screen: 'visit', id })}
            onOpenRecords={(tab) => go({ screen: 'documents', initialTab: tab })}
            onOpenLabResult={(lab) => go({ screen: 'documents', initialTab: 'labs', selectedLab: lab })}
            onRefreshSync={sharedCode ? () => void syncShared() : undefined}
            onOpenMyDoc={() => go({ screen: 'catalog-online' })}
            syncing={saving}
            syncError={refreshError}
          />
        ) : (
          <DoctorScheduleScreen
            clinic={clinic}
            doctorId={doctorId}
            visits={clinicVisits}
            onOpenClinicSwitcher={() => setClinicSheetOpen(true)}
            onOpenVisit={(id) => go({ screen: 'visit', id })}
            onRefreshSync={sharedCode ? () => void syncShared() : undefined}
            syncing={saving}
            syncError={refreshError}
          />
        ),
      );

    case 'booking': {
      if (myDocCabinet) return withTabs('booking', <CatalogScreen onBack={back} forAvailability bottomTabs
        onBranch={(branch) => go({ screen: 'catalog-services', branch, online: true })} />);
      return (
        <>
          <BookingScreen
            clinic={clinics.find(({ id }) => id === route.rescheduleVisit?.clinicId) ?? clinic}
            visits={visits}
            initialCategoryId={route.categoryId}
            initialDoctorId={route.doctorId}
            rescheduleVisit={route.rescheduleVisit}
            saving={saving}
            saveError={saveError}
            onOpenClinicSwitcher={() => setClinicSheetOpen(true)}
            onBack={back}
            onConfirmBook={async ({ clinic: bookingClinic, day, time, serviceId, doctorId: docId }) => {
              if (role !== 'patient' || !dashboard) return;
              const nextVisits = bookVisit(visits, bookingClinic, day, time, {
                serviceId,
                doctorId: docId,
              });
              if (nextVisits === visits) return;
              let visitId = sharedCode ? undefined : demoVisitId(bookingClinic.id, day, time);
              const saved = sharedCode
                ? await syncShared({ clinicId: bookingClinic.id, day, time, serviceId, doctorId: docId },
                  (snapshot) => { visitId = snapshot.visits.find((visit) =>
                    visit.clinicId === bookingClinic.id && visit.day === day && visit.time === time)?.id; })
                : await storeVisits(nextVisits);
              if (saved !== true || !visitId) return;
              if (finishFlow(route, routes.indexOf(dashboard), { screen: 'visit', id: visitId })) {
                setClinic(bookingClinic);
              }
            }}
            onConfirmReschedule={async ({ clinic: bookingClinic, visitId, day, time }) => {
              if (role !== 'patient' || !dashboard) return;
              const source = route.rescheduleVisit;
              if (!source || source.id !== visitId || source.clinicId !== bookingClinic.id) return;
              const nextVisits = sharedCode ? visits : rescheduleVisit(visits, bookingClinic, visitId, day, time);
              if (!sharedCode && nextVisits === visits) { setSaveError(true); return; }
              const saved = sharedCode
                ? await syncShared({ kind: 'move', clinicId: bookingClinic.id, day, time, visitId, revision: source.revision ?? 0 })
                : await storeVisits(nextVisits);
              if (saved !== true) return;
              const newId = sharedCode ? visitId : demoVisitId(bookingClinic.id, day, time);
              finishFlow(route, routes.indexOf(dashboard), { screen: 'visit', id: newId });
            }}
          />
          <ClinicSwitcherSheet
            visible={clinicSheetOpen}
            clinics={clinics}
            selectedClinicId={clinic.id}
            allowedClinicIds={effectiveAllowedClinics}
            onSelect={(next) => setClinic(next)}
            onClose={() => setClinicSheetOpen(false)}
          />
        </>
      );
    }

    case 'documents':
      if (myDocCabinet) return withTabs('documents', myDocPanel('documents'));
      return withTabs(
        'documents',
        <MedicalRecordScreen
          clinic={clinic}
          visits={clinicVisits}
          initialTab={route.initialTab}
          selectedLab={route.selectedLab}
          onClearSelectedLab={() => replace({ screen: 'documents', initialTab: route.initialTab })}
          onOpenClinicSwitcher={() => setClinicSheetOpen(true)}
          onOpenVisit={(id) => go({ screen: 'visit', id })}
          onStartBooking={role === 'patient' ? () => go({ screen: 'booking' }) : undefined}
          onBack={role === 'doctor' ? back : undefined}
        />,
      );

    case 'patients':
      if (myDocCabinet) return withTabs('patients', myDocPanel('patients'));
      return withTabs(
        'patients',
        <DoctorPatientsScreen
          clinic={clinic}
          visits={clinicVisits}
          onOpenClinicSwitcher={() => setClinicSheetOpen(true)}
          onOpenVisit={(id) => go({ screen: 'visit', id })}
          onOpenRecords={() => go({ screen: 'documents', initialTab: 'labs' })}
        />,
      );

    case 'profile':
      if (myDocCabinet) return withTabs('profile', <Page title="Профиль" badge="Тестовый стенд MyDoc" bottomTabs>
        <Text style={ui.body}>{role === 'doctor' ? 'Тестовый доступ врача' : 'Тестовый доступ пациента'}</Text>
        <Text style={ui.muted}>По коду доступны только согласованные визиты тестовой карты. Личный вход MyDoc через API пока недоступен.</Text>
        {role === 'patient' && <Action label="История платежей MyDoc" onPress={() => go({ screen: 'mydoc-payments' })} />}
        <Text style={ui.muted}>Онлайн-оплата, бонусы и уведомления для этого доступа не подключены.</Text>
        <Action label="Выйти" onPress={handleLogout} />
      </Page>);
      return withTabs(
        'profile',
        <ProfileScreen
          role={role}
          clinic={clinic}
          doctorId={doctorId}
          allowedClinicIds={effectiveAllowedClinics}
          sharedMode={!!sharedCode}
          onOpenClinicSwitcher={() => setClinicSheetOpen(true)}
          onOpenShared={() => go({ screen: 'shared' })}
          onOpenBilling={() => go({ screen: 'demo-billing' })}
          onOpenMyDoc={testVisitEnabled ? () => go({ screen: 'test-visit' }) : undefined}
          onLogout={handleLogout}
        />,
      );

    case 'demo-billing':
      return role === 'patient' && dashboard ? <DemoBillingScreen clinicId={clinic.id} onBack={back} /> : null;

    case 'mydoc-payments':
      return myDocCabinet && role === 'patient' && testVisitSession ? <MyDocPayments code={testVisitSession.code} onBack={back} /> : null;

    case 'visit': {
      const visit = clinicVisits.find((item) => item.id === route.id);
      if (!visit) {
        return (
          <Page title="Приём не найден" onBack={back}>
            <Text style={ui.body}>Выберите другой визит из расписания или медкарты.</Text>
          </Page>
        );
      }
      return (
        <VisitDetailsScreen
          key={visit.id}
          role={role}
          clinic={clinic}
          visit={visit}
          history={clinicVisits.filter((item) => item.id !== visit.id)}
          saving={saving}
          onBack={back}
          onDraftDirty={setDraftDirty}
          onReload={sharedCode ? async () => (await syncShared()) === true : undefined}
          onHistory={(id) => go({ screen: 'visit', id })}
          onComplete={() => {
            if (role !== 'doctor' || visit.clinicId !== clinic.id) return Promise.resolve(false);
            return sharedCode ? syncShared({ kind: 'complete', visitId: visit.id, revision: visit.revision ?? 0,
              clinicId: clinic.id, day: visit.day, time: visit.time }) : storeVisits(completeDemoVisit(visits, clinic, visit.id));
          }}
          onSave={(draft, revision) => {
            if (role !== 'doctor') return Promise.resolve(false);
            return sharedCode
              ? syncShared({
                  kind: 'protocol',
                  visitId: visit.id,
                  clinicId: clinic.id,
                  day: visit.day,
                  time: visit.time,
                  protocolFields: draft,
                  revision: revision ?? 0,
                })
              : storeVisits(saveProtocol(visits, clinic, visit.id, draft));
          }}
        />
      );
    }

    case 'catalog':
    case 'catalog-online':
      return (
        <CatalogScreen
          onBack={back}
          forAvailability={route.screen === 'catalog-online'}
          onBranch={(branch) =>
            go({ screen: 'catalog-services', branch, online: route.screen === 'catalog-online' })
          }
        />
      );

    case 'catalog-services':
      return (
        <CatalogServices
          key={route.branch.id + ':' + !!route.online}
          branch={route.branch}
          online={route.online}
          onBack={back}
          onOnline={() => go({ screen: 'catalog-services', branch: route.branch, online: true })}
          onService={(service) => go({ screen: 'catalog-staff', branch: route.branch, service })}
        />
      );

    case 'catalog-staff':
      return (
        <CatalogStaff
          branch={route.branch}
          service={route.service}
          onBack={back}
          onStaff={(staff) =>
            go({ screen: 'catalog-windows', branch: route.branch, service: route.service, staff })
          }
        />
      );

    case 'catalog-windows':
    case 'catalog-review':
      return (
        <CatalogWindows
          branch={route.branch}
          service={route.service}
          staff={route.staff}
          bookingSession={bookingSession}
          testReceipt={testVisitSession?.receipt}
          testBooking={testVisitSession?.receipt.booking}
          testBookingCode={testVisitSession?.receipt.booking ? testVisitSession.code : undefined}
          onOpenTestVisit={() => go({ screen: 'test-visit-details' })}
          onOpenVisits={() => {
            if (myDocCabinet) reset({ screen: 'dashboard', role, myDoc: true, refresh: true });
            else go({ screen: 'test-visit' });
          }}
          review={route.screen === 'catalog-review' ? route : undefined}
          onBack={back}
          onReview={(day, time) => go({ ...route, screen: 'catalog-review', day, time })}
        />
      );
  }
  }

  return <LiquidLightField>{renderScreen()}</LiquidLightField>;
}
