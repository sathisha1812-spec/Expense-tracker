import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Svg, Path, Circle } from 'react-native-svg';
import { useStyles, useTheme } from './ThemeContext';
import { Theme } from './palette';
import { getCategoryColor } from './categories';

export interface DonutSlice {
  category: string;
  total: number;
}

interface CategoryDonutProps {
  /** Sorted largest first */
  slices: DonutSlice[];
  /** Label above the total, e.g. "Spent" */
  label?: string;
  /** Line under the total, e.g. "11 txns" */
  caption?: string;
  /** Shown instead of the legend when there is nothing to chart */
  emptyText?: string;
  size?: number;
}

const polar = (cx: number, cy: number, r: number, deg: number) => {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
};
const arc = (cx: number, cy: number, r: number, start: number, end: number) => {
  const a = polar(cx, cy, r, start);
  const b = polar(cx, cy, r, end);
  return ['M', a.x, a.y, 'A', r, r, 0, end - start <= 180 ? '0' : '1', 1, b.x, b.y].join(' ');
};
const formatRounded = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');

/**
 * Category donut + 2-column legend. One shared look for Home and the Categories page.
 */
export default function CategoryDonut({ slices, label = 'Spent', caption, emptyText = 'Nothing to show', size = 170 }: CategoryDonutProps) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const stroke = Math.round(size * 0.13);
  const radius = (size - stroke) / 2;
  const c = size / 2;
  const total = slices.reduce((s, x) => s + x.total, 0);
  const gap = slices.length > 1 ? 2 : 0; // degrees between slices
  let acc = 0;

  return (
    <View style={styles.wrap}>
      <View style={[styles.chart, { width: size, height: size }]}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Circle cx={c} cy={c} r={radius} fill="none" stroke={t.colors.bg2} strokeWidth={stroke} />
          {total > 0 &&
            slices.map((s, i) => {
              const sweep = (s.total / total) * 360;
              const start = acc;
              acc += sweep;
              const color = getCategoryColor(s.category);
              if (sweep >= 359.9) {
                return <Circle key={i} cx={c} cy={c} r={radius} fill="none" stroke={color} strokeWidth={stroke} />;
              }
              const end = sweep > gap * 2 ? start + sweep - gap : start + sweep;
              if (end - start <= 0.05) return null;
              return (
                <Path key={i} d={arc(c, c, radius, start, end)} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="butt" />
              );
            })}
        </Svg>
        <View style={styles.inner}>
          <Text style={styles.innerSub}>{label}</Text>
          <Text style={styles.innerAmount} numberOfLines={1} adjustsFontSizeToFit>
            {formatRounded(total)}
          </Text>
          {!!caption && <Text style={styles.innerSub}>{caption}</Text>}
        </View>
      </View>

      {total === 0 ? (
        <Text style={styles.empty}>{emptyText}</Text>
      ) : (
        <View style={styles.legend}>
          {slices.map(s => (
            <View key={s.category} style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: getCategoryColor(s.category) }]} />
              <Text style={styles.legendText} numberOfLines={1}>{s.category}</Text>
              <Text style={styles.legendPct}>{((s.total / total) * 100).toFixed(0)}%</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    wrap: { alignItems: 'center', paddingVertical: 4 },
    chart: { alignItems: 'center', justifyContent: 'center' },
    inner: { position: 'absolute', alignItems: 'center', justifyContent: 'center', width: 110 },
    innerAmount: { fontSize: 22, fontWeight: '800', color: t.colors.text, letterSpacing: -0.5 },
    innerSub: { fontSize: 11.5, fontWeight: '600', color: t.colors.textMuted },
    empty: { marginTop: 14, fontSize: 13, color: t.colors.textMuted },
    legend: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 18, width: '100%' },
    legendItem: { width: '50%', flexDirection: 'row', alignItems: 'center', paddingVertical: 5, paddingRight: 10 },
    dot: { width: 10, height: 10, borderRadius: 3, marginRight: 8 },
    legendText: { flex: 1, fontSize: 12.5, fontWeight: '600', color: t.colors.text },
    legendPct: { fontSize: 12.5, fontWeight: '700', color: t.colors.textMuted },
  });
