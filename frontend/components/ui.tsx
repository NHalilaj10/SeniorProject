import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { ReactNode, useState } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleProp, StyleSheet, Text, TextProps, TextStyle, View, ViewStyle,
} from 'react-native';

import { radius, spacing, useTheme } from '@/constants/theme';
import type { FormResult, TeamRef } from '@/lib/api';
import { initials } from '@/lib/format';

// ── text ─────────────────────────────────────────────────────────────────────

type Variant = 'display' | 'title' | 'heading' | 'body' | 'label' | 'caption';
type Tone = 'default' | 'muted' | 'faint' | 'accent' | 'live' | 'onAccent';

const variants: Record<Variant, TextStyle> = {
  display: { fontSize: 34, fontWeight: '800', letterSpacing: -0.5 },
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  heading: { fontSize: 16, fontWeight: '700' },
  body: { fontSize: 15, fontWeight: '500' },
  label: { fontSize: 13, fontWeight: '600' },
  caption: { fontSize: 12, fontWeight: '500' },
};

export function Txt({
  variant = 'body', tone = 'default', style, ...rest
}: TextProps & { variant?: Variant; tone?: Tone }) {
  const { colors } = useTheme();
  const color = {
    default: colors.text, muted: colors.textMuted, faint: colors.textFaint, accent: colors.accent,
    live: colors.live, onAccent: colors.onAccent,
  }[tone];
  return <Text {...rest} style={[variants[variant], { color, fontVariant: ['tabular-nums'] }, style]} />;
}

// ── layout ───────────────────────────────────────────────────────────────────

export function Card({ children, style, padded = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border },
      padded && { padding: spacing.lg }, style]}>
      {children}
    </View>
  );
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionHeader}>
      <Txt variant="heading">{title}</Txt>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={10}>
          <Txt variant="label" tone="accent">{action}</Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const { colors } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: inset }} />;
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center' }, style]}>{children}</View>;
}

// ── controls ─────────────────────────────────────────────────────────────────

export function Segmented<T extends string>({
  options, value, onChange, scrollable = false,
}: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; scrollable?: boolean }) {
  const { colors } = useTheme();
  const items = options.map((o) => {
    const active = o.value === value;
    return (
      <Pressable
        key={o.value}
        onPress={() => onChange(o.value)}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        style={[styles.segment, !scrollable && { flex: 1 }, active && { backgroundColor: colors.surface }]}>
        <Txt variant="label" tone={active ? 'default' : 'muted'} numberOfLines={1}>{o.label}</Txt>
      </Pressable>
    );
  });
  return scrollable ? (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.segmented, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
      {items}
    </ScrollView>
  ) : (
    <View style={[styles.segmented, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>{items}</View>
  );
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={[styles.chip, { borderColor: active ? colors.accent : colors.border,
        backgroundColor: active ? colors.accent : colors.surface }]}>
      <Txt variant="label" tone={active ? 'onAccent' : 'muted'}>{label}</Txt>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
      {children}
    </ScrollView>
  );
}

export function Button({ label, icon, onPress, variant = 'primary' }: {
  label: string; icon?: keyof typeof Ionicons.glyphMap; onPress: () => void; variant?: 'primary' | 'secondary';
}) {
  const { colors } = useTheme();
  const primary = variant === 'primary';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.button, {
        backgroundColor: primary ? colors.accent : colors.surfaceAlt,
        borderColor: primary ? colors.accent : colors.border, opacity: pressed ? 0.8 : 1,
      }]}>
      {icon ? <Ionicons name={icon} size={17} color={primary ? colors.onAccent : colors.text} /> : null}
      <Txt variant="label" tone={primary ? 'onAccent' : 'default'}>{label}</Txt>
    </Pressable>
  );
}

// ── imagery ──────────────────────────────────────────────────────────────────

export function TeamLogo({ team, size = 28 }: { team: Pick<TeamRef, 'name' | 'logo_url' | 'color' | 'text_color'>; size?: number }) {
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  if (team.logo_url && !failed) {
    return (
      <Image
        source={{ uri: team.logo_url }}
        style={{ width: size, height: size }}
        contentFit="contain"
        transition={150}
        onError={() => setFailed(true)}
        accessibilityLabel={`${team.name} logo`}
      />
    );
  }
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
      backgroundColor: team.color ?? colors.surfaceAlt, borderWidth: team.color ? 0 : 1, borderColor: colors.border }}>
      <Text style={{ fontSize: size * 0.38, fontWeight: '800', color: team.color ? team.text_color ?? '#fff' : colors.textMuted }}>
        {initials(team.name)}
      </Text>
    </View>
  );
}

export function PlayerPhoto({ name, uri, size = 40 }: { name: string; uri: string | null | undefined; size?: number }) {
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  const frame = { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.surfaceAlt };
  if (uri && !failed) {
    return (
      <Image source={{ uri }} style={frame} contentFit="cover" contentPosition="top" transition={150}
        onError={() => setFailed(true)} accessibilityLabel={name} />
    );
  }
  return (
    <View style={[frame, { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border }]}>
      <Text style={{ fontSize: size * 0.36, fontWeight: '700', color: colors.textMuted }}>{initials(name)}</Text>
    </View>
  );
}

// ── small data displays ──────────────────────────────────────────────────────

export function FormBadges({ form, size = 20 }: { form: FormResult[]; size?: number }) {
  const { colors } = useTheme();
  const bg = { W: colors.win, D: colors.draw, L: colors.loss };
  return (
    <Row style={{ gap: 3 }}>
      {form.map((r, i) => (
        <View key={i} style={{ width: size, height: size, borderRadius: 5, backgroundColor: bg[r],
          alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontSize: size * 0.55, fontWeight: '800' }}>{r}</Text>
        </View>
      ))}
    </Row>
  );
}

export function LiveDot() {
  const { colors } = useTheme();
  return <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.live }} />;
}

export function StatTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.tile, { backgroundColor: colors.surfaceAlt }]}>
      <Txt variant="title">{value}</Txt>
      <Txt variant="caption" tone="muted" numberOfLines={1}>{label}</Txt>
      {sub ? <Txt variant="caption" tone="faint" numberOfLines={1}>{sub}</Txt> : null}
    </View>
  );
}

/** Two-sided comparison bar used on match and compare screens. */
export function CompareBar({ label, left, right, leftLabel, rightLabel, lowerIsBetter = false }: {
  label: string; left: number | null; right: number | null; leftLabel?: string; rightLabel?: string; lowerIsBetter?: boolean;
}) {
  const { colors } = useTheme();
  const l = left ?? 0;
  const r = right ?? 0;
  const total = l + r;
  const leftShare = total ? l / total : 0.5;
  const leftWins = left != null && right != null && (lowerIsBetter ? l < r : l > r);
  const rightWins = left != null && right != null && (lowerIsBetter ? r < l : r > l);
  return (
    <View style={{ gap: 6, paddingVertical: 8 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt variant="heading" tone={leftWins ? 'accent' : 'default'} style={{ minWidth: 48 }}>{leftLabel ?? (left ?? '–')}</Txt>
        <Txt variant="label" tone="muted" style={{ flex: 1, textAlign: 'center' }}>{label}</Txt>
        <Txt variant="heading" tone={rightWins ? 'accent' : 'default'} style={{ minWidth: 48, textAlign: 'right' }}>
          {rightLabel ?? (right ?? '–')}
        </Txt>
      </Row>
      <Row style={{ gap: 4 }}>
        <View style={[styles.barTrack, { backgroundColor: colors.surfaceAlt }]}>
          <View style={{ alignSelf: 'flex-end', width: `${leftShare * 100}%`, height: '100%', borderRadius: 3,
            backgroundColor: leftWins ? colors.accent : colors.textFaint }} />
        </View>
        <View style={[styles.barTrack, { backgroundColor: colors.surfaceAlt }]}>
          <View style={{ width: `${(1 - leftShare) * 100}%`, height: '100%', borderRadius: 3,
            backgroundColor: rightWins ? colors.accent : colors.textFaint }} />
        </View>
      </Row>
    </View>
  );
}

// ── states ───────────────────────────────────────────────────────────────────

export function Loading() {
  const { colors } = useTheme();
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.accent} />
    </View>
  );
}

export function ErrorState({ onRetry, message }: { onRetry?: () => void; message?: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.center}>
      <Ionicons name="cloud-offline-outline" size={36} color={colors.textFaint} />
      <Txt variant="heading" style={{ marginTop: spacing.md }}>Couldn’t load this</Txt>
      <Txt tone="muted" style={{ textAlign: 'center', marginTop: 4 }}>
        {message ?? 'Check your connection and try again.'}
      </Txt>
      {onRetry ? <View style={{ marginTop: spacing.lg }}><Button label="Try again" onPress={onRetry} /></View> : null}
    </View>
  );
}

export function EmptyState({ icon = 'football-outline', title, message }: {
  icon?: keyof typeof Ionicons.glyphMap; title: string; message?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.center}>
      <Ionicons name={icon} size={36} color={colors.textFaint} />
      <Txt variant="heading" style={{ marginTop: spacing.md, textAlign: 'center' }}>{title}</Txt>
      {message ? <Txt tone="muted" style={{ textAlign: 'center', marginTop: 4 }}>{message}</Txt> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  sectionHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.sm,
  },
  segmented: { flexDirection: 'row', padding: 3, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, gap: 2 },
  segment: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: radius.sm, alignItems: 'center' },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: radius.pill, borderWidth: 1 },
  chipRow: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  button: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 12, paddingHorizontal: 18, borderRadius: radius.md, borderWidth: 1,
  },
  tile: { flexGrow: 1, flexBasis: '30%', borderRadius: radius.md, padding: spacing.md, gap: 2 },
  barTrack: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, minHeight: 240 },
});
