import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Choice, Field, FormError, PrimaryButton } from '@/components/atlas/form';
import { AtlasIcon } from '@/components/atlas/icon';
import { LineChart, shortDate } from '@/components/atlas/line-chart';
import { AtlasColors as C } from '@/constants/theme';
import {
  getExercises,
  getStrength,
  getWeights,
  logWeight,
  type ProgressRange,
  type SavedExercise,
  type StrengthLog,
  type WeightLog,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';

const MAX_WIDTH = 520;

const RANGES: { value: ProgressRange; label: string }[] = [
  { value: '30', label: '1M' },
  { value: '90', label: '3M' },
  { value: '365', label: '1Y' },
  { value: 'all', label: 'All' },
];

/** Same bounds as the API (api/src/weights.ts): the profile's 30-300 kg. */
const WEIGHT_LIMITS = { lb: { min: 67, max: 660 }, kg: { min: 30, max: 300 } } as const;

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
/** "+2.5", "−1.2", or "±0", with a real minus sign. */
const signed = (n: number) => {
  const r = Math.round(n * 10) / 10;
  return r > 0 ? `+${fmt(r)}` : r < 0 ? `−${fmt(-r)}` : '±0';
};

/** Body weight over time with a daily weigh-in, and strength over time for one exercise. */
export function ProgressScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [range, setRange] = useState<ProgressRange>('90');

  // On web the page can be opened or refreshed directly, with nothing to go back to.
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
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
            <Text accessibilityRole="header" style={styles.title}>
              Progress
            </Text>
          </View>

          <Choice options={RANGES} value={range} onChange={setRange} />
          <BodyWeight range={range} />
          <Strength range={range} />
        </View>
      </ScrollView>
    </View>
  );
}

function BodyWeight({ range }: { range: ProgressRange }) {
  const [log, setLog] = useState<WeightLog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let current = true; // ignores an older range's answer arriving late
    getWeights(range)
      .then((l) => {
        if (!current) return;
        setLog(l);
        setError(null);
      })
      .catch((e) => current && setError(errorText(e)));
    return () => {
      current = false;
    };
  }, [range, reload]);

  const entries = log?.entries ?? [];
  const latest = entries[entries.length - 1];
  const change = entries.length > 1 ? latest.weight - entries[0].weight : null;
  const start = log?.start ?? null;
  // Since the start: from the latest weigh-in in view (the newest one when the range reaches today).
  const sinceStart = start && latest ? latest.weight - start.weight : null;

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>Body weight</Text>
        {log && latest && (
          <View style={styles.headline}>
            <Text style={styles.big}>
              {fmt(latest.weight)} <Text style={styles.unit}>{log.unit}</Text>
            </Text>
            {change !== null && (
              <Text style={styles.secondary}>
                {signed(change)} {log.unit} since {shortDate(entries[0].date)}
              </Text>
            )}
          </View>
        )}
      </View>

      {!log ? (
        error ? <Text style={styles.secondary}>{error}</Text> : <ActivityIndicator color={C.textSecondary} />
      ) : entries.length ? (
        <LineChart
          points={entries.map((e) => ({ date: e.date, value: e.weight }))}
          from={log.from}
          to={log.to}
          color={C.accent}
          label={`Body weight, ${entries.length} weigh-ins, from ${fmt(entries[0].weight)} to ${fmt(latest.weight)} ${log.unit}`}
          reference={start ? { value: start.weight, label: 'Start' } : undefined}
        />
      ) : (
        <Text style={styles.secondary}>No weigh-ins in this range yet. Log today&apos;s weight below to start the graph.</Text>
      )}

      {log && start && (
        <View style={styles.startRow}>
          <Text style={styles.secondary}>
            Started at {fmt(start.weight)} {log.unit}
            {start.date ? ` on ${shortDate(start.date)}` : ''}
          </Text>
          {sinceStart !== null && (
            <Text style={styles.sinceStart}>
              {signed(sinceStart)} {log.unit} since you started
            </Text>
          )}
        </View>
      )}

      {log && <WeighIn log={log} onLogged={() => setReload((n) => n + 1)} />}
    </View>
  );
}

/** Today's weigh-in: the logged weight with Change, or a box to enter it. */
function WeighIn({ log, onLogged }: { log: WeightLog; onLogged: () => void }) {
  const { setUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { min, max } = WEIGHT_LIMITS[log.unit];
  const last = log.entries[log.entries.length - 1];

  if (log.today !== null && !editing) {
    return (
      <View style={[styles.rowBetween, styles.weighedIn]}>
        <View style={styles.weighedInText}>
          <AtlasIcon name="check" size={16} color={C.accent} />
          <Text style={styles.body}>
            Today&apos;s weigh-in: {fmt(log.today)} {log.unit}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change today's weigh-in"
          onPress={() => {
            setText(fmt(log.today!));
            setEditing(true);
          }}
          hitSlop={8}>
          <Text style={styles.link}>Change</Text>
        </Pressable>
      </View>
    );
  }

  const save = async () => {
    const weight = Number(text);
    if (!text.trim() || !Number.isFinite(weight) || weight < min || weight > max) {
      setError(`Enter a weight between ${min} and ${max} ${log.unit}.`);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      // The weigh-in is now the profile weight too, so the profile screen shows it.
      setUser(await logWeight(weight));
      setEditing(false);
      setText('');
      onLogged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.weighIn}>
      <Field
        label="Today's weigh-in"
        suffix={log.unit}
        value={text}
        onChangeText={(v) => setText(v.replace(/[^0-9.]/g, ''))}
        placeholder={last ? fmt(last.weight) : undefined}
        keyboardType="decimal-pad"
        returnKeyType="done"
        onSubmitEditing={save}
        maxLength={5}
      />
      <FormError message={error} />
      <View style={styles.actions}>
        {editing && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setEditing(false);
              setError(null);
            }}
            style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        )}
        <View style={styles.flex}>
          <PrimaryButton label={editing ? 'Save' : 'Log weight'} onPress={save} disabled={!text.trim()} busy={saving} />
        </View>
      </View>
    </View>
  );
}

function Strength({ range }: { range: ProgressRange }) {
  const [exercises, setExercises] = useState<SavedExercise[] | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  // Every exercise and range loaded on this visit, so switching back is instant.
  const [loaded, setLoaded] = useState<Record<string, StrengthLog>>({});
  // The last one that arrived, kept on screen while the next loads (no blank flash).
  const [last, setLast] = useState<StrengthLog | null>(null);
  // Set once a load has taken a moment, to fade the old graph; quick loads don't flicker.
  const [slowKey, setSlowKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = picked === null ? null : `${picked}:${range}`;

  useEffect(() => {
    getExercises()
      .then((list) => {
        setExercises(list);
        setPicked((p) => p ?? list[0]?.exerciseId ?? null); // most recently trained first
      })
      .catch((e) => setError(errorText(e)));
  }, []);

  useEffect(() => {
    if (picked === null || key === null) return;
    let current = true; // an older pick's answer is still cached, but not put on screen
    const slow = setTimeout(() => setSlowKey(key), 250);
    getStrength(picked, range)
      .then((l) => {
        setLoaded((all) => ({ ...all, [key]: l }));
        if (!current) return;
        setLast(l);
        setError(null);
      })
      .catch((e) => current && setError(errorText(e)))
      .finally(() => clearTimeout(slow));
    return () => {
      current = false;
      clearTimeout(slow);
    };
  }, [picked, range, key]);

  const ready = key !== null ? loaded[key] : undefined;
  const shown = ready ?? last;
  const loading = !ready;
  const sessions = shown?.sessions ?? [];
  const weighted = sessions.filter((s) => s.topWeight !== null);
  // Bodyweight exercises (pull-ups, push-ups) are tracked by reps instead.
  const byReps = sessions.length > 0 && weighted.length === 0;
  const points = byReps
    ? sessions.map((s) => ({ date: s.date, value: s.reps }))
    : weighted.map((s) => ({ date: s.date, value: s.topWeight! }));
  const unit = byReps ? 'reps' : (shown?.unit ?? '');
  const latest = points[points.length - 1];
  const best = points.length ? Math.max(...points.map((p) => p.value)) : null;
  const change = points.length > 1 ? latest.value - points[0].value : null;
  const latestSession = sessions[sessions.length - 1];

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>Strength</Text>
        {latest && (
          <View style={styles.headline}>
            <Text style={styles.big}>
              {fmt(latest.value)} <Text style={styles.unit}>{unit}</Text>
            </Text>
            {change !== null && (
              <Text style={styles.secondary}>
                {signed(change)} {unit} since {shortDate(points[0].date)}
              </Text>
            )}
          </View>
        )}
      </View>

      {exercises === null ? (
        error ? <Text style={styles.secondary}>{error}</Text> : <ActivityIndicator color={C.textSecondary} />
      ) : exercises.length === 0 ? (
        <Text style={styles.secondary}>Save a workout in the chat to start tracking your strength.</Text>
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
            {exercises.map((ex) => {
              const selected = ex.exerciseId === picked;
              return (
                <Pressable
                  key={ex.exerciseId}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => setPicked(ex.exerciseId)}
                  style={({ pressed }) => [styles.pill, selected ? styles.pillOn : styles.pillOff, pressed && styles.pressed]}>
                  <Text style={[styles.pillText, selected && styles.pillTextOn]}>{ex.name}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {loading && error ? (
            <Text style={styles.secondary}>{error}</Text>
          ) : !shown ? (
            <ActivityIndicator color={C.textSecondary} />
          ) : points.length ? (
            <View
              accessibilityState={{ busy: loading }}
              style={[styles.strengthBody, loading && slowKey === key && styles.stale]}>
              <LineChart
                points={points}
                from={shown.from}
                to={shown.to}
                color={C.carbs}
                label={`${shown.exercise.name}, ${points.length} sessions, from ${fmt(points[0].value)} to ${fmt(latest.value)} ${unit}`}
              />
              <Text style={styles.secondary}>
                {byReps ? 'Most reps' : 'Heaviest set'} each day you trained
                {best !== null && ` · best ${fmt(best)} ${unit}`}
                {latestSession &&
                  ` · last: ${latestSession.topWeight === null ? `${latestSession.reps} reps` : `${fmt(latestSession.topWeight)} ${shown.unit} × ${latestSession.reps}`}`}
              </Text>
            </View>
          ) : (
            <Text style={styles.secondary}>
              No {shown.exercise.name.toLowerCase()} sessions in this range. Try a longer one.
            </Text>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  scroll: { flexGrow: 1, paddingHorizontal: 20 },
  column: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', gap: 16 },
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
  title: { fontSize: 30, fontWeight: '700', letterSpacing: -0.5, color: C.text },
  card: { backgroundColor: C.surface, borderRadius: 20, borderWidth: 1, borderColor: C.border, padding: 16, gap: 14 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  cardTitle: { flexShrink: 0, fontSize: 17, fontWeight: '600', color: C.text },
  headline: { alignItems: 'flex-end', gap: 2, flexShrink: 1 },
  big: { fontSize: 26, fontWeight: '700', letterSpacing: -0.5, color: C.text },
  unit: { fontSize: 15, fontWeight: '400', color: C.textSecondary },
  secondary: { fontSize: 13, lineHeight: 18, color: C.textSecondary },
  body: { fontSize: 15, color: C.textBody },
  link: { fontSize: 15, fontWeight: '600', color: C.accent },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  startRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12, rowGap: 2 },
  sinceStart: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: C.text },
  weighedIn: { borderTopWidth: 1, borderTopColor: C.border, paddingTop: 14, gap: 12 },
  weighedInText: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  weighIn: { gap: 10, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 14 },
  actions: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1 },
  cancel: {
    height: 52,
    paddingHorizontal: 20,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: C.borderStrong,
  },
  cancelText: { fontSize: 16, fontWeight: '600', color: C.text },
  pills: { gap: 8 },
  strengthBody: { gap: 14 },
  stale: { opacity: 0.5 },
  pill: { borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14, borderWidth: 1 },
  pillOff: { backgroundColor: C.nav, borderColor: C.border },
  pillOn: { backgroundColor: C.accent, borderColor: C.accent },
  pillText: { fontSize: 14, fontWeight: '600', color: C.textBody },
  pillTextOn: { color: C.onAccent },
});
