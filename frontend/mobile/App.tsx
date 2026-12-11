import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { bookVisit, clinics, freeSlots, saveProtocol, visitsForClinic } from './demo';
import type { Clinic, Visit } from './demo';
import { Booking, ClinicPicker, DemoRoles, DoctorHome, VisitDetails, VisitList } from './screens';
import type { DemoBookingStep, Role } from './screens';
import { PatientHome } from './patient-home';
import { CatalogScreen, CatalogServices, CatalogStaff, CatalogWindows } from './catalog-screen';
import type { CatalogBranch } from './catalog-screen';
import { Action, LinkCard, Page, Symbol, ui } from './ui';
import { colors, spacing } from './theme';
import { useAppNavigation } from './app-navigation';

type Route =
  | { screen: 'welcome' | 'demo' | 'clinics' | 'booking-clinic' | 'visits' | 'catalog' }
  | { screen: 'dashboard'; role: Role }
  | { screen: 'visit'; id: string }
  | { screen: 'booking'; clinic: Clinic; step: DemoBookingStep; time?: string }
  | { screen: 'catalog-services'; branch: CatalogBranch; online?: boolean }
  | { screen: 'catalog-staff'; branch: CatalogBranch; service: CatalogBranch }
  | { screen: 'catalog-windows'; branch: CatalogBranch; service: CatalogBranch; staff: CatalogBranch }
  | { screen: 'catalog-review'; branch: CatalogBranch; service: CatalogBranch; staff: CatalogBranch; day: string; time: string };

export default function App() {
  const { routes, go, back, finishFlow, setDraftDirty } = useAppNavigation<Route>({ screen: 'welcome' });
  const [clinic, setClinic] = useState<Clinic>(clinics[0]);
  const [visits, setVisits] = useState<readonly Visit[]>([]);

  const route = routes[routes.length - 1];
  const dashboard = routes.find((item) => item.screen === 'dashboard');
  const role = dashboard?.role ?? 'patient';
  const clinicVisits = visitsForClinic(visits, clinic);
  const chooseClinic = () => go({ screen: 'clinics' });
  const openBooking = () => go({ screen: 'booking-clinic' });
  const openVisits = () => go({ screen: 'visits' });

  switch (route.screen) {
    case 'welcome':
      return (
        <Page title="Клиники и приём" badge="">
          <View style={[ui.card, styles.catalog]}>
            <Symbol name="medical-outline" />
            <View style={ui.intro}>
              <Text accessibilityRole="header" style={ui.heading}>Каталог услуг</Text>
              <Text style={ui.muted}>Услуги филиалов MyDoc и доступные окна приёма.</Text>
            </View>
            <Action label="Открыть каталог услуг" variant="primary" icon="arrow-forward"
              onPress={() => go({ screen: 'catalog' })} />
          </View>
          <LinkCard title="Учебные кабинеты" description="Запись пациента и расписание врача на вымышленных данных"
            icon="people-outline" onPress={() => go({ screen: 'demo' })} />
        </Page>
      );
    case 'demo':
      return <DemoRoles onBack={back} onRole={(next) => go({ screen: 'dashboard', role: next })} />;
    case 'dashboard':
      return role === 'patient' ? (
        <PatientHome clinic={clinic} visits={clinicVisits} onBack={back} onClinic={chooseClinic}
          onBook={openBooking} onList={openVisits} onOpen={(id) => go({ screen: 'visit', id })} />
      ) : (
        <DoctorHome clinic={clinic} visits={clinicVisits} onBack={back} onClinic={chooseClinic}
          onOpen={(id) => go({ screen: 'visit', id })} />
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
    case 'catalog-review':
      return <CatalogWindows branch={route.branch} service={route.service} staff={route.staff}
        review={route.screen === 'catalog-review' ? route : undefined} onBack={back}
        onReview={(day, time) => go({ ...route, screen: 'catalog-review', day, time })} />;
    case 'clinics':
      return <ClinicPicker onBack={back} onSelect={(next) => {
        setClinic(next);
        back();
      }} />;
    case 'booking-clinic':
      return <ClinicPicker booking onBack={back} onSelect={(next) => {
        go({ screen: 'booking', clinic: next, step: 'service' });
      }} />;
    case 'booking': {
      const bookingClinic = route.clinic;
      const slots = freeSlots(visits, bookingClinic);
      const next = { service: 'doctor', doctor: 'date', date: 'time' } as const;
      return <Booking step={route.step} time={route.time} clinic={bookingClinic} slots={slots} onBack={back}
        onNext={() => {
          if (route.step === 'service' || route.step === 'doctor' || route.step === 'date') {
            go({ screen: 'booking', clinic: bookingClinic, step: next[route.step] });
          }
        }}
        onTime={(time) => go({ screen: 'booking', clinic: bookingClinic, step: 'review', time })}
        onBook={(time) => {
          if (role !== 'patient' || !dashboard || !slots.some((slot) => slot === time)) return;
          setVisits((current) => bookVisit(current, bookingClinic, time));
          setClinic(bookingClinic);
          finishFlow(routes.indexOf(dashboard), { screen: 'visit', id: bookingClinic.id + '-' + time });
        }} />;
    }
    case 'visits':
      return <VisitList clinic={clinic} visits={clinicVisits} onBack={back}
        onOpen={(id) => go({ screen: 'visit', id })} onBook={openBooking} onClinic={chooseClinic} />;
    case 'visit': {
      const visit = clinicVisits.find((item) => item.id === route.id);
      if (!visit) {
        return <Page title="Визит недоступен" onBack={back}><Text style={ui.body}>Откройте другой визит из списка записей.</Text></Page>;
      }
      return <VisitDetails key={visit.id} role={role} clinic={clinic} visit={visit} history={clinicVisits.filter((item) => item.id !== visit.id)} onBack={back}
        onDraftDirty={setDraftDirty}
        onSave={(draft) => {
          if (role === 'doctor') setVisits((current) => saveProtocol(current, clinic, visit.id, draft));
        }} />;
    }
  }
}

const styles = StyleSheet.create({
  catalog: { gap: spacing.md, padding: spacing.lg, backgroundColor: colors.tint, borderColor: colors.tint },
});
