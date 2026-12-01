import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EntrySummary, FoodRow, MealTotals } from '@/components/atlas/chat-feed';
import { PrimaryButton } from '@/components/atlas/form';
import { AtlasIcon } from '@/components/atlas/icon';
import { AtlasColors as C } from '@/constants/theme';
import { getDayLog, type DayLog } from '@/lib/api';
import { dateKey, parseDateKey } from '@/lib/dates';

const MAX_WIDTH = 520;

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Everything saved on one day (YYYY-MM-DD). Read-only. */
export function DayScreen({ date }: { date: string }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [log, setLog] = useState<DayLog | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    getDayLog(date)
      .then(setLog)
      .catch((e) => setError(e instanceof Error ? e.message : 'Something went wrong.'));
  }, [date]);
  useEffect(load, [load]);

  const retry = () => {
    setError(null);
    load();
  };

  // On web the page can be opened or refreshed directly, with nothing to go back to.
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const day = parseDateKey(date);
  const weekday = day?.toLocaleDateString('en-US', { weekday: 'long' });
  const fullDate = day?.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const isToday = date === dateKey(new Date());
  const title = isToday ? 'Today' : (fullDate ?? 'Unknown date');

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.column}>
          <View style={styles.header}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              onPress={goBack}
              style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
              <AtlasIcon name="chevronLeft" size={22} color={C.text} />
            </Pressable>
            <View style={styles.titleBlock}>
              {day && <Text style={styles.secondary}>{isToday ? `${weekday}, ${fullDate}` : weekday}</Text>}
              <Text accessibilityRole="header" style={styles.title}>
                {title}
              </Text>
            </View>
          </View>

          {log ? (
            <Log log={log} />
          ) : error ? (
            <>
              <Text style={styles.empty}>{error}</Text>
              <PrimaryButton label="Try again" onPress={retry} />
            </>
          ) : (
            <ActivityIndicator color={C.textSecondary} />
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function Log({ log }: { log: DayLog }) {
  const { totals, meals, workouts } = log;
  const macros = [
    { label: 'Protein', grams: totals.protein_g, color: C.accent },
    { label: 'Carbs', grams: totals.carbs_g, color: C.carbs },
    { label: 'Fat', grams: totals.fat_g, color: C.fat },
  ];

  if (meals.length === 0 && workouts.length === 0) {
    return <Text style={styles.empty}>Nothing was logged on this day.</Text>;
  }

  return (
    <>
      {meals.length > 0 && (
        <View style={styles.card}>
          <View style={styles.kcalRow}>
            <Text style={styles.kcalBig}>{totals.kcal.toLocaleString()}</Text>
            <Text style={styles.kcalUnit}>kcal</Text>
          </View>
          <View style={styles.macros}>
            {macros.map((m) => (
              <View key={m.label} style={styles.macro}>
                <View style={styles.macroLabel}>
                  <View style={[styles.dot, { backgroundColor: m.color }]} />
                  <Text style={styles.secondary}>{m.label}</Text>
                </View>
                <Text style={styles.macroGrams}>{m.grams} g</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      <Section title="MEALS" empty={meals.length === 0 && 'No meals logged.'}>
        {meals.map((meal) => (
          <View key={meal.id} style={styles.card}>
            <CardHeader title={capitalize(meal.mealType)} time={meal.time} />
            {meal.items.map((item) => (
              <FoodRow key={item.itemId} item={item} kcal={item.totals.kcal} />
            ))}
            <MealTotals totals={meal.totals} />
          </View>
        ))}
      </Section>

      <Section title="WORKOUTS" empty={workouts.length === 0 && 'No workouts logged.'}>
        {workouts.map((workout) => (
          <View key={workout.entries[0].logId} style={styles.card}>
            <CardHeader title="Workout" time={workout.time} />
            {workout.entries.map((entry) => (
              <EntrySummary key={entry.logId} entry={entry} />
            ))}
          </View>
        ))}
      </Section>
    </>
  );
}

function Section({ title, empty, children }: { title: string; empty: string | false; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.sectionLabel}>
        {title}
      </Text>
      {empty ? <Text style={styles.secondary}>{empty}</Text> : children}
    </View>
  );
}

function CardHeader({ title, time }: { title: string; time: string }) {
  return (
    <View style={styles.cardHeader}>
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.secondary}>{time}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  scroll: { flexGrow: 1, paddingHorizontal: 20 },
  column: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', gap: 20 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.nav,
    borderWidth: 1,
    borderColor: C.border,
  },
  pressed: { opacity: 0.8 },
  titleBlock: { flexShrink: 1, gap: 2 },
  title: { fontSize: 30, fontWeight: '700', letterSpacing: -0.5, color: C.text },
  empty: { fontSize: 15, lineHeight: 21, color: C.textSecondary },
  card: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border, padding: 14, gap: 12 },
  kcalRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  kcalBig: { fontSize: 36, fontWeight: '700', letterSpacing: -1, color: C.text },
  kcalUnit: { fontSize: 15, color: C.textSecondary },
  macros: { flexDirection: 'row', gap: 8 },
  macro: { flex: 1, gap: 4 },
  macroLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  macroGrams: { fontSize: 16, fontWeight: '600', color: C.text },
  dot: { width: 8, height: 8, borderRadius: 4 },
  section: { gap: 8 },
  sectionLabel: { fontSize: 12, fontWeight: '600', letterSpacing: 1, color: C.textSecondary },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontSize: 16, fontWeight: '600', color: C.text },
  secondary: { fontSize: 13, color: C.textSecondary },
});
