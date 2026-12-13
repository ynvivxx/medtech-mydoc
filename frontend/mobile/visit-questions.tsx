import AsyncStorage from '@react-native-async-storage/async-storage';
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Action, ui } from './ui';

const lengthLimit = 160;
const countLimit = 10;

export function VisitQuestions({ code, server, branchId, appointmentId }: {
  code: string; server: string; branchId: string | number; appointmentId: string | number;
}) {
  const [key, setKey] = useState<string>();
  const [questions, setQuestions] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [readAttempt, setReadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    async function read() {
      setError('');
      try {
        const scope = await digestStringAsync(CryptoDigestAlgorithm.SHA256, JSON.stringify([server, code]));
        const storageKey = `mydoc:visit-questions:v1:${scope}:${branchId}:${appointmentId}`;
        const raw = await AsyncStorage.getItem(storageKey);
        const stored: unknown = raw === null ? [] : JSON.parse(raw);
        if (!Array.isArray(stored) || stored.length > countLimit ||
          !stored.every((value) => typeof value === 'string' && value.trim() && value.length <= lengthLimit)) {
          throw new Error('Invalid local questions');
        }
        if (active) {
          setQuestions(stored);
          setKey(storageKey);
        }
      } catch {
        if (active) setError('Не удалось прочитать вопросы на этом устройстве.');
      }
    }
    void read();
    return () => { active = false; };
  }, [code, server, branchId, appointmentId, readAttempt]);

  async function save(next: string[], reset: boolean) {
    if (!key || busy) return;
    setBusy(true);
    setError('');
    try {
      await AsyncStorage.setItem(key, JSON.stringify(next));
      setQuestions(next);
      if (reset) {
        setEditing(undefined);
        setText('');
      }
    } catch {
      setError('Не удалось сохранить изменения. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  }

  const trimmed = text.trim();
  const adding = editing === undefined;
  return <>
    <Text style={ui.heading}>Мои вопросы врачу</Text>
    <Text style={ui.muted}>Вопросы сохранены на этом устройстве и не отправляются врачу.</Text>
    {!!error && <Text accessibilityRole="alert" style={ui.body}>{error}</Text>}
    {!key ? (error ? <Action label="Повторить чтение вопросов" onPress={() => setReadAttempt(readAttempt + 1)} /> :
      <Text style={ui.muted}>Загружаем вопросы…</Text>) : <>
      {questions.length === 0 && <Text style={ui.body}>Добавьте вопросы, которые хотите задать на приёме</Text>}
      {questions.map((question, index) => <View key={index} style={ui.card}>
        <Text style={ui.body}>{question}</Text>
        <Action label={`Изменить вопрос ${index + 1}`} disabled={busy} onPress={() => { setEditing(index); setText(question); }} />
        <Action label={`Удалить вопрос ${index + 1}`} disabled={busy} onPress={() => {
          void save(questions.filter((_, position) => position !== index), !adding);
        }} />
      </View>)}
      {(!adding || questions.length < countLimit) && <>
        <TextInput accessibilityLabel="Вопрос врачу" placeholder="Короткий вопрос" style={[ui.input, ui.multiline]}
          maxLength={lengthLimit} multiline editable={!busy} value={text} onChangeText={setText} />
        <Text style={ui.muted}>{text.length} / {lengthLimit} · до {countLimit} вопросов на визит</Text>
        <Action label={adding ? 'Добавить вопрос' : 'Сохранить вопрос'} disabled={!trimmed || trimmed.length > lengthLimit || busy}
          onPress={() => void save(adding ? [...questions, trimmed] :
            questions.map((question, index) => index === editing ? trimmed : question), true)} />
        {!adding && <Action label="Отменить правку вопроса" disabled={busy} onPress={() => { setEditing(undefined); setText(''); }} />}
      </>}
    </>}
  </>;
}
