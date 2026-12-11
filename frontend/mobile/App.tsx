import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { bookVisit, clinics, demoVisitId, freeSlots, saveProtocol, upcomingDemoDays, visitsForClinic } from './demo';
import type { Clinic, Visit } from './demo';
import { loadDemoVisits, persistDemoVisits } from './demo-storage';
import { Booking, ClinicPicker, DemoClinicOptions, DemoDocuments, DemoRoles, DoctorHome, VisitDetails, VisitList } from './screens';
import type { DemoBookingStep, Role } from './screens';
import { PatientHome } from './patient-home';
import { CatalogScreen, CatalogServices, CatalogStaff, CatalogWindows } from './catalog-screen';
import type { CatalogBranch } from './catalog-screen';
import { Action, LinkCard, Page, Symbol, ui } from './ui';
import { colors, spacing } from './theme';
import { useAppNavigation } from './app-navigation';
import { DemoProtocolConflict, fetchSharedDemo, SharedDemoAccess } from './shared-demo';
import type { DemoSnapshot } from './shared-demo';
import { RoleTabs } from './role-tabs';
import type { RoleTab } from './role-tabs';

type Route =
  | { screen: 'welcome' | 'demo' | 'shared' | 'clinics' | 'booking-clinic' | 'visits' | 'documents' | 'profile' | 'clinic-options' | 'catalog' | 'catalog-online' }
  | { screen: 'dashboard'; role: Role; sharedCode?: string }
  | { screen: 'visit'; id: string }
  | { screen: 'booking'; clinic: Clinic; step: DemoBookingStep; day?: string; time?: string }
  | { screen: 'catalog-services'; branch: CatalogBranch; online?: boolean }
  | { screen: 'catalog-staff'; branch: CatalogBranch; service: CatalogBranch }
  | { screen: 'catalog-windows'; branch: CatalogBranch; service: CatalogBranch; staff: CatalogBranch }
  | { screen: 'catalog-review'; branch: CatalogBranch; service: CatalogBranch; staff: CatalogBranch; day: string; time: string };

export default function App({ bookingSession }: { bookingSession?: string }) {
  const { routes, go, replace, back, finishFlow, setDraftDirty } = useAppNavigation<Route>({ screen: 'welcome' });
  const [selectedClinic, setClinic] = useState<Clinic>(clinics[0]);
  const [localVisits, setLocalVisits] = useState<readonly Visit[]>([]);
  const [shared, setShared] = useState<(DemoSnapshot & { code: string })>();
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

  useEffect(() => { void reloadDemo(); }, []);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      clearTimeout(timer);
      const now = Date.now();
      setDemoClock(now);
      timer = setTimeout(tick, 60_000 - now % 60_000 + 1);
    }
    tick();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') tick(); });
    return () => { clearTimeout(timer); subscription.remove(); };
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
  const dashboard = routes.find((item) => item.screen === 'dashboard');
  const role = dashboard?.role ?? 'patient';
  const sharedCode = dashboard?.sharedCode;
  const activeShared = sharedCode && shared?.code === sharedCode ? shared : undefined;
  const availableClinics = activeShared ? clinics.filter(({ id }) => activeShared.clinicIds.includes(id)) : clinics;
  const clinic = availableClinics.find(({ id }) => id === selectedClinic.id) ?? availableClinics[0];
  const visits = activeShared?.visits ?? localVisits;
  const clinicVisits = visitsForClinic(visits, clinic);
  const chooseClinic = () => go({ screen: 'clinics' });
  const openBooking = () => go({ screen: 'booking-clinic' });
  const openShared = () => go({ screen: 'shared' });
  const sync = sharedCode ? { saving, refreshError, onRefresh: () => void syncShared() } : undefined;

  function withTabs(selected: RoleTab, content: ReactNode) {
    return <RoleTabs role={role} selected={selected} onTab={(tab) => {
      if (tab === selected) return;
      if (tab === 'dashboard') back();
      else if (selected === 'dashboard') go({ screen: tab });
      else replace({ screen: tab });
    }}>{content}</RoleTabs>;
  }

  async function syncShared(update?: Parameters<typeof fetchSharedDemo>[1]) {
    if (!sharedCode || writing.current) return false;
    writing.current = true;
    setSaving(true);
    setSaveError(false);
    setRefreshError(false);
    try {
      const snapshot = await fetchSharedDemo(sharedCode, update);
      setShared((current) => current?.code === sharedCode ? { code: sharedCode, ...snapshot } : current);
      return true;
    } catch (error) {
      if (update) setSaveError(true);
      else setRefreshError(true);
      return error instanceof DemoProtocolConflict ? 'conflict' as const : false;
    } finally {
      setSaving(false);
      writing.current = false;
    }
  }

  if (sharedCode && !activeShared) {
    return <Page title="Учебная сессия закрыта" onBack={back}>
      <Text style={ui.body}>Вернитесь к выбору кабинета и введите код заново.</Text>
    </Page>;
  }

  switch (route.screen) {
    case 'welcome':
      return (
        <Page title="Клиники и приём" badge="">
          <View style={[ui.card, styles.catalog]}>
            <Symbol name="calendar-outline" />
            <Text style={ui.body}>Посмотрите свободные окна в филиалах MyDoc. Для просмотра вход не нужен.</Text>
            <Action label="Найти время приёма" variant="primary" icon="arrow-forward"
              onPress={() => go({ screen: 'catalog-online' })} />
          </View>
          <Action label="Открыть каталог услуг" icon="medical-outline" onPress={() => go({ screen: 'catalog' })} />
          <LinkCard title="Учебные кабинеты" description="Запись пациента и расписание врача на вымышленных данных"
            icon="people-outline" onPress={() => go({ screen: 'demo' })} />
        </Page>
      );
    case 'demo':
      if (storage !== 'ready') {
        return <Page title="Учебные кабинеты" onBack={back}>
          <Text accessibilityLiveRegion="polite" style={ui.body}>{storage === 'loading'
            ? 'Загружаем учебные записи…' : 'Не удалось открыть учебные записи на этом устройстве.'}</Text>
          {storage === 'error' && <Action label="Повторить загрузку" onPress={() => void reloadDemo()} />}
          <Action label="Совместная проверка" variant="subtle" onPress={openShared} />
        </Page>;
      }
      return <DemoRoles onBack={back} onRole={(next) => go({ screen: 'dashboard', role: next })} onShared={openShared} />;
    case 'shared':
      return <SharedDemoAccess onBack={back} onOpen={(code, snapshot) => {
        setShared({ code, ...snapshot });
        setClinic(clinics[0]);
        setRefreshError(false);
        go({ screen: 'dashboard', role: snapshot.role, sharedCode: code });
      }} />;
    case 'dashboard': {
      return withTabs('dashboard', role === 'patient' ? (
        <PatientHome clinic={clinic} visits={clinicVisits} onBack={back} onClinic={chooseClinic}
          sync={sync}
          onBook={openBooking}
          onOpen={(id) => go({ screen: 'visit', id })} />
      ) : (
        <DoctorHome clinic={clinic} visits={clinicVisits} onBack={back} onClinic={chooseClinic}
          sync={sync}
          onOpen={(id) => go({ screen: 'visit', id })} />
      ));
    }
    case 'catalog':
    case 'catalog-online':
      return <CatalogScreen onBack={back} forAvailability={route.screen === 'catalog-online'}
        onBranch={(branch) => go({ screen: 'catalog-services', branch, online: route.screen === 'catalog-online' })} />;
    case 'catalog-services':
      return <CatalogServices key={route.branch.id + ':' + !!route.online}
        branch={route.branch} online={route.online} onBack={back}
        onOnline={() => go({ screen: 'catalog-services', branch: route.branch, online: true })}
        onService={(service) => go({ screen: 'catalog-staff', branch: route.branch, service })} />;
    case 'catalog-staff':
      return <CatalogStaff branch={route.branch} service={route.service} onBack={back}
        onStaff={(staff) => go({ screen: 'catalog-windows', branch: route.branch, service: route.service, staff })} />;
    case 'catalog-windows':
    case 'catalog-review':
      return <CatalogWindows branch={route.branch} service={route.service} staff={route.staff}
        bookingSession={bookingSession}
        review={route.screen === 'catalog-review' ? route : undefined} onBack={back}
        onReview={(day, time) => go({ ...route, screen: 'catalog-review', day, time })} />;
    case 'clinics':
      return <ClinicPicker availableClinics={availableClinics} onBack={back} onSelect={(next) => {
        setClinic(next);
        back();
      }} />;
    case 'booking-clinic':
      return <ClinicPicker booking availableClinics={availableClinics} onBack={back} onSelect={(next) => {
        go({ screen: 'booking', clinic: next, step: 'service' });
      }} />;
    case 'booking': {
      const bookingClinic = route.clinic;
      const day = route.day;
      const slots = day ? freeSlots(visits, bookingClinic, day) : [];
      const next = { service: 'doctor', doctor: 'date' } as const;
      return <Booking step={route.step} day={day} days={upcomingDemoDays()} time={route.time} clinic={bookingClinic} slots={slots}
        saving={saving} saveError={saveError} onBack={back}
        onNext={() => {
          if (route.step === 'service' || route.step === 'doctor') {
            go({ screen: 'booking', clinic: bookingClinic, step: next[route.step] });
          }
        }}
        onDay={(selectedDay) => go({ ...route, step: 'time', day: selectedDay })}
        onTime={(time) => {
          setSaveError(false);
          go({ ...route, step: 'review', time });
        }}
        onBook={async (time) => {
          if (role !== 'patient' || !dashboard || !day) return;
          const nextVisits = bookVisit(visits, bookingClinic, day, time);
          if (nextVisits === visits) return;
          const saved = sharedCode ? await syncShared({ clinicId: bookingClinic.id, day, time })
            : await storeVisits(nextVisits);
          if (saved !== true) return;
          if (finishFlow(route, routes.indexOf(dashboard), { screen: 'visit', id: demoVisitId(bookingClinic.id, day, time) })) {
            setClinic(bookingClinic);
          }
        }} />;
    }
    case 'visits':
      return withTabs('visits', <VisitList clinic={clinic} visits={clinicVisits} onBack={back} sync={sync}
        onOpen={(id) => go({ screen: 'visit', id })} onBook={openBooking} onClinic={chooseClinic} />);
    case 'documents':
      return withTabs('documents', <DemoDocuments clinic={clinic} visits={clinicVisits} onBack={back} role={role} sync={sync}
        onOpen={(id) => go({ screen: 'visit', id })} />);
    case 'profile':
      return withTabs('profile', <Page title="Профиль" subtitle={role === 'doctor' ? clinic.doctor : 'Учебный пациент'} onBack={back}>
        <LinkCard title={clinic.name} description={clinic.branch} icon="business-outline" onPress={chooseClinic} />
        <Text style={ui.body}>{sharedCode ? 'Записи хранятся на учебном сервере.' : 'Записи хранятся на этом устройстве.'}</Text>
        <LinkCard title="Платежи и уведомления" description="Доступность в учебном кабинете"
          icon="wallet-outline" onPress={() => go({ screen: 'clinic-options' })} />
      </Page>);
    case 'clinic-options':
      return <DemoClinicOptions clinic={clinic} onBack={back} />;
    case 'visit': {
      const visit = clinicVisits.find((item) => item.id === route.id);
      if (!visit) {
        return <Page title="Визит недоступен" onBack={back}><Text style={ui.body}>Откройте другой визит из списка записей.</Text></Page>;
      }
      return <VisitDetails key={visit.id} role={role} clinic={clinic} visit={visit} history={clinicVisits.filter((item) => item.id !== visit.id)} onBack={back}
        saving={saving} onDraftDirty={setDraftDirty}
        onReload={sharedCode ? async () => await syncShared() === true : undefined}
        onHistory={(id) => go({ screen: 'visit', id })}
        onSave={(draft, revision) => {
          if (role !== 'doctor') return Promise.resolve(false);
          return sharedCode
            ? syncShared({ clinicId: clinic.id, day: visit.day, time: visit.time, protocolFields: draft, revision })
            : storeVisits(saveProtocol(visits, clinic, visit.id, draft));
        }} />;
    }
  }
}

const styles = StyleSheet.create({
  catalog: { gap: spacing.md, padding: spacing.lg, backgroundColor: colors.tint, borderColor: colors.tint },
});
