import { useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AtlasIcon } from '@/components/atlas/icon';
import { SourceTag } from '@/components/atlas/source-tag';
import { AtlasColors as C } from '@/constants/theme';
import type { ChatMessage, Draft, DraftEdits, Macros, MealDraft, MealItem, WorkoutDraft, WorkoutEntry } from '@/lib/api';

type Props = {
  messages: ChatMessage[];
  /** Text the user just sent, shown until Atlas answers. */
  sending: string | null;
  error: string | null;
  onSave: (messageId: number, type: Draft['type'], edits: DraftEdits) => Promise<void>;
  /** Puts an example into the chat box (from the empty feed's suggestions). */
  onSuggest: (text: string) => void;
};

/** Examples on the empty feed. Tapping one fills the chat box without sending it. */
const SUGGESTIONS = ['2 eggs and toast for breakfast', 'Bench press 3x8 at 185', 'Chicken burrito bowl for lunch'];

/** Show a time label above a message when it starts a new burst of chat. */
const TIME_GAP_MS = 10 * 60 * 1000;

function timeLabel(iso: string) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === new Date().toDateString()) return time;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
}

export function ChatFeed({ messages, sending, error, onSave, onSuggest }: Props) {
  const scrollRef = useRef<ScrollView>(null);
  return (
    <ScrollView
      ref={scrollRef}
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}>
      {messages.length === 0 && !sending && <Welcome onSuggest={onSuggest} />}

      {messages.map((m, i) => {
        const prev = messages[i - 1];
        const showTime =
          !prev || new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() > TIME_GAP_MS;
        return (
          <View key={m.id} style={styles.gap12}>
            {showTime && <Text style={styles.time}>{timeLabel(m.createdAt)}</Text>}
            {m.role === 'user' ? (
              <UserBubble text={m.text} />
            ) : (
              <View style={styles.agent}>
                <AtlasLabel />
                <Text style={styles.agentText}>{m.text}</Text>
                {m.drafts.map((d) =>
                  d.type === 'workout' ? (
                    <WorkoutCard key="workout" draft={d} onSave={(edits) => onSave(m.id, 'workout', edits)} />
                  ) : (
                    <MealDraftCard key="meal" draft={d} onSave={(edits) => onSave(m.id, 'meal', edits)} />
                  ),
                )}
              </View>
            )}
          </View>
        );
      })}

      {sending && (
        <>
          <UserBubble text={sending} />
          <View style={styles.thinking}>
            <ActivityIndicator size="small" color={C.textSecondary} />
            <Text style={styles.secondary}>Atlas is thinking…</Text>
          </View>
        </>
      )}

      {error && (
        <View style={styles.error}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}
    </ScrollView>
  );
}

function Welcome({ onSuggest }: { onSuggest: (text: string) => void }) {
  return (
    <View style={styles.welcome}>
      <Text accessibilityRole="header" style={styles.welcomeTitle}>
        What did you eat or lift?
      </Text>
      <Text style={styles.welcomeBody}>Type it or say it the way you would to a friend, and Atlas logs it.</Text>
      <View style={styles.suggestions}>
        {SUGGESTIONS.map((s) => (
          <Pressable
            key={s}
            accessibilityRole="button"
            accessibilityHint="Puts this example in the chat box"
            onPress={() => onSuggest(s)}
            style={({ pressed }) => [styles.suggestion, pressed && styles.pressed]}>
            <Text style={styles.suggestionText}>{s}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Marks Atlas's replies, since they aren't in bubbles. */
function AtlasLabel() {
  return <Text style={styles.atlasName}>Atlas</Text>;
}

function UserBubble({ text }: { text: string }) {
  return (
    <View style={styles.userBubble}>
      <Text style={styles.userText}>{text}</Text>
    </View>
  );
}

// ---- Workout ----

const loadText = (e: { weight: number | null; unit: string }) =>
  e.weight === null ? 'bodyweight' : `${e.weight} ${e.unit}`;

type SetFields = { sets: string; reps: string; weight: string };

function WorkoutCard({ draft, onSave }: { draft: WorkoutDraft; onSave: (edits: DraftEdits) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [fields, setFields] = useState<SetFields[]>([]);
  const saved = draft.status === 'saved';

  if (saved) {
    return (
      <View style={[styles.card, styles.workoutCard]}>
        <View style={[styles.gap8, styles.shrink]}>
          {draft.entries.map((e) => (
            <EntrySummary key={e.logId} entry={e} />
          ))}
        </View>
        <SavedBadge />
      </View>
    );
  }

  const startEdit = () => {
    setFields(
      draft.entries.map((e) => ({ sets: String(e.sets), reps: String(e.reps), weight: e.weight === null ? '' : String(e.weight) })),
    );
    setEditing(true);
  };
  const update = (i: number, key: keyof SetFields, value: string) =>
    setFields((f) => f.map((row, j) => (j === i ? { ...row, [key]: value } : row)));

  const edits = (): DraftEdits | null => {
    if (!editing) return {};
    const entries = draft.entries.map((e, i) => ({
      logId: e.logId,
      sets: Number(fields[i].sets),
      reps: Number(fields[i].reps),
      weight: fields[i].weight.trim() === '' ? null : Number(fields[i].weight),
    }));
    // Same limits as the API (DraftEdits in api/src/drafts.ts).
    const between = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
    const valid = entries.every(
      (e) => between(e.sets, 1, 30) && between(e.reps, 1, 100) && (e.weight === null || (e.weight >= 0 && e.weight <= 1500)),
    );
    return valid ? { entries } : null;
  };

  return (
    <View style={[styles.card, styles.draftCard]}>
      <CardHeader title="Workout" />
      {draft.entries.map((e, i) =>
        editing ? (
          <View key={e.logId} style={styles.gap6}>
            <Text style={styles.foodName}>{e.name}</Text>
            <View style={styles.editRow}>
              <NumberField label="sets" value={fields[i].sets} onChange={(v) => update(i, 'sets', v)} />
              <Text style={styles.secondary}>×</Text>
              <NumberField label="reps" value={fields[i].reps} onChange={(v) => update(i, 'reps', v)} />
              <Text style={styles.secondary}>·</Text>
              <NumberField
                label={e.unit}
                placeholder="body"
                value={fields[i].weight}
                onChange={(v) => update(i, 'weight', v)}
              />
            </View>
          </View>
        ) : (
          <EntrySummary key={e.logId} entry={e} />
        ),
      )}
      <DraftActions editing={editing} onEdit={startEdit} onDone={() => setEditing(false)} getEdits={edits} onSave={onSave} />
    </View>
  );
}

/** One exercise line. Also used by the day screen. */
export function EntrySummary({ entry }: { entry: WorkoutEntry }) {
  return (
    <View style={styles.gap2}>
      <Text style={styles.cardTitle}>{entry.name}</Text>
      <Text style={styles.secondary}>
        {entry.sets} × {entry.reps} · {loadText(entry)}
      </Text>
    </View>
  );
}

// ---- Meal ----

const round1 = (n: number) => Math.round(n * 10) / 10;

function scale(per100g: Macros, grams: number): Macros {
  const f = grams / 100;
  return {
    kcal: per100g.kcal * f,
    protein_g: per100g.protein_g * f,
    carbs_g: per100g.carbs_g * f,
    fat_g: per100g.fat_g * f,
  };
}

function MealDraftCard({ draft, onSave }: { draft: MealDraft; onSave: (edits: DraftEdits) => Promise<void> }) {
  const saved = draft.status === 'saved';
  return (
    <MealCard
      title={capitalize(draft.mealType)}
      status={draft.status}
      items={draft.items}
      totals={draft.totals}
      onSave={saved ? undefined : onSave}
    />
  );
}

/**
 * A meal's foods and totals. A draft has Edit and Save. A saved meal has an Edit button
 * only when `onSave` is given (the meal screen); its Save closes editing once it succeeds,
 * and a failed save should throw so the edits stay on screen.
 */
export function MealCard({
  title,
  status,
  items,
  totals: savedTotals,
  onSave,
}: {
  title: string;
  status: 'draft' | 'saved';
  items: MealItem[];
  totals: Macros;
  onSave?: (edits: DraftEdits) => Promise<void>;
}) {
  const [edit, setEditing] = useState(false);
  const [grams, setGrams] = useState<string[]>([]);
  const saved = status === 'saved';
  const editing = edit && !!onSave;

  // While editing, preview totals from the per-100 g values; the API recomputes on save.
  const gramsAt = (i: number) => (editing ? Number(grams[i]) || 0 : items[i].grams);
  const itemTotals = items.map((item, i) => (editing ? scale(item.per100g, gramsAt(i)) : item.totals));
  const totals = editing
    ? itemTotals.reduce(
        (t, x) => ({
          kcal: t.kcal + x.kcal,
          protein_g: t.protein_g + x.protein_g,
          carbs_g: t.carbs_g + x.carbs_g,
          fat_g: t.fat_g + x.fat_g,
        }),
        { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
      )
    : savedTotals;

  const edits = (): DraftEdits | null => {
    if (!editing) return {};
    const changed = items.map((item, i) => ({ itemId: item.itemId, grams: Number(grams[i]) }));
    return changed.every((x) => x.grams > 0 && x.grams <= 3000) ? { items: changed } : null;
  };

  return (
    <View style={[styles.card, styles.draftCard]}>
      <CardHeader title={title} saved={saved} />

      {items.map((item, i) => (
        <FoodRow
          key={item.itemId}
          item={item}
          kcal={itemTotals[i].kcal}
          grams={
            editing ? (
              <NumberField
                label="g"
                value={grams[i]}
                onChange={(v) => setGrams((g) => g.map((x, j) => (j === i ? v : x)))}
              />
            ) : null
          }
        />
      ))}

      <MealTotals totals={totals} />

      {onSave && (
        <DraftActions
          editing={editing}
          onEdit={() => {
            setGrams(items.map((x) => String(x.grams)));
            setEditing(true);
          }}
          onDone={() => setEditing(false)}
          getEdits={edits}
          onSave={onSave}
          savedMeal={saved}
        />
      )}
    </View>
  );
}

/** One food with its source tag; `grams` is the edit box while editing. Also used by the day screen. */
export function FoodRow({ item, kcal, grams }: { item: MealItem; kcal: number; grams?: ReactNode }) {
  return (
    <View style={[styles.rowBetween, styles.gap8]}>
      <View style={[styles.gap3, styles.shrink]}>
        {grams ? (
          <View style={styles.editRow}>
            <Text style={[styles.foodName, styles.shrink]}>{item.name}</Text>
            {grams}
          </View>
        ) : (
          <Text style={styles.foodName}>
            {item.name} · {item.grams} g
          </Text>
        )}
        <View style={styles.tagRow}>
          <SourceTag source={item.source} />
          {item.estimateBasis && <Text style={[styles.basis, styles.shrink]}>{item.estimateBasis}</Text>}
        </View>
      </View>
      <Text style={styles.kcal}>{Math.round(kcal)} kcal</Text>
    </View>
  );
}

/** The totals line at the bottom of a meal. Also used by the day screen. */
export function MealTotals({ totals }: { totals: Macros }) {
  return (
    <View style={[styles.rowBetween, styles.totals]}>
      <Text style={styles.totalKcal}>{Math.round(totals.kcal)} kcal</Text>
      <Text style={styles.secondary}>P {round1(totals.protein_g)} g</Text>
      <Text style={styles.secondary}>C {round1(totals.carbs_g)} g</Text>
      <Text style={styles.secondary}>F {round1(totals.fat_g)} g</Text>
    </View>
  );
}

// ---- Shared pieces ----

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function CardHeader({ title, saved = false }: { title: string; saved?: boolean }) {
  return (
    <View style={styles.rowBetween}>
      <Text style={styles.mealTitle}>{title}</Text>
      {saved ? (
        <SavedBadge />
      ) : (
        <View style={styles.draftPill}>
          <Text style={styles.draftPillText}>Draft</Text>
        </View>
      )}
    </View>
  );
}

function NumberField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={(v) => onChange(v.replace(/[^0-9.]/g, ''))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType="decimal-pad"
        placeholder={placeholder}
        placeholderTextColor={C.textSecondary}
        selectTextOnFocus
        style={[styles.input, focused && styles.inputFocused]}
      />
      <Text style={styles.secondary}>{label}</Text>
    </View>
  );
}

function DraftActions({
  editing,
  onEdit,
  onDone,
  getEdits,
  onSave,
  savedMeal = false,
}: {
  editing: boolean;
  onEdit: () => void;
  onDone: () => void;
  getEdits: () => DraftEdits | null;
  onSave: (edits: DraftEdits) => Promise<void>;
  /** Editing an already saved meal: only Edit until editing starts, and a save ends editing. */
  savedMeal?: boolean;
}) {
  const [saving, setSaving] = useState(false);
  const [invalid, setInvalid] = useState(false);

  const save = async () => {
    const edits = getEdits();
    if (!edits) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setSaving(true);
    try {
      await onSave(edits);
      if (savedMeal) onDone();
    } catch {
      // The caller shows the error; the edits stay so they can be saved again.
    } finally {
      setSaving(false);
    }
  };

  if (savedMeal && !editing) {
    return (
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          onPress={onEdit}
          style={({ pressed }) => [styles.button, styles.buttonSecondary, pressed && styles.busy]}>
          <Text style={styles.buttonSecondaryText}>Edit</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.gap8}>
      {invalid && (
        <Text style={styles.errorText}>
          {savedMeal ? 'Check the numbers: grams up to 3,000.' : 'Check the numbers: sets 1–30, reps 1–100, grams up to 3,000.'}
        </Text>
      )}
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          onPress={editing ? onDone : onEdit}
          disabled={saving}
          style={[styles.button, styles.buttonSecondary]}>
          <Text style={styles.buttonSecondaryText}>{editing ? 'Cancel' : 'Edit'}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: saving, busy: saving }}
          onPress={save}
          disabled={saving}
          style={[styles.button, styles.buttonPrimary, saving && styles.busy]}>
          {saving ? (
            <ActivityIndicator size="small" color={C.onAccent} />
          ) : (
            <Text style={styles.buttonPrimaryText}>Save</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

function SavedBadge() {
  return (
    <View style={styles.saved}>
      <AtlasIcon name="check" size={16} color={C.accent} />
      <Text style={styles.savedText}>Saved</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: {
    flexGrow: 1,
    justifyContent: 'flex-end',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  welcome: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: 10, paddingVertical: 24 },
  welcomeTitle: { fontSize: 22, fontWeight: '700', letterSpacing: -0.3, color: C.text, textAlign: 'center' },
  welcomeBody: { maxWidth: 280, fontSize: 15, lineHeight: 21, color: C.textSecondary, textAlign: 'center' },
  suggestions: { alignItems: 'center', gap: 8, marginTop: 10 },
  suggestion: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surface,
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  suggestionText: { fontSize: 14, color: C.textBody },
  pressed: { opacity: 0.8 },
  atlasName: { fontSize: 12, fontWeight: '600', letterSpacing: 0.3, color: C.accent },
  time: { alignSelf: 'center', fontSize: 12, color: C.textSecondary },
  userBubble: {
    alignSelf: 'flex-end',
    maxWidth: '78%',
    backgroundColor: C.bubble,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 4,
  },
  userText: { fontSize: 15, lineHeight: 21, color: C.text },
  agent: { gap: 8 },
  agentText: { fontSize: 15, lineHeight: 21, color: C.textBody },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  error: { backgroundColor: C.estimatedBg, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14 },
  errorText: { fontSize: 14, lineHeight: 20, color: C.estimatedFg },
  card: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 16,
  },
  workoutCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginRight: 40,
  },
  cardTitle: { fontSize: 15, fontWeight: '600', color: C.text },
  secondary: { fontSize: 13, color: C.textSecondary },
  draftCard: { padding: 14, gap: 12 },
  mealTitle: { fontSize: 16, fontWeight: '600', color: C.text },
  draftPill: {
    borderWidth: 1,
    borderColor: C.borderStrong,
    borderRadius: 999,
    paddingVertical: 2,
    paddingHorizontal: 8,
  },
  draftPillText: { fontSize: 12, color: C.textSecondary },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  foodName: { fontSize: 14, fontWeight: '500', color: C.text },
  tagRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  basis: { fontSize: 12, color: C.textSecondary },
  kcal: { flexShrink: 0, fontSize: 14, color: C.textBody },
  totals: { borderTopWidth: 1, borderTopColor: C.border, paddingTop: 10 },
  totalKcal: { fontSize: 13, fontWeight: '600', color: C.text },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  field: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  input: {
    width: 64,
    height: 36,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.borderStrong,
    backgroundColor: C.bg,
    color: C.text,
    fontSize: 14,
    textAlign: 'center',
    // No browser focus ring on web: the lime border shows focus instead. Chrome ignores
    // outlineWidth: 0 alone (its default ring has style auto), so set the style too.
    outlineStyle: 'solid',
    outlineWidth: 0,
  },
  inputFocused: { borderColor: C.accent },
  actions: { flexDirection: 'row', gap: 8 },
  button: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonSecondary: { borderWidth: 1, borderColor: C.borderStrong },
  buttonSecondaryText: { fontSize: 15, fontWeight: '600', color: C.text },
  buttonPrimary: { backgroundColor: C.accent },
  buttonPrimaryText: { fontSize: 15, fontWeight: '600', color: C.onAccent },
  busy: { opacity: 0.7 },
  saved: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  savedText: { fontSize: 13, fontWeight: '600', color: C.accent },
  gap2: { gap: 2 },
  gap3: { gap: 3 },
  gap6: { gap: 6 },
  gap8: { gap: 8 },
  gap12: { gap: 12 },
  shrink: { flexShrink: 1 },
});
