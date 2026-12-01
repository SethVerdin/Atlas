import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';

import { AtlasIcon } from '@/components/atlas/icon';
import { AtlasColors as C } from '@/constants/theme';
import { getLoggedDays, type LoggedDay } from '@/lib/api';
import { addMonths, dateKey, monthKey, monthWeeks } from '@/lib/dates';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MEAL_COLOR = C.accent;
const WORKOUT_COLOR = C.carbs;

type Props = {
  /** Called with the tapped day, as YYYY-MM-DD. */
  onPick: (date: string) => void;
};

/**
 * Month calendar that drops down from the header. Dots mark the days with saved meals
 * or workouts. Any day up to today can be opened; future days can't.
 */
export function CalendarDropdown({ onPick }: Props) {
  const now = new Date();
  const today = dateKey(now);
  const [month, setMonth] = useState(() => addMonths(now, 0));
  const key = monthKey(month);

  // Kept per month, so going back to one shows its dots right away while it refreshes.
  const [loaded, setLoaded] = useState<Record<string, LoggedDay[]>>({});
  const [failed, setFailed] = useState<{ month: string; message: string } | null>(null);

  useEffect(() => {
    let current = true;
    getLoggedDays(key)
      .then((days) => {
        setLoaded((all) => ({ ...all, [key]: days }));
        if (current) setFailed(null);
      })
      .catch((e) => {
        if (current) setFailed({ month: key, message: e instanceof Error ? e.message : 'Something went wrong.' });
      });
    return () => {
      current = false;
    };
  }, [key]);

  const days = loaded[key];
  const error = failed?.month === key ? failed.message : null;
  const byDate = new Map((days ?? []).map((d) => [d.date, d]));
  const atCurrentMonth = key >= monthKey(now);

  return (
    <Animated.View
      entering={FadeInUp.duration(180)}
      exiting={FadeOutUp.duration(150)}
      accessibilityLabel="Calendar"
      style={styles.dropdown}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.monthRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            onPress={() => setMonth(addMonths(month, -1))}
            style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}>
            <AtlasIcon name="chevronLeft" size={20} color={C.text} />
          </Pressable>
          <Text accessibilityRole="header" style={styles.month}>
            {month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next month"
            accessibilityState={{ disabled: atCurrentMonth }}
            disabled={atCurrentMonth}
            onPress={() => setMonth(addMonths(month, 1))}
            style={({ pressed }) => [styles.arrow, atCurrentMonth && styles.disabled, pressed && styles.pressed]}>
            <AtlasIcon name="chevron" size={20} color={C.text} />
          </Pressable>
        </View>

        <View>
          <View style={styles.week}>
            {WEEKDAYS.map((d) => (
              <Text key={d} style={styles.weekday}>
                {d}
              </Text>
            ))}
          </View>
          {monthWeeks(month).map((week, w) => (
            <View key={w} style={styles.week}>
              {week.map((day, i) =>
                day ? (
                  <DayCell key={i} day={day} today={today} logged={byDate.get(dateKey(day))} onPick={onPick} />
                ) : (
                  <View key={i} style={styles.cell} />
                ),
              )}
            </View>
          ))}
        </View>

        <View style={styles.legend}>
          {error ? (
            <Text style={styles.error}>{error}</Text>
          ) : !days ? (
            <ActivityIndicator size="small" color={C.textSecondary} />
          ) : (
            <>
              <View style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: MEAL_COLOR }]} />
                <Text style={styles.secondary}>Meals</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.dot, { backgroundColor: WORKOUT_COLOR }]} />
                <Text style={styles.secondary}>Workouts</Text>
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </Animated.View>
  );
}

type DayCellProps = { day: Date; today: string; logged?: LoggedDay; onPick: (date: string) => void };

function DayCell({ day, today, logged, onPick }: DayCellProps) {
  const key = dateKey(day);
  const isToday = key === today;
  const future = key > today; // YYYY-MM-DD sorts by date
  const label = [
    day.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }),
    isToday && 'today',
    logged?.hasMeals && 'meals logged',
    logged?.hasWorkouts && 'workout logged',
  ];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label.filter(Boolean).join(', ')}
      accessibilityState={{ disabled: future }}
      disabled={future}
      onPress={() => onPick(key)}
      style={({ pressed }) => [styles.cell, isToday && styles.today, pressed && styles.cellPressed]}>
      <Text style={[styles.dayNumber, isToday && styles.todayNumber, future && styles.disabled]}>{day.getDate()}</Text>
      <View style={styles.dots}>
        {logged?.hasMeals && <View style={[styles.dot, { backgroundColor: MEAL_COLOR }]} />}
        {logged?.hasWorkouts && <View style={[styles.dot, { backgroundColor: WORKOUT_COLOR }]} />}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dropdown: {
    position: 'absolute',
    top: 0,
    left: 12,
    right: 12,
    maxHeight: '100%', // scrolls on short screens
    backgroundColor: C.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.border,
    overflow: 'hidden',
  },
  content: { padding: 12, gap: 8 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  month: { fontSize: 17, fontWeight: '600', color: C.text },
  arrow: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: C.bubble },
  disabled: { opacity: 0.35 },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, paddingVertical: 6, textAlign: 'center', fontSize: 12, fontWeight: '500', color: C.textSecondary },
  cell: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  cellPressed: { backgroundColor: C.bubble },
  today: { borderColor: C.accent },
  dayNumber: { fontSize: 15, color: C.text },
  todayNumber: { fontWeight: '700', color: C.accent },
  dots: { flexDirection: 'row', gap: 3, height: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  legend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16, minHeight: 24 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  secondary: { fontSize: 13, color: C.textSecondary },
  error: { flexShrink: 1, fontSize: 13, textAlign: 'center', color: C.estimatedFg },
});
