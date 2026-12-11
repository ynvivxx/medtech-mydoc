import type { ComponentProps } from 'react';
import type { ImageSourcePropType } from 'react-native';
import type Ionicons from '@expo/vector-icons/Ionicons';
import { MEDIA } from '../theme/media';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export type ClinicId = 'north' | 'city';

export type ClinicMeta = {
  id: ClinicId;
  name: string;
  branch: string;
  address: string;
  hours: string;
  phone: string;
};

export const CLINIC_META: Record<ClinicId, ClinicMeta> = {
  north: {
    id: 'north',
    name: 'Клиника «Север»',
    branch: 'Центральный филиал',
    address: 'г. Астана, пр. Мангилик Ел, 42',
    hours: 'Пн–Сб: 08:00 – 20:00',
    phone: '+7 (7172) 55-20-10',
  },
  city: {
    id: 'city',
    name: 'Клиника «Юг»',
    branch: 'Диагностик Плюс',
    address: 'г. Астана, ул. Кабанбай батыра, 19',
    hours: 'Ежедневно: 08:00 – 21:00',
    phone: '+7 (7172) 55-34-80',
  },
};

export type ServiceCategoryId = 'therapy' | 'uzi' | 'labs' | 'cardio';

export type ServiceCategory = {
  id: ServiceCategoryId;
  title: string;
  subtitle: string;
  icon: IconName;
  iconBg: string;
  iconColor: string;
  banner: ImageSourcePropType;
};

export const SERVICE_CATEGORIES: readonly ServiceCategory[] = [
  {
    id: 'therapy',
    title: 'Терапия',
    subtitle: 'от 5 000 ₸',
    icon: 'medkit-outline',
    iconBg: 'rgba(255, 255, 255, 0.08)',
    iconColor: '#F4F4F5',
    banner: MEDIA.banners.therapy,
  },
  {
    id: 'uzi',
    title: 'УЗИ диагностика',
    subtitle: 'от 6 500 ₸',
    icon: 'pulse-outline',
    iconBg: 'rgba(255, 255, 255, 0.08)',
    iconColor: '#F4F4F5',
    banner: MEDIA.banners.mri,
  },
  {
    id: 'labs',
    title: 'Анализы',
    subtitle: 'более 20 видов',
    icon: 'flask-outline',
    iconBg: 'rgba(255, 255, 255, 0.08)',
    iconColor: '#F4F4F5',
    banner: MEDIA.banners.lab,
  },
  {
    id: 'cardio',
    title: 'Кардиология',
    subtitle: 'от 7 000 ₸',
    icon: 'heart-outline',
    iconBg: 'rgba(255, 255, 255, 0.08)',
    iconColor: '#F4F4F5',
    banner: MEDIA.banners.cardio,
  },
];

export type ClinicalService = {
  id: string;
  title: string;
  categoryId: ServiceCategoryId;
  price: number;
  durationMinutes: number;
  clinicIds: readonly ClinicId[];
  cabinet: string;
  description: string;
};

export const CLINICAL_SERVICES: readonly ClinicalService[] = [
  {
    id: 'srv-therapist',
    title: 'Первичный приём терапевта',
    categoryId: 'therapy',
    price: 5000,
    durationMinutes: 30,
    clinicIds: ['north', 'city'],
    cabinet: 'Приём специалиста · Каб. 204',
    description: 'Сбор анамнеза, осмотр, измерение АД и план лечения',
  },
  {
    id: 'srv-pediatric',
    title: 'Консультация педиатра',
    categoryId: 'therapy',
    price: 5500,
    durationMinutes: 30,
    clinicIds: ['north'],
    cabinet: 'Приём специалиста · Каб. 108',
    description: 'Комплексный осмотр ребёнка и рекомендации по профилактике',
  },
  {
    id: 'srv-uzi-abd',
    title: 'УЗИ органов брюшной полости',
    categoryId: 'uzi',
    price: 6500,
    durationMinutes: 20,
    clinicIds: ['north', 'city'],
    cabinet: 'Диагностика · Каб. 312',
    description: 'Печень, желчный пузырь, поджелудочная железа и селезёнка',
  },
  {
    id: 'srv-uzi-thyroid',
    title: 'УЗИ щитовидной железы',
    categoryId: 'uzi',
    price: 6500,
    durationMinutes: 20,
    clinicIds: ['north', 'city'],
    cabinet: 'Диагностика · Каб. 312',
    description: 'Оценка структуры и размеров с допплерографией',
  },
  {
    id: 'srv-cbc',
    title: 'Общий анализ крови (ОАК)',
    categoryId: 'labs',
    price: 2800,
    durationMinutes: 15,
    clinicIds: ['north', 'city'],
    cabinet: 'Лаборатория · Каб. 102',
    description: 'Развёрнутый анализ с лейкоцитарной формулой, готовность 1 день',
  },
  {
    id: 'srv-biochem',
    title: 'Биохимический скрининг',
    categoryId: 'labs',
    price: 8500,
    durationMinutes: 15,
    clinicIds: ['north', 'city'],
    cabinet: 'Лаборатория · Каб. 102',
    description: 'АЛТ, АСТ, глюкоза, креатинин, общий белок и билирубин',
  },
  {
    id: 'srv-cardio',
    title: 'Приём врача-кардиолога',
    categoryId: 'cardio',
    price: 7000,
    durationMinutes: 30,
    clinicIds: ['north', 'city'],
    cabinet: 'Приём специалиста · Каб. 215',
    description: 'Осмотр, оценка ЭКГ и подбор терапии',
  },
  {
    id: 'srv-ecg',
    title: 'ЭКГ с расшифровкой',
    categoryId: 'cardio',
    price: 4000,
    durationMinutes: 20,
    clinicIds: ['north', 'city'],
    cabinet: 'Функциональная диагностика · Каб. 215',
    description: 'Регистрация в 12 отведениях с заключением кардиолога',
  },
];

export type DoctorProfile = {
  id: string;
  fullName: string;
  shortName: string;
  initials: string;
  specialty: string;
  categoryId: ServiceCategoryId;
  cabinet: string;
  rating: string;
  experience: string;
  nearestSlot: string;
  clinicIds: readonly ClinicId[];
  avatarBg: string;
  photoUri: ImageSourcePropType;
};

export const DOCTORS: readonly DoctorProfile[] = [
  {
    id: 'ahmetov',
    fullName: 'Ахметов Серик Болатович',
    shortName: 'Др. Ахметов С.Б.',
    initials: 'АС',
    specialty: 'Терапевт',
    categoryId: 'therapy',
    cabinet: 'Каб. 204',
    rating: '4.9',
    experience: 'Стаж 14 лет',
    nearestSlot: 'сегодня 16:00',
    clinicIds: ['north', 'city'],
    avatarBg: 'rgba(255, 255, 255, 0.08)',
    photoUri: MEDIA.doctors.akhmetov,
  },
  {
    id: 'karimova',
    fullName: 'Каримова Айгуль Сериковна',
    shortName: 'Др. Каримова А.С.',
    initials: 'КА',
    specialty: 'Педиатр',
    categoryId: 'therapy',
    cabinet: 'Каб. 108',
    rating: '4.9',
    experience: 'Стаж 11 лет',
    nearestSlot: 'завтра 09:30',
    clinicIds: ['north'],
    avatarBg: 'rgba(255, 255, 255, 0.08)',
    photoUri: MEDIA.doctors.karimova,
  },
  {
    id: 'nurgaliyeva',
    fullName: 'Нургалиева Дана Ерлановна',
    shortName: 'Др. Нургалиева Д.Е.',
    initials: 'НД',
    specialty: 'Врач УЗИ-диагностики',
    categoryId: 'uzi',
    cabinet: 'Каб. 312',
    rating: '4.8',
    experience: 'Стаж 9 лет',
    nearestSlot: 'сегодня 17:30',
    clinicIds: ['north', 'city'],
    avatarBg: 'rgba(255, 255, 255, 0.08)',
    photoUri: MEDIA.doctors.karimova,
  },
  {
    id: 'suleimenov',
    fullName: 'Сулейменов Тимур Маратович',
    shortName: 'Др. Сулейменов Т.М.',
    initials: 'СТ',
    specialty: 'Кардиолог',
    categoryId: 'cardio',
    cabinet: 'Каб. 215',
    rating: '5.0',
    experience: 'Стаж 16 лет',
    nearestSlot: 'завтра 11:00',
    clinicIds: ['north', 'city'],
    avatarBg: 'rgba(255, 255, 255, 0.08)',
    photoUri: MEDIA.doctors.nurpeisov,
  },
];

export type PatientProfile = {
  id: string;
  fullName: string;
  shortName: string;
  firstName: string;
  iin: string;
  phone: string;
  birthDate: string;
  age: number;
  bloodType: string;
  allergies: string;
  lastVisit: string;
  diagnosis: string;
  status: string;
};

export const PRIMARY_PATIENT: PatientProfile = {
  id: 'azamat',
  fullName: 'Сериков Азамат Нурланович',
  shortName: 'Азамат Сериков',
  firstName: 'Азамат',
  iin: '940512350184',
  phone: '+7 (701) 482-19-30',
  birthDate: '12.05.1994',
  age: 32,
  bloodType: 'A (II) Rh+',
  allergies: 'Аллергических реакций не выявлено',
  lastVisit: '10 дек 2026',
  diagnosis: 'Плановый терапевтический осмотр',
  status: 'Активен',
};

export const CLINIC_PATIENTS: readonly PatientProfile[] = [
  PRIMARY_PATIENT,
  {
    id: 'ibrayeva',
    fullName: 'Ибраева Мадина Талгатовна',
    shortName: 'Мадина Ибраева',
    firstName: 'Мадина',
    iin: '970821450211',
    phone: '+7 (705) 318-44-12',
    birthDate: '21.08.1997',
    age: 29,
    bloodType: 'O (I) Rh+',
    allergies: 'Пенициллин (крапивница)',
    lastVisit: '10 дек 2026',
    diagnosis: 'ОРВИ, острый ринофарингит',
    status: 'Наблюдение',
  },
  {
    id: 'omarov',
    fullName: 'Омаров Ержан Кайратович',
    shortName: 'Ержан Омаров',
    firstName: 'Ержан',
    iin: '810315300892',
    phone: '+7 (777) 912-05-67',
    birthDate: '15.03.1981',
    age: 45,
    bloodType: 'B (III) Rh+',
    allergies: 'Не выявлено',
    lastVisit: '08 дек 2026',
    diagnosis: 'Артериальная гипертензия I ст.',
    status: 'Контроль АД',
  },
  {
    id: 'tleubayeva',
    fullName: 'Тлеубаева Камила Аскаровна',
    shortName: 'Камила Тлеубаева',
    firstName: 'Камила',
    iin: '921104400539',
    phone: '+7 (702) 640-77-18',
    birthDate: '04.11.1992',
    age: 34,
    bloodType: 'AB (IV) Rh+',
    allergies: 'Не выявлено',
    lastVisit: '05 дек 2026',
    diagnosis: 'УЗИ щитовидной железы — без патологии',
    status: 'Завершён',
  },
];

export type LabResult = {
  id: string;
  title: string;
  date: string;
  clinicId: ClinicId;
  doctor: string;
  status: 'Готово' | 'В работе';
  indicators: readonly { name: string; value: string; norm: string; flag?: 'normal' | 'attention' }[];
};

export const LAB_RESULTS: readonly LabResult[] = [
  {
    id: 'lab-oak',
    title: 'Общий анализ крови (ОАК)',
    date: '09 дек 2026',
    clinicId: 'north',
    doctor: 'Др. Ахметов С.Б.',
    status: 'Готово',
    indicators: [
      { name: 'Гемоглобин (HGB)', value: '146 г/л', norm: '130–160 г/л', flag: 'normal' },
      { name: 'Эритроциты (RBC)', value: '4.9 ×10¹²/л', norm: '4.0–5.5 ×10¹²/л', flag: 'normal' },
      { name: 'Лейкоциты (WBC)', value: '6.4 ×10⁹/л', norm: '4.0–9.0 ×10⁹/л', flag: 'normal' },
      { name: 'Тромбоциты (PLT)', value: '245 ×10⁹/л', norm: '180–320 ×10⁹/л', flag: 'normal' },
      { name: 'СОЭ', value: '5 мм/ч', norm: '2–10 мм/ч', flag: 'normal' },
    ],
  },
  {
    id: 'lab-vitd',
    title: 'Витамин D (25-OH)',
    date: '02 дек 2026',
    clinicId: 'north',
    doctor: 'Др. Ахметов С.Б.',
    status: 'Готово',
    indicators: [
      { name: '25-OH витамин D', value: '34.2 нг/мл', norm: '30.0–100.0 нг/мл', flag: 'normal' },
    ],
  },
  {
    id: 'lab-lipid',
    title: 'Липидный профиль',
    date: '25 ноя 2026',
    clinicId: 'city',
    doctor: 'Др. Сулейменов Т.М.',
    status: 'Готово',
    indicators: [
      { name: 'Общий холестерин', value: '4.6 ммоль/л', norm: '3.0–5.2 ммоль/л', flag: 'normal' },
      { name: 'ЛПНП (LDL)', value: '2.7 ммоль/л', norm: '< 3.0 ммоль/л', flag: 'normal' },
      { name: 'ЛПВП (HDL)', value: '1.4 ммоль/л', norm: '> 1.0 ммоль/л', flag: 'normal' },
      { name: 'Триглицериды', value: '1.1 ммоль/л', norm: '< 1.7 ммоль/л', flag: 'normal' },
    ],
  },
];

export type AppNotification = {
  id: string;
  title: string;
  body: string;
  time: string;
  unread: boolean;
  icon: IconName;
};

export const INITIAL_NOTIFICATIONS: readonly AppNotification[] = [
  {
    id: 'notif-1',
    title: 'Напоминание о приёме',
    body: 'Приём у Др. Ахметова С.Б. (Каб. 204) в Клинике «Север»',
    time: '2 ч назад',
    unread: true,
    icon: 'calendar-outline',
  },
  {
    id: 'notif-2',
    title: 'Результаты анализов готовы',
    body: 'Общий анализ крови (ОАК) доступен в разделе «Медкарта»',
    time: 'Вчера',
    unread: true,
    icon: 'flask-outline',
  },
  {
    id: 'notif-3',
    title: 'Протокол осмотра сохранён',
    body: 'Выписка терапевта добавлена в вашу медицинскую карту',
    time: '08 дек',
    unread: false,
    icon: 'document-text-outline',
  },
];

export type QuickLoginPreset = {
  id: 'patient-azamat' | 'doctor-ahmetov' | 'doctor-karimova';
  role: 'patient' | 'doctor';
  title: string;
  subtitle: string;
  doctorId?: string;
  allowedClinics: readonly ClinicId[];
  badge: string;
};

export const QUICK_LOGIN_PRESETS: readonly QuickLoginPreset[] = [
  {
    id: 'patient-azamat',
    role: 'patient',
    title: 'Азамат Сериков',
    subtitle: 'Обе клиники · активные записи и протоколы',
    allowedClinics: ['north', 'city'],
    badge: 'Пациент',
  },
  {
    id: 'doctor-ahmetov',
    role: 'doctor',
    title: 'Др. Ахметов С.Б. (Терапевт)',
    subtitle: 'Доступ к Клинике «Север» и «Юг»',
    doctorId: 'ahmetov',
    allowedClinics: ['north', 'city'],
    badge: '2 клиники',
  },
  {
    id: 'doctor-karimova',
    role: 'doctor',
    title: 'Др. Каримова А.С. (Педиатр)',
    subtitle: 'Доступ только к Клинике «Север»',
    doctorId: 'karimova',
    allowedClinics: ['north'],
    badge: 'Только Север',
  },
];

export function formatPriceKzt(amount: number): string {
  return amount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ₸';
}

export function getDoctorById(doctorId?: string): DoctorProfile {
  return DOCTORS.find((doc) => doc.id === doctorId) ?? DOCTORS[0];
}

export function getServiceById(serviceId?: string): ClinicalService {
  return CLINICAL_SERVICES.find((srv) => srv.id === serviceId) ?? CLINICAL_SERVICES[0];
}
