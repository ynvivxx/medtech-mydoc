import { Text, View } from 'react-native';
import { Page, ui } from '../../ui';
import { CLINIC_META, formatPriceKzt, type ClinicId } from '../data/clinicalData';

const examples = {
  north: {
    points: [{ label: 'Начисление · учебный приём', delta: 450 }, { label: 'Списание · учебный визит', delta: -150 }],
    payment: { label: 'Консультация · пример истории', amount: 6000 },
  },
  city: {
    points: [{ label: 'Начисление · учебный приём', delta: 120 }],
    payment: null,
  },
};

export function DemoBillingScreen({ clinicId, onBack }: { clinicId: ClinicId; onBack: () => void }) {
  const data = examples[clinicId];
  const balance = data.points.reduce((sum, entry) => sum + entry.delta, 0);
  const clinic = CLINIC_META[clinicId];
  return <Page title="Платежи и бонусы" subtitle={clinic.name} badge="Учебные данные" onBack={onBack}>
    <View style={ui.card}>
      <Text style={ui.heading}>Пример бонусного баланса</Text>
      <Text style={ui.body}>{balance} бонусов</Text>
      {data.points.map(({ label, delta }) => <View key={label} style={ui.top}>
        <Text style={ui.caption}>{label}</Text><Text style={ui.body}>{delta > 0 ? '+' : '−'}{Math.abs(delta)}</Text>
      </View>)}
      <Text style={ui.muted}>Правила и сроки реальной программы клиники пока недоступны.</Text>
    </View>
    <View style={ui.card}>
      <Text style={ui.heading}>Пример истории платежей</Text>
      {data.payment ? <>
        <Text style={ui.body}>{data.payment.label}</Text>
        <Text style={ui.body}>{formatPriceKzt(data.payment.amount)}</Text>
      </> : <Text style={ui.body}>Для этого филиала учебных платежей нет.</Text>}
      <Text style={ui.muted}>Оплата через Kaspi и WebKassa и получение настоящих чеков пока недоступны.</Text>
    </View>
  </Page>;
}
