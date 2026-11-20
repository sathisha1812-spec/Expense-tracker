import React from 'react';
import { StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import GradientView from './GradientView';
import { useStyles, useTheme } from './ThemeContext';
import { Theme, glowShadow } from './palette';

interface SectionCardProps {
  title: string;
  /** Short summary shown under the title, e.g. "Lock on" */
  meta?: string;
  /** Icon drawn on the tile at the left of the header */
  icon?: React.ReactNode;
  open: boolean;
  onToggle?: () => void;
  /** false = always open: the header is not tappable and has no chevron (the SMS scan card). Default true. */
  collapsible?: boolean;
  /**
   * 'light' (default): purple header, options on a light panel under it (inputs, lists and red buttons stay readable).
   * 'purple': the whole card is purple (the SMS scan card, whose controls are built for purple).
   */
  tone?: 'light' | 'purple';
  children?: React.ReactNode;
}

/**
 * One card per Settings section. The purple header is the tap target; when open, the section's
 * options sit inside the SAME card.
 */
export function SectionCard({ title, meta, icon, open, onToggle, collapsible = true, tone = 'light', children }: SectionCardProps) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const purple = tone === 'purple';

  const headContent = (
    <>
      {icon ? <View style={styles.tile}>{icon}</View> : null}
      <View style={styles.flex1}>
        <Text style={styles.title}>{title}</Text>
        {meta ? <Text style={styles.meta} numberOfLines={1}>{meta}</Text> : null}
      </View>
      {collapsible ? (open ? <ChevronUp size={18} color={t.colors.heroText} /> : <ChevronDown size={18} color={t.colors.heroText} />) : null}
    </>
  );
  const head = collapsible ? (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ expanded: open }}
      style={styles.head}
    >
      {headContent}
    </TouchableOpacity>
  ) : (
    <View style={styles.head}>{headContent}</View>
  );

  return (
    <View style={[styles.wrap, glowShadow(t)]}>
      <View style={styles.clip}>
        {purple ? (
          <GradientView colors={t.gradients.hero}>
            {head}
            {open ? <View style={styles.bodyPurple}>{children}</View> : null}
          </GradientView>
        ) : (
          <>
            <GradientView colors={t.gradients.hero}>{head}</GradientView>
            {open ? <View style={styles.bodyLight}>{children}</View> : null}
          </>
        )}
      </View>
    </View>
  );
}

/** A disclaimer / caution: ⚠️ symbol + soft box. Use tone="purple" inside the purple SMS card. */
export function Warn({
  children,
  tone = 'light',
  style,
}: {
  children?: React.ReactNode;
  tone?: 'light' | 'purple';
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles(makeStyles);
  const purple = tone === 'purple';
  return (
    <View style={[styles.warn, purple ? styles.warnPurple : styles.warnLight, style]}>
      <Text style={styles.warnIcon}>⚠️</Text>
      <Text style={[styles.warnText, purple ? styles.warnTextPurple : styles.warnTextLight]}>{children}</Text>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    wrap: { marginTop: 14, borderRadius: t.radius.xxl },
    clip: { borderRadius: t.radius.xxl, overflow: 'hidden' },
    head: { flexDirection: 'row', alignItems: 'center', columnGap: 12, paddingHorizontal: 16, paddingVertical: 15 },
    tile: {
      width: 38,
      height: 38,
      borderRadius: 13,
      backgroundColor: t.colors.heroGlass,
      alignItems: 'center',
      justifyContent: 'center',
    },
    flex1: { flex: 1 },
    title: { fontSize: 15.5, fontWeight: '700', color: t.colors.heroText },
    meta: { fontSize: 12, color: t.colors.heroMuted, marginTop: 2 },
    bodyPurple: { paddingHorizontal: 16, paddingBottom: 16 },
    bodyLight: {
      backgroundColor: t.colors.surface,
      borderWidth: 1,
      borderTopWidth: 0,
      borderColor: t.colors.border,
      borderBottomLeftRadius: t.radius.xxl,
      borderBottomRightRadius: t.radius.xxl,
      paddingHorizontal: 16,
      paddingVertical: 6,
    },
    warn: { flexDirection: 'row', alignItems: 'flex-start', columnGap: 8, borderRadius: 12, paddingHorizontal: 11, paddingVertical: 9 },
    warnLight: { backgroundColor: t.colors.warningSoft },
    warnPurple: { backgroundColor: t.colors.heroGlass },
    warnIcon: { fontSize: 13, lineHeight: 17 },
    warnText: { flex: 1, fontSize: 11.5, lineHeight: 16.5 },
    warnTextLight: { color: t.colors.textMuted },
    warnTextPurple: { color: t.colors.heroText },
  });
