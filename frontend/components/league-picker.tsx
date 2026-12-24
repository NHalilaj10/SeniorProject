import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { radius, spacing, useTheme } from '@/constants/theme';
import type { ConferenceId, SportId } from '@/lib/api';
import { SPORT_LABELS, useAppState } from '@/lib/app-state';
import { Divider, Row, Segmented, Txt } from './ui';

const SPORT_OPTIONS = (Object.keys(SPORT_LABELS) as SportId[]).map((value) => ({ value, label: `${SPORT_LABELS[value]} Soccer` }));

/** Chip showing the selected conference and sport; opens a sheet to change them. */
export function LeaguePicker() {
  const { colors } = useTheme();
  const { sport, setSport, conference, setConference, conferences, conferenceShort } = useAppState();
  const [open, setOpen] = useState(false);

  return (
    <>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md }}>
        <Pressable
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`League: ${conferenceShort(conference)} ${SPORT_LABELS[sport]} soccer. Change`}
          style={({ pressed }) => [styles.chip, { backgroundColor: colors.surface, borderColor: colors.border },
            pressed && { opacity: 0.8 }]}>
          <Txt variant="heading">{conferenceShort(conference)}</Txt>
          <Txt variant="label" tone="muted">{SPORT_LABELS[sport]} Soccer</Txt>
          <Ionicons name="chevron-down" size={16} color={colors.textMuted} />
        </Pressable>
      </View>

      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top', 'bottom']}>
          <Row style={{ padding: spacing.lg }}>
            <Txt variant="title" style={{ flex: 1 }}>Choose league</Txt>
            <Pressable onPress={() => setOpen(false)} hitSlop={12} accessibilityLabel="Close">
              <Ionicons name="close" size={24} color={colors.text} />
            </Pressable>
          </Row>
          <View style={{ paddingHorizontal: spacing.lg }}>
            <Segmented options={SPORT_OPTIONS} value={sport} onChange={setSport} />
          </View>
          <ScrollView contentContainerStyle={{ padding: spacing.lg }}>
            <View style={[styles.list, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {conferences.map((c, i) => {
                const active = c.id === conference;
                return (
                  <View key={c.id}>
                    {i > 0 && <Divider inset={spacing.lg} />}
                    <Pressable
                      onPress={() => { setConference(c.id as ConferenceId); setOpen(false); }}
                      style={({ pressed }) => [styles.item, pressed && { backgroundColor: colors.surfaceAlt }]}>
                      <View style={[styles.badge, { backgroundColor: active ? colors.accent : colors.surfaceAlt }]}>
                        <Txt variant="caption" tone={active ? 'onAccent' : 'muted'} style={{ fontWeight: '800' }}>{c.short}</Txt>
                      </View>
                      <Txt variant="body" style={{ flex: 1 }}>{c.name}</Txt>
                      {active ? <Ionicons name="checkmark" size={20} color={colors.accent} /> : null}
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

/** Men's / Women's switch for screens that span every conference (Matches). */
export function SportSwitch() {
  const { sport, setSport } = useAppState();
  return (
    <View style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.sm }}>
      <Segmented options={SPORT_OPTIONS} value={sport} onChange={setSport} />
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start',
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth,
  },
  list: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: spacing.lg, paddingVertical: 14 },
  badge: { minWidth: 48, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.sm, alignItems: 'center' },
});
