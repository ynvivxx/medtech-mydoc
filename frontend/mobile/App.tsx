import { useEffect, useState } from 'react';
import { BackHandler, Text } from 'react-native';
import { bookVisit, clinics, freeSlots, saveProtocol, visitsForClinic } from './demo';
import type { Clinic, Visit } from './demo';
import { Booking, ClinicPicker, DemoRoles, DoctorHome, VisitDetails, VisitList } from './screens';
import type { DemoBookingStep, Role } from './screens';
import { PatientHome } from './patient-home';
import { CatalogScreen, CatalogServices, CatalogStaff, CatalogWindows } from './catalog-screen';
import type { CatalogBranch } from './catalog-screen';
import { Action, Page, ui } from './ui';

type Route =
  | { screen: 'welcome' | 'demo' | 'dashboard' | 'clinics' | 'booking-clinic' | 'visits' | 'catalog' }
  | { screen: 'visit'; id: string }
  | { screen: 'booking'; step: DemoBookingStep; time?: string }
  | { screen: 'catalog-services'; branch: CatalogBranch; online?: boolean }
  | { screen: 'catalog-staff'; branch: CatalogBranch; service: CatalogBranch }
  | { screen: 'catalog-windows'; branch: CatalogBranch; service: CatalogBranch; staff: CatalogBranch };

export default function App() {
  const [routes, setRoutes] = useState<Route[]>([{ screen: 'welcome' }]);
  const [role, setRole] = useState<Role>('patient');
  const [clinic, setClinic] = useState<Clinic>(clinics[0]);
  const [visits, setVisits] = useState<readonly Visit[]>([]);

  const route = routes[routes.length - 1];
  const clinicVisits = visitsForClinic(visits, clinic);
  const go = (next: Route) => setRoutes((current) => [...current, next]);
  const back = () => setRoutes((current) => current.length > 1 ? current.slice(0, -1) : current);
  const chooseClinic = () => go({ screen: 'clinics' });
  const openBooking = () => go({ screen: 'booking-clinic' });
  const openVisits = () => go({ screen: 'visits' });

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (routes.length === 1) return false;
      setRoutes((current) => current.slice(0, -1));
      return true;
    });
    return () => subscription.remove();
  }, [routes.length]);

  switch (route.screen) {
    case 'welcome':
      return (
        <Page title="Каталог услуг" badge="" subtitle="Посмотрите, какие услуги есть в филиалах MyDoc.">
          <Action label="Открыть каталог услуг" variant="primary" onPress={() => go({ screen: 'catalog' })} />
          <Text style={ui.muted}>Вход пациента и врача и онлайн-запись пока недоступны.</Text>
          <Action label="Учебные кабинеты" variant="subtle" onPress={() => go({ screen: 'demo' })} />
        </Page>
      );
    case 'demo':
      return <DemoRoles onBack={back} onRole={(next) => {
        setRole(next);
        go({ screen: 'dashboard' });
      }} />;
    case 'dashboard':
      return role === 'patient' ? (
        <PatientHome clinic={clinic} visits={clinicVisits} onBack={back} onClinic={chooseClinic}
          onBook={openBooking} onList={openVisits} onOpen={(id) => go({ screen: 'visit', id })} />
      ) : (
        <DoctorHome clinic={clinic} count={clinicVisits.length}
          onBack={back} onClinic={chooseClinic} onList={openVisits} />
      );
    case 'catalog':
      return <CatalogScreen onBack={back} onBranch={(branch) => go({ screen: 'catalog-services', branch })} />;
    case 'catalog-services':
      return <CatalogServices key={route.branch.id + ':' + !!route.online}
        branch={route.branch} online={route.online} onBack={back}
        onOnline={() => go({ screen: 'catalog-services', branch: route.branch, online: true })}
        onService={(service) => go({ screen: 'catalog-staff', branch: route.branch, service })} />;
    case 'catalog-staff':
      return <CatalogStaff branch={route.branch} service={route.service} onBack={back}
        onStaff={(staff) => go({ screen: 'catalog-windows', branch: route.branch, service: route.service, staff })} />;
    case 'catalog-windows':
      return <CatalogWindows branch={route.branch} service={route.service} staff={route.staff} onBack={back} />;
    case 'clinics':
      return <ClinicPicker onBack={back} onSelect={(next) => {
        setClinic(next);
        back();
      }} />;
    case 'booking-clinic':
      return <ClinicPicker onBack={back} onSelect={(next) => {
        setClinic(next);
        go({ screen: 'booking', step: 'service' });
      }} />;
    case 'booking': {
      const slots = freeSlots(visits, clinic);
      const next = { service: 'doctor', doctor: 'date', date: 'time' } as const;
      return <Booking step={route.step} time={route.time} clinic={clinic} slots={slots} onBack={back}
        onNext={() => {
          if (route.step === 'service' || route.step === 'doctor' || route.step === 'date') {
            go({ screen: 'booking', step: next[route.step] });
          }
        }}
        onTime={(time) => go({ screen: 'booking', step: 'review', time })}
        onBook={(time) => {
          if (role !== 'patient' || !slots.some((slot) => slot === time)) return;
          setVisits((current) => bookVisit(current, clinic, time));
          setRoutes([{ screen: 'welcome' }, { screen: 'demo' }, { screen: 'dashboard' },
            { screen: 'visit', id: clinic.id + '-' + time }]);
        }} />;
    }
    case 'visits':
      return <VisitList role={role} clinic={clinic} visits={clinicVisits} onBack={back}
        onOpen={(id) => go({ screen: 'visit', id })} onBook={openBooking} onClinic={chooseClinic} />;
    case 'visit': {
      const visit = clinicVisits.find((item) => item.id === route.id);
      if (!visit) {
        return <Page title="Визит недоступен" onBack={back}><Text style={ui.body}>Откройте другой визит из списка записей.</Text></Page>;
      }
      return <VisitDetails key={visit.id} role={role} clinic={clinic} visit={visit} history={clinicVisits.filter((item) => item.id !== visit.id)} onBack={back}
        onSave={(draft) => {
          if (role === 'doctor') setVisits((current) => saveProtocol(current, clinic, visit.id, draft));
        }} />;
    }
  }
}
