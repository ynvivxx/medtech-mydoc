import { StyleSheet, Text, View } from 'react-native';
import { demoDay } from './demo';
import type { Clinic, Visit } from './demo';
import { colors, radius, spacing, typography } from './theme';
import { Action, LinkCard, Page, ui } from './ui';

export function PatientHome({ clinic, visits, onBack, onClinic, onBook, onList, onOpen, onCatalog }: {
  clinic: Clinic;
  visits: readonly Visit[];
  onBack: () => void;
  onClinic: () => void;
  onBook: () => void;
  onList: () => void;
  onOpen: (id: string) => void;
  onCatalog: () => void;
}) {
  const next = visits.reduce<Visit | undefined>(
    (earliest, visit) => !earliest || visit.time < earliest.time ? visit : earliest,
    undefined,
  );

  return (
    <Page title="Кабинет пациента" onBack={onBack}>
      <View style={styles.section}>
        <Text style={ui.muted}>Учебная клиника</Text>
        <LinkCard title={clinic.name} description={clinic.branch} onPress={onClinic} />
      </View>

      {next ? (
        <View style={styles.visit}>
          <Text accessibilityRole="header" style={styles.visitLabel}>Ближайший учебный визит</Text>
          <Text selectable style={typography.date}>{demoDay}, {next.time}</Text>
          <Text style={styles.visitBody}>{clinic.service}</Text>
          <Text style={styles.visitLabel}>{clinic.doctor}</Text>
          <Action label="Открыть визит" onPress={() => onOpen(next.id)} />
        </View>
      ) : (
        <View style={styles.empty}>
          <Text accessibilityRole="header" style={ui.heading}>Пока нет записей</Text>
          <Text style={ui.muted}>Выберите удобное время для приёма в этой клинике.</Text>
          <Action label="Записаться на учебный приём" variant="primary" onPress={onBook} />
        </View>
      )}

      <View style={styles.section}>
        <LinkCard title="Мои визиты" description="Записи и протоколы выбранной клиники" onPress={onList} />
        {next && <Action label="Записаться на учебный приём" variant="subtle" onPress={onBook} />}
      </View>
      <LinkCard title="Каталог услуг MyDoc" description="Реальные филиалы и услуги из MyDoc" onPress={onCatalog} />
    </Page>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  visit: {
    gap: spacing.sm, padding: spacing.lg, backgroundColor: colors.green,
    borderRadius: radius.lg, borderCurve: 'continuous',
  },
  empty: {
    gap: spacing.base, padding: spacing.lg, backgroundColor: colors.tint,
    borderRadius: radius.lg, borderCurve: 'continuous',
  },
  visitLabel: { ...typography.muted, color: colors.onGreenMuted },
  visitBody: { ...typography.body, color: colors.onGreen },
});
