import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Clinic } from '../../../demo';
import { CLINIC_META, type ClinicId } from '../../data/clinicalData';
import { FONTS, LIQUID_THEME, RADIUS, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { LiquidGlassSurface } from './LiquidGlassShader';

const SHEET_BRANCH_LABEL: Record<ClinicId, string> = {
  north: 'Центральный',
  city: 'Диагностик Плюс',
};

export function ClinicSwitcherSheet({
  visible,
  clinics,
  selectedClinicId,
  allowedClinicIds,
  onSelect,
  onClose,
}: {
  visible: boolean;
  clinics: readonly Clinic[];
  selectedClinicId: ClinicId;
  allowedClinicIds?: readonly ClinicId[];
  onSelect: (clinic: Clinic) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [deniedMessage, setDeniedMessage] = useState<string | null>(null);

  function handleClose() {
    setDeniedMessage(null);
    onClose();
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <View style={styles.backdrop}>
        <Pressable
          style={styles.backdropDismiss}
          onPress={handleClose}
          accessibilityLabel="Закрыть выбор клиники"
        />
        <LiquidGlassSurface
          variant="glass"
          radius={28}
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, SPACING.xl) }]}
        >
          <View style={styles.sheetInner}>
            <View style={styles.handle} />
            <View style={styles.header}>
              <Text style={styles.headerTitle}>Выберите клинику</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Закрыть"
                onPress={handleClose}
                style={styles.closeBtn}
              >
                <Ionicons name="close" size={20} color={LIQUID_THEME.textSecondary} />
              </Pressable>
            </View>

            {deniedMessage && (
              <View style={styles.warningBox} accessibilityRole="alert">
                <Ionicons name="shield-outline" size={18} color={LIQUID_THEME.dangerText} />
                <Text style={styles.warningText}>{deniedMessage}</Text>
              </View>
            )}

            <View style={styles.list}>
              {clinics.map((clinic) => {
                const meta = CLINIC_META[clinic.id];
                const isSelected = clinic.id === selectedClinicId;
                const isAllowed = !allowedClinicIds || allowedClinicIds.includes(clinic.id);

                return (
                  <LiquidGlassSurface
                    key={clinic.id}
                    variant={isSelected && isAllowed ? 'accent' : 'glass'}
                    radius={16}
                    accessibilityRole="button"
                    accessibilityLabel={`${meta.name}, ${SHEET_BRANCH_LABEL[clinic.id]}${isAllowed ? '' : ', Нет доступа'}`}
                    onPress={() => {
                      if (!isAllowed) {
                        setDeniedMessage(
                          `Доступ к «${meta.name}» ограничен правами вашей учётной записи`,
                        );
                        return;
                      }
                      setDeniedMessage(null);
                      onSelect(clinic);
                      onClose();
                    }}
                    style={!isAllowed ? styles.itemDisabled : undefined}
                  >
                    <View style={styles.itemInner}>
                      <View style={styles.itemIcon}>
                        <Ionicons
                          name="business-outline"
                          size={20}
                          color={isAllowed ? LIQUID_THEME.textPrimary : LIQUID_THEME.textMuted}
                        />
                      </View>
                      <View style={styles.itemBody}>
                        <View style={styles.titleRow}>
                          <Text style={[styles.itemTitle, isSelected && isAllowed && styles.textOnWhite]} numberOfLines={1}>
                            {meta.name} · {SHEET_BRANCH_LABEL[clinic.id]}
                          </Text>
                          {!isAllowed && (
                            <View style={styles.deniedBadge}>
                              <Text style={styles.deniedText}>Нет доступа</Text>
                            </View>
                          )}
                        </View>
                        <Text style={[styles.itemMeta, isSelected && isAllowed && styles.subOnWhite]}>{meta.address}</Text>
                        <Text style={[styles.itemHours, isSelected && isAllowed && styles.subOnWhite]}>{meta.hours}</Text>
                      </View>
                      {isSelected && isAllowed && (
                        <Ionicons name="checkmark-circle" size={22} color={LIQUID_THEME.bgVoid} />
                      )}
                    </View>
                  </LiquidGlassSurface>
                );
              })}
            </View>
          </View>
        </LiquidGlassSurface>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 7, 14, 0.72)',
    justifyContent: 'flex-end',
  },
  backdropDismiss: {
    flex: 1,
  },
  sheet: {
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  sheetInner: {
    padding: SPACING.xl,
    gap: SPACING.lg,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: LIQUID_THEME.rimSideSoft,
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 18,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.pill,
    backgroundColor: LIQUID_THEME.bgSurfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    backgroundColor: LIQUID_THEME.dangerBg,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
  },
  warningText: {
    ...TYPOGRAPHY.caption,
    color: LIQUID_THEME.dangerText,
    flex: 1,
    lineHeight: 18,
  },
  list: {
    gap: SPACING.md,
  },
  itemDisabled: {
    opacity: 0.65,
  },
  itemInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.md,
  },
  itemIcon: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemBody: {
    flex: 1,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  itemTitle: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: LIQUID_THEME.textPrimary,
    flexShrink: 1,
  },
  itemMeta: {
    ...TYPOGRAPHY.caption,
    color: LIQUID_THEME.textSecondary,
  },
  itemHours: {
    ...TYPOGRAPHY.caption,
    color: LIQUID_THEME.textMuted,
  },
  deniedBadge: {
    backgroundColor: LIQUID_THEME.dangerBg,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
  },
  deniedText: {
    ...TYPOGRAPHY.micro,
    color: LIQUID_THEME.dangerText,
  },
  textOnWhite: {
    color: '#09090B',
  },
  subOnWhite: {
    color: '#3F3F46',
  },
});
