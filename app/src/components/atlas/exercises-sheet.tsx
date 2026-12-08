import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AtlasIcon } from '@/components/atlas/icon';
import { Sheet } from '@/components/atlas/sheet';
import { AtlasColors as C } from '@/constants/theme';
import type { DayLog, WorkoutEntry } from '@/lib/api';

type Props = {
  /** Today's saved workouts, oldest first (GET /v1/history/days/<today>). */
  workouts: DayLog['workouts'] | null;
  error: string | null;
  top: number;
  onClose: () => void;
  /** Puts this exercise's name in the composer, to log more of it. */
  onPick: (name: string) => void;
  /** Focuses the composer, from the "nothing logged yet" row. */
  onLogWorkout: () => void;
};

const loadText = (e: WorkoutEntry) => (e.weight === null ? 'bodyweight' : `${e.weight} ${e.unit}`);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The exercises saved today, like Today's macros does for meals. */
export function ExercisesSheet({ workouts, error, top, onClose, onPick, onLogWorkout }: Props) {
  if (!workouts) {
    return (
      <Sheet title="Today's exercises" top={top} onClose={onClose}>
        {error ? <Text style={styles.secondary}>{error}</Text> : <ActivityIndicator color={C.textSecondary} />}
      </Sheet>
    );
  }

  const entries = workouts.flatMap((w) => w.entries);
  const exerciseCount = new Set(entries.map((e) => e.name)).size;
  const setCount = entries.reduce((n, e) => n + e.sets, 0);

  return (
    <Sheet title="Today's exercises" top={top} onClose={onClose}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {entries.length > 0 && (
          <View style={styles.summary}>
            <Text style={styles.big}>{exerciseCount}</Text>
            <Text style={styles.secondary15}>
              {exerciseCount === 1 ? 'exercise' : 'exercises'} · {plural(setCount, 'set')}
            </Text>
          </View>
        )}

        {workouts.map((w) => (
          <View key={w.entries[0].logId} style={styles.gap8}>
            <Text style={styles.sectionLabel}>WORKOUT · {w.time}</Text>
            {w.entries.map((e) => (
              <Pressable
                key={e.logId}
                accessibilityRole="button"
                accessibilityHint="Starts a message to log more of this exercise"
                onPress={() => onPick(e.name)}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                <View style={styles.rowText}>
                  <Text style={styles.name}>{e.name}</Text>
                  <Text style={styles.secondary}>
                    {e.sets} × {e.reps} · {loadText(e)}
                  </Text>
                </View>
                <AtlasIcon name="chevron" size={16} color={C.textSecondary} />
              </Pressable>
            ))}
          </View>
        ))}

        {entries.length === 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Log a workout"
            onPress={onLogWorkout}
            style={({ pressed }) => [styles.empty, pressed && styles.pressed]}>
            <Text style={styles.secondary14}>No workouts logged yet today</Text>
            <Text style={styles.secondary}>Tap to log</Text>
          </Pressable>
        )}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: { flexShrink: 1 },
  body: { gap: 20 },
  summary: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  big: { fontSize: 44, fontWeight: '700', letterSpacing: -1, color: C.text },
  gap8: { gap: 8 },
  sectionLabel: { fontSize: 12, fontWeight: '600', letterSpacing: 1, color: C.textSecondary },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: C.surface2,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  pressed: { opacity: 0.8 },
  rowText: { gap: 2, flexShrink: 1 },
  name: { fontSize: 15, fontWeight: '500', color: C.text },
  empty: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: C.borderStrong,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  secondary: { fontSize: 13, color: C.textSecondary },
  secondary14: { fontSize: 14, color: C.textSecondary },
  secondary15: { fontSize: 15, color: C.textSecondary },
});
