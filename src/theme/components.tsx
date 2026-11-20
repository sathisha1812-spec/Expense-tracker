import React from 'react';
import { StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { useTheme } from './ThemeContext';
import { getCategoryColor, getCategoryIcon, withAlpha } from './categories';
import { cardShadow, glowShadow } from './palette';
import GradientView from './GradientView';

/** Rounded tinted tile with the category's icon. */
export function CategoryIcon({ category, size = 44 }: { category: string; size?: number }) {
  const color = getCategoryColor(category);
  const Icon = getCategoryIcon(category);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.34),
        backgroundColor: withAlpha(color, 0.15),
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon size={Math.round(size * 0.45)} color={color} />
    </View>
  );
}

/** Standard surface card. */
export function Card({ style, children }: { style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: t.colors.surface,
          borderRadius: t.radius.xl,
          borderWidth: 1,
          borderColor: t.colors.border,
          padding: 16,
        },
        cardShadow(t),
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** Gradient hero card with decorative circles. */
export function HeroCard({ style, children }: { style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={[{ borderRadius: t.radius.xxl }, glowShadow(t), style]}>
      <GradientView colors={t.gradients.hero} style={{ borderRadius: t.radius.xxl, padding: 20 }}>
        <View pointerEvents="none" style={heroStyles.circle1} />
        <View pointerEvents="none" style={heroStyles.circle2} />
        {children}
      </GradientView>
    </View>
  );
}

const heroStyles = StyleSheet.create({
  circle1: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(255,255,255,0.10)',
    right: -70,
    top: -90,
  },
  circle2: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(255,255,255,0.07)',
    right: 40,
    bottom: -80,
  },
});

/** Primary gradient button. */
export function GradientButton({
  title,
  onPress,
  icon,
  style,
  height = 52,
  disabled,
}: {
  title: string;
  onPress?: () => void;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  height?: number;
  disabled?: boolean;
}) {
  const t = useTheme();
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      disabled={disabled}
      style={[{ borderRadius: t.radius.lg, opacity: disabled ? 0.5 : 1 }, glowShadow(t), style]}
    >
      <GradientView
        colors={t.gradients.hero}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={{
          height,
          borderRadius: t.radius.lg,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {icon ? <View style={{ marginRight: 8 }}>{icon}</View> : null}
        <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 15 }}>{title}</Text>
      </GradientView>
    </TouchableOpacity>
  );
}

/** Filter chip. */
export function Chip({
  label,
  active,
  onPress,
  icon,
  style,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  icon?: (color: string) => React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const fg = active ? t.colors.onAccent : t.colors.text;
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: 8,
          paddingHorizontal: 13,
          borderRadius: t.radius.pill,
          backgroundColor: active ? t.colors.accent : t.colors.surface,
          borderWidth: 1,
          borderColor: active ? t.colors.accent : t.colors.border,
          marginRight: 8,
        },
        style,
      ]}
    >
      {icon ? <View style={{ marginRight: 6 }}>{icon(fg)}</View> : null}
      <Text style={{ color: fg, fontSize: 12.5, fontWeight: '600' }} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

/** Square-ish icon button used in headers (back, refresh, more). */
export function IconButton({
  onPress,
  children,
  size = 42,
  style,
}: {
  onPress?: () => void;
  children: React.ReactNode;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      style={[
        {
          width: size,
          height: size,
          borderRadius: t.radius.md,
          backgroundColor: t.colors.surface,
          borderWidth: 1,
          borderColor: t.colors.border,
          alignItems: 'center',
          justifyContent: 'center',
        },
        cardShadow(t, 2),
        style,
      ]}
    >
      {children}
    </TouchableOpacity>
  );
}

/** Uppercase small section label (Settings groups, form labels). */
export function SectionLabel({ children, style }: { children: React.ReactNode; style?: any }) {
  const t = useTheme();
  return (
    <Text
      style={[
        {
          fontSize: 11.5,
          fontWeight: '700',
          color: t.colors.textMuted,
          textTransform: 'uppercase',
          letterSpacing: 0.8,
          marginTop: 18,
          marginBottom: 8,
          marginHorizontal: 2,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
