import { StyleSheet, Text, View } from 'react-native';
import { demoDay } from './demo';
import type { Clinic, Visit } from './demo';
import { colors, radius, spacing, typography } from './theme';
import { Action, Icon, LinkCard, Page, Symbol, ui } from './ui';

export function PatientHome({ clinic, visits, onBack, onClinic, onBook, onList, onOpen }: {
  clinic: Clinic;
  visits: readonly Visit[];
  onBack: () => void;
  onClinic: () => void;
  onBook: () => void;
  onList: () => void;
  onOpen: (id: string) => void;
}) {
  const next = visits.reduce<Visit | undefined>(
    (earliest, visit) => !earliest || visit.time < earliest.time ? visit : earliest,
    undefined,
  );

  return (
    <Page title="Кабинет пациента" onBack={onBack}>
      <View style={styles.section}>
        <LinkCard title={clinic.name} description={clinic.branch} icon="business-outline" onPress={onClinic} />
      </View>

      {next ? (
        <View style={styles.visit}>
          <View style={ui.inline}>
            <Icon name="calendar-outline" size={18} color={colors.onGreen} />
            <Text accessibilityRole="header" style={styles.visitLabel}>Первый приём учебного дня</Text>
          </View>
          <Text selectable style={typography.date}>{demoDay}, {next.time}</Text>
          <Text style={styles.visitBody}>{clinic.service}</Text>
          <Text style={styles.visitLabel}>{clinic.doctor}</Text>
          <Action label="Открыть визит" icon="arrow-forward" onPress={() => onOpen(next.id)} />
        </View>
      ) : (
        <View style={[ui.card, styles.empty]}>
          <Symbol name="calendar-outline" />
          <View style={ui.intro}>
            <Text accessibilityRole="header" style={ui.heading}>Пока нет записей</Text>
            <Text style={ui.muted}>Выберите врача и удобное время приёма.</Text>
          </View>
          <Action label="Записаться на учебный приём" variant="primary" icon="add" onPress={onBook} />
        </View>
      )}

      <View style={styles.section}>
        <LinkCard title="Мои визиты" description="Записи и протоколы этой клиники" icon="document-text-outline" onPress={onList} />
        {next && <Action label="Записаться на учебный приём" icon="add" variant="subtle" onPress={onBook} />}
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  visit: {
    gap: spacing.base, padding: spacing.lg, backgroundColor: colors.greenDark,
    borderRadius: radius.lg,
  },
  empty: {
    gap: spacing.md, padding: spacing.lg,
  },
  visitLabel: { ...typography.muted, color: colors.onGreenMuted },
  visitBody: { ...typography.body, color: colors.onGreen },
});
