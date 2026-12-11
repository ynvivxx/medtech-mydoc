import { StyleSheet, Text, View } from 'react-native';
import { compareDemoVisits, formatDemoDay, isUpcomingDemoVisit } from './demo';
import type { Clinic, Visit } from './demo';
import { colors, radius, spacing, typography } from './theme';
import { Action, Icon, LinkCard, Page, Symbol, ui } from './ui';
import { DemoSync } from './screens';
import type { DemoSyncState } from './screens';

export function PatientHome({ clinic, visits, sync, onBack, onClinic, onBook, onOpen }: {
  clinic: Clinic;
  visits: readonly Visit[];
  sync?: DemoSyncState;
  onBack: () => void;
  onClinic: () => void;
  onBook: () => void;
  onOpen: (id: string) => void;
}) {
  const now = Date.now();
  const next = visits.filter((visit) => isUpcomingDemoVisit(visit, now)).sort(compareDemoVisits)[0];

  return (
    <Page title="Кабинет пациента" onBack={onBack}>
      <View style={styles.section}>
        <LinkCard title={clinic.name} description={clinic.branch} icon="business-outline" onPress={onClinic} />
      </View>

      {next && <Action label="Записаться на учебный приём" icon="add" variant="primary" onPress={onBook} />}
      {next ? (
        <View style={styles.visit}>
          <View style={ui.inline}>
            <Icon name="calendar-outline" size={18} color={colors.onGreen} />
            <Text accessibilityRole="header" style={styles.visitLabel}>Ближайший учебный визит</Text>
          </View>
          <Text selectable style={typography.date}>{formatDemoDay(next.day)}, {next.time}</Text>
          <Text style={styles.visitBody}>{clinic.service}</Text>
          <Text style={styles.visitLabel}>{clinic.doctor}</Text>
          <Action label="Открыть визит" icon="arrow-forward" onPress={() => onOpen(next.id)} />
        </View>
      ) : (
        <View style={[ui.card, styles.empty]}>
          <Symbol name="calendar-outline" />
          <View style={ui.intro}>
            <Text accessibilityRole="header" style={ui.heading}>{visits.length ? 'Нет предстоящих визитов' : 'Пока нет записей'}</Text>
            <Text style={ui.muted}>Выберите врача и удобное время приёма.</Text>
          </View>
          <Action label="Записаться на учебный приём" variant="primary" icon="add" onPress={onBook} />
        </View>
      )}

      {sync && <DemoSync {...sync} />}
    </Page>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  visit: {
    gap: spacing.sm, padding: spacing.md, backgroundColor: colors.greenDark,
    borderRadius: radius.lg,
  },
  empty: {
    gap: spacing.md, padding: spacing.lg,
  },
  visitLabel: { ...typography.muted, color: colors.onGreenMuted },
  visitBody: { ...typography.body, color: colors.onGreen },
});
