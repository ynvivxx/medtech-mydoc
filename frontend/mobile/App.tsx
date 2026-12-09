import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { bookVisit, clinics, demoDay, demoPatient, freeSlots, saveProtocol, visitsForClinic } from './demo';
import type { Clinic, Visit } from './demo';

type Screen = 'book' | 'visits' | 'schedule';

function Button({ label, selected, disabled, onPress }: {
  label: string;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, selected && styles.selected, disabled && styles.disabled]}
    >
      <Text style={[styles.label, selected && styles.selectedLabel]}>{label}</Text>
    </Pressable>
  );
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('book');
  const [clinic, setClinic] = useState<Clinic>(clinics[0]);
  const [visits, setVisits] = useState<readonly Visit[]>([]);
  const [slot, setSlot] = useState<string>();
  const [editing, setEditing] = useState<string>();
  const [draft, setDraft] = useState('');

  const availableSlots = freeSlots(visits, clinic);
  const clinicVisits = visitsForClinic(visits, clinic);
  const isDoctor = screen === 'schedule';

  function navigate(nextScreen: Screen) {
    setScreen(nextScreen);
    setSlot(undefined);
    setEditing(undefined);
    setDraft('');
  }

  function confirmBooking() {
    if (!slot) return;
    setVisits((current) => bookVisit(current, clinic, slot));
    navigate('visits');
  }

  function confirmProtocol(visitId: string) {
    if (!draft.trim()) return;
    setVisits((current) => saveProtocol(current, clinic, visitId, draft));
    setEditing(undefined);
    setDraft('');
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.brand}>MyDoc</Text>
      <Text style={styles.secondary}>Учебный режим. Данные вымышлены и очищаются после перезапуска.</Text>
      <View style={styles.row}>
        <Button label="Пациент" selected={!isDoctor} onPress={() => navigate('book')} />
        <Button label="Врач" selected={isDoctor} onPress={() => navigate('schedule')} />
      </View>
      <View style={styles.row}>
        {clinics.map((item) => (
          <Button key={item.id} label={item.name} selected={item.id === clinic.id} onPress={() => {
            if (item.id === clinic.id) return;
            setClinic(item);
            navigate(screen);
          }} />
        ))}
      </View>
      <Text style={styles.secondary}>{clinic.branch}</Text>

      {!isDoctor && (
        <View style={styles.row}>
          <Button label="Записаться" selected={screen === 'book'} onPress={() => navigate('book')} />
          <Button label="Мои визиты" selected={screen === 'visits'} onPress={() => navigate('visits')} />
        </View>
      )}

      {screen === 'book' ? (
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>{clinic.service}</Text>
          <Text style={styles.body}>{clinic.doctor} · {demoDay}</Text>
          <Text style={styles.secondary}>
            {availableSlots.length > 0 ? 'Выберите время' : 'Свободных окон нет'}
          </Text>
          <View style={styles.row}>
            {availableSlots.map((time) => (
              <Button key={time} label={time} selected={slot === time} onPress={() => setSlot(time)} />
            ))}
          </View>
          {slot && availableSlots.some((time) => time === slot) && (
            <>
              <Text style={styles.body}>{clinic.name} · {demoDay}, {slot}</Text>
              <Button label="Создать учебную запись" onPress={confirmBooking} />
            </>
          )}
        </View>
      ) : (
        <>
          <Text accessibilityRole="header" style={styles.heading}>{isDoctor ? 'Расписание' : 'Мои визиты'}</Text>
          {clinicVisits.length === 0 && <Text style={styles.body}>В этой клинике пока нет учебных записей.</Text>}
          {clinicVisits.map((visit) => (
            <View key={visit.id} style={styles.card}>
              <Text style={styles.heading}>{demoDay}, {visit.time}</Text>
              <Text style={styles.body}>{clinic.service} · {clinic.doctor}</Text>
              <Text style={styles.secondary}>Учебная запись {visit.id}</Text>
              {isDoctor && <Text style={styles.body}>Карточка · {demoPatient}</Text>}
              <Text style={styles.body}>{visit.protocol ? 'Учебный протокол: ' + visit.protocol : 'Протокол ещё не заполнен'}</Text>
              {isDoctor && (editing === visit.id ? (
                <>
                  <TextInput
                    accessibilityLabel="Текст учебного протокола"
                    multiline
                    placeholder="Введите учебную заметку"
                    value={draft}
                    onChangeText={setDraft}
                    style={styles.input}
                  />
                  <Button label="Сохранить учебный протокол" disabled={!draft.trim()} onPress={() => confirmProtocol(visit.id)} />
                  <Button label="Отменить правку" onPress={() => { setEditing(undefined); setDraft(''); }} />
                </>
              ) : (
                <Button label="Открыть учебный протокол" onPress={() => {
                  setEditing(visit.id);
                  setDraft(visit.protocol ?? '');
                }} />
              ))}
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#edf5f3' },
  content: { paddingTop: 72, paddingBottom: 48, paddingHorizontal: 22, gap: 12 },
  brand: { color: '#143832', fontSize: 38, fontWeight: '800' },
  heading: { color: '#143832', fontSize: 22, fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { backgroundColor: '#fff', borderColor: '#b9d1cb', borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, minHeight: 48, justifyContent: 'center' },
  selected: { backgroundColor: '#176052', borderColor: '#176052' },
  disabled: { opacity: 0.5 },
  label: { color: '#143832', fontSize: 16, fontWeight: '600' },
  selectedLabel: { color: '#fff' },
  card: { backgroundColor: '#fff', padding: 18, borderRadius: 18, gap: 8 },
  input: { color: '#143832', backgroundColor: '#f2f7f6', borderRadius: 10, padding: 12, minHeight: 80, textAlignVertical: 'top' },
  secondary: { color: '#3e544f', fontSize: 14 },
  body: { color: '#143832', fontSize: 16 },
});
