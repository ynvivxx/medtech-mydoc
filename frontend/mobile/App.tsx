import { useEffect, useState } from 'react';
import { BackHandler, Text } from 'react-native';
import { bookVisit, clinics, freeSlots, saveProtocol, visitsForClinic } from './demo';
import type { Clinic, Visit } from './demo';
import { Booking, ClinicPicker, DoctorHome, VisitDetails, VisitList, Welcome } from './screens';
import type { Role } from './screens';
import { PatientHome } from './patient-home';
import { Page, ui } from './ui';

type Route =
  | { screen: 'welcome' | 'dashboard' | 'clinics' | 'booking' | 'visits' }
  | { screen: 'visit'; id: string };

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
  const openBooking = () => go({ screen: 'booking' });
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
      return <Welcome onRole={(next) => {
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
    case 'clinics':
      return <ClinicPicker onBack={back} onSelect={(next) => {
        setClinic(next);
        back();
      }} />;
    case 'booking':
      return <Booking key={clinic.id} clinic={clinic} slots={freeSlots(visits, clinic)} onBack={back} onClinic={chooseClinic}
        onBook={(time) => {
          setVisits((current) => bookVisit(current, clinic, time));
          setRoutes([{ screen: 'welcome' }, { screen: 'dashboard' }, { screen: 'visits' }]);
        }} />;
    case 'visits':
      return <VisitList role={role} clinic={clinic} visits={clinicVisits} onBack={back}
        onOpen={(id) => go({ screen: 'visit', id })} onBook={openBooking} onClinic={chooseClinic} />;
    case 'visit': {
      const visit = clinicVisits.find((item) => item.id === route.id);
      if (!visit) {
        return <Page title="Визит недоступен" onBack={back}><Text style={ui.body}>Откройте другой визит из списка записей.</Text></Page>;
      }
      return <VisitDetails key={visit.id} role={role} clinic={clinic} visit={visit} onBack={back}
        onSave={(draft) => {
          if (role === 'doctor') setVisits((current) => saveProtocol(current, clinic, visit.id, draft));
        }} />;
    }
  }
}
