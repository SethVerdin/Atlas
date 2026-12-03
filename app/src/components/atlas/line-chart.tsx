import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { AtlasColors as C } from '@/constants/theme';

export type ChartPoint = { date: string; value: number };

type Props = {
  /** Oldest first. Dates are YYYY-MM-DD. */
  points: ChartPoint[];
  /** First and last day of the x axis. With no `from` ("all"), the axis starts at the first point. */
  from: string | null;
  to: string;
  color: string;
  /** Read out by screen readers, e.g. "Body weight from 184 to 181 lb". */
  label: string;
  /** A dashed level line with a short label, e.g. the starting weight. */
  reference?: { value: number; label: string };
  height?: number;
};

const PAD = { top: 10, right: 10, bottom: 22, left: 40 };

// Browsers draw SVG text in a serif font unless told otherwise; phones use the system font.
const LABEL = {
  fontSize: 11,
  fill: C.textSecondary,
  fontFamily: Platform.OS === 'web' ? 'system-ui, -apple-system, "Segoe UI", sans-serif' : undefined,
};
const DAY_MS = 24 * 60 * 60 * 1000;

/** Days since 1970 for a YYYY-MM-DD date (no time zones involved). */
const dayNumber = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
};

/** "Nov 3", or "Nov 3, 2025" when it isn't this year. */
export const shortDate = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  const year = y === new Date().getFullYear() ? undefined : 'numeric';
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year });
};

/** A round step (1, 2, 2.5, 5, 10, ...) of about `raw`. */
function niceStep(raw: number) {
  const exp = 10 ** Math.floor(Math.log10(raw));
  const f = raw / exp;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * exp;
}

/** Y axis bounds and gridlines with round numbers, a little beyond the data. */
function yTicks(values: number[]) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const step = niceStep(max > min ? (max - min) / 3 : Math.max(1, Math.abs(max) * 0.02));
  let lo = Math.floor(min / step) * step;
  let hi = Math.ceil(max / step) * step;
  if (lo === hi) {
    lo -= step;
    hi += step;
  }
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 10) / 10);
  return { lo, hi, ticks };
}

/** A line graph of values over days, sized to the width it's given. */
export function LineChart({ points, from, to, color, label, reference, height = 180 }: Props) {
  const [width, setWidth] = useState(0);

  const first = from ?? points[0]?.date ?? to;
  let x0 = dayNumber(first);
  const x1 = dayNumber(to);
  if (x1 - x0 < 1) x0 = x1 - 1; // a single day still needs some width
  // The reference line is always in view, even when the data has moved away from it.
  const { lo, hi, ticks } = yTicks([...points.map((p) => p.value), ...(reference ? [reference.value] : [])]);

  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  const x = (date: string) => PAD.left + ((dayNumber(date) - x0) / (x1 - x0)) * plotW;
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * plotH;

  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={[styles.root, { height }]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && (
        <Svg width={width} height={height}>
          {ticks.map((t) => (
            <Line key={`g${t}`} x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={C.border} strokeWidth={1} />
          ))}
          {ticks.map((t) => (
            <SvgText key={`t${t}`} x={PAD.left - 8} y={y(t) + 4} textAnchor="end" {...LABEL}>
              {Number.isInteger(t) ? t : t.toFixed(1)}
            </SvgText>
          ))}
          <SvgText x={PAD.left} y={height - 6} textAnchor="start" {...LABEL}>
            {shortDate(first)}
          </SvgText>
          <SvgText x={width - PAD.right} y={height - 6} textAnchor="end" {...LABEL}>
            {shortDate(to)}
          </SvgText>

          {reference && (
            <>
              <Line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={y(reference.value)}
                y2={y(reference.value)}
                stroke={C.textSecondary}
                strokeWidth={1}
                strokeDasharray="4 4"
              />
              <SvgText x={width - PAD.right} y={y(reference.value) - 5} textAnchor="end" {...LABEL}>
                {reference.label}
              </SvgText>
            </>
          )}

          {points.length > 1 && (
            <Path d={path} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          )}
          {points.map((p) => (
            <Circle key={p.date} cx={x(p.date)} cy={y(p.value)} r={3} fill={color} />
          ))}
          {last && <Circle cx={x(last.date)} cy={y(last.value)} r={6} fill={color} fillOpacity={0.25} />}
        </Svg>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: '100%' },
});
