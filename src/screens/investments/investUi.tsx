import React, { useMemo, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import { CandlestickChart, Coins, Gem, Landmark, PiggyBank, type LucideIcon } from 'lucide-react-native';
import { InvestmentType } from '../../types';
import { Theme } from '../../theme/palette';
import { useTheme } from '../../theme/ThemeContext';
import { INVESTMENT_TYPE_SHORT, ValuePoint } from '../../utils/investMath';
import { compact, fmtDay, fmtMonth } from '../../utils/format';

/** Icon per asset class, shared by every investment screen. */
export const INVESTMENT_TYPE_ICON: Record<InvestmentType, LucideIcon> = {
  mf: PiggyBank,
  stock: CandlestickChart,
  epf: Landmark,
  fd: Coins,
  gold: Gem,
};

/**
 * Asset-class colors in fixed order (mf, stock, epf, fd, gold).
 * Validated as a categorical set for both light and dark surfaces (adjacent CVD ΔE ≥ 9);
 * EPF/gold sit below 3:1 on light, so allocation bars always carry visible labels.
 */
const TYPE_COLORS_LIGHT: Record<InvestmentType, string> = {
  mf: '#2a78d6',
  stock: '#eb6834',
  epf: '#1baf7a',
  fd: '#6250d6',
  gold: '#eda100',
};
const TYPE_COLORS_DARK: Record<InvestmentType, string> = {
  mf: '#3987e5',
  stock: '#d95926',
  epf: '#199e70',
  fd: '#9085e9',
  gold: '#c98500',
};

export const typeColor = (t: Theme, type: InvestmentType) => (t.dark ? TYPE_COLORS_DARK : TYPE_COLORS_LIGHT)[type];

/** Green for gains, red for losses (text tokens of the theme). */
export const gainColor = (t: Theme, n: number) => (n > 0.5 ? t.colors.credit : n < -0.5 ? t.colors.debit : t.colors.textMuted);

// ───────────── Allocation bar ─────────────

export interface AllocationSlice {
  type: InvestmentType;
  value: number;
}

/**
 * Horizontal 100% bar of asset classes with a 2px surface gap between segments,
 * followed by a legend that names every class with its share and amount
 * (identity is never color alone).
 */
export function AllocationBar({ slices, gapColor, onGlass }: { slices: AllocationSlice[]; gapColor: string; onGlass?: boolean }) {
  const t = useTheme();
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0);
  const shown = slices.filter(s => s.value > 0);
  if (total <= 0 || !shown.length) return null;
  const textMain = onGlass ? t.colors.heroText : t.colors.text;
  const textMuted = onGlass ? t.colors.heroMuted : t.colors.textMuted;
  return (
    <View>
      <View style={[allocStyles.bar, { backgroundColor: gapColor }]}>
        {shown.map((s, i) => (
          <View
            key={s.type}
            style={{
              flex: s.value / total,
              backgroundColor: typeColor(t, s.type),
              marginLeft: i === 0 ? 0 : 2,
              borderTopLeftRadius: i === 0 ? 4 : 0,
              borderBottomLeftRadius: i === 0 ? 4 : 0,
              borderTopRightRadius: i === shown.length - 1 ? 4 : 0,
              borderBottomRightRadius: i === shown.length - 1 ? 4 : 0,
            }}
          />
        ))}
      </View>
      <View style={allocStyles.legend}>
        {shown.map(s => (
          <View key={s.type} style={allocStyles.legendItem}>
            <View style={[allocStyles.swatch, { backgroundColor: typeColor(t, s.type) }, onGlass && allocStyles.swatchRing]} />
            <Text style={[allocStyles.legendName, { color: textMain }]}>{INVESTMENT_TYPE_SHORT[s.type]}</Text>
            <Text style={[allocStyles.legendPct, { color: textMuted }]}>{`${Math.round((s.value / total) * 100)}%`}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const allocStyles = StyleSheet.create({
  bar: { flexDirection: 'row', height: 10, borderRadius: 4, overflow: 'hidden' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 9 },
  legendItem: { flexDirection: 'row', alignItems: 'center', marginRight: 12, marginBottom: 3 },
  swatch: { width: 9, height: 9, borderRadius: 3, marginRight: 5 },
  swatchRing: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.7)' },
  legendName: { fontSize: 11.5, fontWeight: '700' },
  legendPct: { fontSize: 11.5, fontWeight: '600', marginLeft: 4 },
});

// ───────────── Value chart ─────────────

/**
 * Invested (dashed, muted) vs current value (solid 2px line with soft area) over time.
 * Single y-axis, recessive grid, end label on the value line, press-and-drag crosshair readout.
 */
export function ValueChart({
  points,
  height = 170,
  color,
  showInvested = true,
}: {
  points: ValuePoint[];
  height?: number;
  color: string;
  showInvested?: boolean;
}) {
  const t = useTheme();
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const padL = 4;
  const padR = 4;
  const padT = 10;
  const padB = 20;

  const geo = useMemo(() => {
    if (!width || points.length < 2) return null;
    const vals = points.flatMap(p => (showInvested ? [p.value, p.invested] : [p.value]));
    let min = Math.min(...vals);
    let max = Math.max(...vals);
    if (max - min < 1) {
      max += 1;
      min -= 1;
    }
    const span = max - min;
    min = Math.max(0, min - span * 0.12);
    max = max + span * 0.08;
    const w = width - padL - padR;
    const h = height - padT - padB;
    const x = (i: number) => padL + (w * i) / (points.length - 1);
    const y = (v: number) => padT + h - ((v - min) / (max - min)) * h;
    const line = (key: 'value' | 'invested') =>
      points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ');
    const valuePath = line('value');
    const area = `${valuePath} L${x(points.length - 1).toFixed(1)},${(padT + h).toFixed(1)} L${x(0).toFixed(1)},${(padT + h).toFixed(1)} Z`;
    const grid = [0.25, 0.5, 0.75].map(f => padT + h * f);
    return { x, y, valuePath, investedPath: line('invested'), area, grid, baseY: padT + h, w };
  }, [width, points, height, showInvested]);

  const first = points[0]?.date;
  const last = points[points.length - 1]?.date;
  const spanDays = first && last ? (last.getTime() - first.getTime()) / 86_400_000 : 0;
  const fmtAxis = (d: Date) => (spanDays > 120 ? fmtMonth(d) : fmtDay(d));

  const idx = hover ?? points.length - 1;
  const focus = points[idx];

  const handleTouch = (evt: any) => {
    if (!geo) return;
    const lx = evt.nativeEvent.locationX as number;
    const i = Math.round(((lx - padL) / geo.w) * (points.length - 1));
    setHover(Math.max(0, Math.min(points.length - 1, i)));
  };

  return (
    <View>
      {/* Readout (always visible: latest point, or the touched one) */}
      {focus ? (
        <View style={chartStyles.readout}>
          <Text style={[chartStyles.readDate, { color: t.colors.textMuted }]}>
            {hover !== null ? fmtDay(focus.date) + ' ' + focus.date.getFullYear() : 'Today'}
          </Text>
          <View style={chartStyles.readRow}>
            <View style={[chartStyles.key, { backgroundColor: color }]} />
            <Text style={[chartStyles.readLabel, { color: t.colors.textMuted }]}>Value</Text>
            <Text style={[chartStyles.readValue, { color: t.colors.text }]}>{compact(focus.value)}</Text>
            {showInvested ? (
              <>
                <View style={[chartStyles.keyDash, { borderColor: t.colors.textMuted }]} />
                <Text style={[chartStyles.readLabel, { color: t.colors.textMuted }]}>Invested</Text>
                <Text style={[chartStyles.readValue, { color: t.colors.text }]}>{compact(focus.invested)}</Text>
              </>
            ) : null}
          </View>
        </View>
      ) : null}

      <View
        onLayout={onLayout}
        style={{ height }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={handleTouch}
        onResponderMove={handleTouch}
        onResponderRelease={() => setHover(null)}
        onResponderTerminate={() => setHover(null)}
      >
        {geo ? (
          <Svg width={width} height={height}>
            <Defs>
              <LinearGradient id="valFill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={color} stopOpacity={t.dark ? 0.28 : 0.18} />
                <Stop offset="1" stopColor={color} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            {geo.grid.map(gy => (
              <Line key={gy} x1={padL} x2={width - padR} y1={gy} y2={gy} stroke={t.colors.border} strokeWidth={1} />
            ))}
            <Line x1={padL} x2={width - padR} y1={geo.baseY} y2={geo.baseY} stroke={t.colors.border} strokeWidth={1} />
            <Path d={geo.area} fill="url(#valFill)" />
            {showInvested ? (
              <Path d={geo.investedPath} stroke={t.colors.textMuted} strokeWidth={1.5} strokeDasharray="4 4" fill="none" />
            ) : null}
            <Path d={geo.valuePath} stroke={color} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            {hover !== null ? (
              <>
                <Line x1={geo.x(idx)} x2={geo.x(idx)} y1={padT} y2={geo.baseY} stroke={t.colors.textMuted} strokeWidth={1} />
                {showInvested ? (
                  <Circle cx={geo.x(idx)} cy={geo.y(focus.invested)} r={4} fill={t.colors.surface} stroke={t.colors.textMuted} strokeWidth={2} />
                ) : null}
              </>
            ) : null}
            <Circle cx={geo.x(idx)} cy={geo.y(focus.value)} r={5} fill={color} stroke={t.colors.surface} strokeWidth={2} />
          </Svg>
        ) : null}
        {geo && first && last ? (
          <View style={chartStyles.axisRow} pointerEvents="none">
            <Text style={[chartStyles.axisText, { color: t.colors.textFaint }]}>{fmtAxis(first)}</Text>
            <Text style={[chartStyles.axisText, { color: t.colors.textFaint }]}>{fmtAxis(last)}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const chartStyles = StyleSheet.create({
  readout: { marginBottom: 6 },
  readDate: { fontSize: 11, fontWeight: '600' },
  readRow: { flexDirection: 'row', alignItems: 'center', marginTop: 3, flexWrap: 'wrap' },
  key: { width: 12, height: 3, borderRadius: 2, marginRight: 5 },
  keyDash: { width: 12, height: 0, borderTopWidth: 2, borderStyle: 'dashed', marginRight: 5, marginLeft: 12 },
  readLabel: { fontSize: 12, fontWeight: '600', marginRight: 5 },
  readValue: { fontSize: 13.5, fontWeight: '700' },
  axisRow: { position: 'absolute', left: 4, right: 4, bottom: 2, flexDirection: 'row', justifyContent: 'space-between' },
  axisText: { fontSize: 10.5, fontWeight: '600' },
});

// ───────────── Small switch ─────────────

export function Toggle({ on, onPress, label }: { on: boolean; onPress: () => void; label: string }) {
  const t = useTheme();
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={{
        width: 46,
        height: 28,
        borderRadius: 14,
        padding: 3,
        justifyContent: 'center',
        backgroundColor: on ? t.colors.credit : t.colors.bg2,
        borderWidth: 1,
        borderColor: on ? t.colors.credit : t.colors.border,
      }}
    >
      <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: '#FFFFFF', alignSelf: on ? 'flex-end' : 'flex-start' }} />
    </TouchableOpacity>
  );
}
