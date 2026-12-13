import { useEffect, useRef, useState } from 'react';
import { Text, TextInput } from 'react-native';
import { clinics, isDemoDay } from './demo';
import type { Clinic, DemoProtocol, Visit } from './demo';
import type { Role } from './role-tabs';
import { Action, Page, ui } from './ui';

const server = process.env.EXPO_PUBLIC_CATALOG_URL?.replace(/\/+$/, '');
export type DemoSnapshot = { role: Role; visits: Visit[]; clinicIds: Clinic['id'][] };
type VisitSlot = { clinicId: string; day: string; time: string };
type Mutation = VisitSlot & (
  { kind?: 'book'; serviceId?: string; doctorId?: string } |
  { kind: 'move' | 'cancel' | 'complete'; visitId: string; revision: number } |
  { kind: 'protocol'; visitId: string; protocolFields: DemoProtocol; revision: number }
);
export class DemoProtocolConflict extends Error {}

export async function fetchSharedDemo(code: string, update?: Mutation): Promise<DemoSnapshot> {
  if (!server) throw new Error('Адрес учебного сервера не задан.');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    return await requestDemo(code, controller.signal, update);
  } finally {
    clearTimeout(timeout);
  }
}

async function requestDemo(code: string, signal: AbortSignal, update?: Mutation): Promise<DemoSnapshot> {
  const operation = update?.kind;
  const response = await fetch(server + '/api/demo/visits' + (operation && operation !== 'book' ? '/' + operation : ''), {
    method: update ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + code, ...(update ? { 'Content-Type': 'application/json' } : {}) },
    body: update ? JSON.stringify(update) : undefined,
    signal,
  });
  if (response.status === 401) throw new Error('Код доступа не подошёл.');
  if (response.status === 409) throw new DemoProtocolConflict();
  if (!response.ok) throw new Error('Не удалось получить данные учебного сервера.');
  const body = await response.json() as DemoSnapshot;
  if ((body.role !== 'doctor' && body.role !== 'patient') || !Array.isArray(body.visits) ||
      !Array.isArray(body.clinicIds) || !body.clinicIds.length ||
      body.clinicIds.some((id) => !clinics.some((clinic) => clinic.id === id)) ||
      body.visits.some((visit) => !body.clinicIds.includes(visit?.clinicId) || !isDemoDay(visit.day))) {
    throw new Error('Учебный сервер вернул неполные данные.');
  }
  return body;
}

export function SharedDemoAccess({ onOpen, onBack }: {
  onOpen: (code: string, snapshot: DemoSnapshot) => void;
  onBack: () => void;
}) {
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(true);
  const requesting = useRef(false);
  const trimmed = code.trim();
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  return (
    <Page title="Совместная проверка" onBack={() => { active.current = false; onBack(); }}>
      <Text style={ui.body}>Введите код пациента или врача. Визиты и протоколы будут видны обеим учебным ролям.</Text>
      <TextInput accessibilityLabel="Код учебного кабинета" placeholder="Код учебного кабинета"
        autoCapitalize="none" autoCorrect={false} secureTextEntry editable={!pending}
        value={code} onChangeText={setCode} style={ui.input} />
      {!!error && <Text accessibilityRole="alert" style={ui.body}>{error}</Text>}
      <Action label={pending ? 'Подключаемся…' : 'Открыть учебный кабинет'} variant="primary"
        disabled={pending || !/^[A-Za-z0-9_-]{24}$/.test(trimmed)} onPress={async () => {
          if (requesting.current) return;
          requesting.current = true;
          setPending(true);
          setError('');
          try {
            const snapshot = await fetchSharedDemo(trimmed);
            if (active.current) onOpen(trimmed, snapshot);
          } catch (error) {
            if (active.current) setError(error instanceof Error ? error.message : 'Не удалось подключиться.');
          } finally {
            requesting.current = false;
            if (active.current) setPending(false);
          }
        }} />
    </Page>
  );
}
