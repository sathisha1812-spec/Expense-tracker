import React, { useRef, useState } from 'react';
import { LayoutChangeEvent, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

let gradientSeq = 0;

interface GradientViewProps {
  colors: string[];
  style?: StyleProp<ViewStyle>;
  /** 0..1 fractions of the box. Default: top-left → bottom-right */
  start?: { x: number; y: number };
  end?: { x: number; y: number };
  children?: React.ReactNode;
}

/**
 * A View with a linear-gradient background, drawn with react-native-svg
 * (no extra native module needed). Pass borderRadius in `style` — children are clipped.
 */
export default function GradientView({
  colors,
  style,
  start = { x: 0, y: 0 },
  end = { x: 1, y: 1 },
  children,
}: GradientViewProps) {
  const id = useRef(`grad${++gradientSeq}`).current;
  const stops = colors.length > 1 ? colors : [colors[0], colors[0]];
  // Size the SVG in real pixels from layout. Percentage sizes ("100%") are not re-resolved by
  // react-native-svg on some Android devices when the view grows after first render (e.g. when
  // the window becomes edge-to-edge), which left un-painted strips at the bottom / right.
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize(prev => (prev && Math.abs(prev.w - width) < 0.5 && Math.abs(prev.h - height) < 0.5 ? prev : { w: width, h: height }));
  };

  return (
    <View style={[styles.base, { backgroundColor: stops[0] }, style]} onLayout={onLayout}>
      {!!size && (
      <Svg style={styles.fill} width={size.w} height={size.h} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1={start.x} y1={start.y} x2={end.x} y2={end.y}>
            {stops.map((c, i) => (
              <Stop key={i} offset={i / (stops.length - 1)} stopColor={c} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={size.w} height={size.h} fill={`url(#${id})`} />
      </Svg>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  // zIndex 0 makes this its own stacking context, so the gradient (zIndex -1) always
  // stays behind the children — including bare <svg> icons on web, which would
  // otherwise be painted under the absolutely-positioned gradient.
  base: { overflow: 'hidden', zIndex: 0 },
  fill: { ...StyleSheet.absoluteFillObject, zIndex: -1 },
});
