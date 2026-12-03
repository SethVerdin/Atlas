import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MealCard } from '@/components/atlas/chat-feed';
import { PrimaryButton } from '@/components/atlas/form';
import { AtlasIcon } from '@/components/atlas/icon';
import { AtlasColors as C } from '@/constants/theme';
import { getMeal, updateMeal, type DraftEdits, type SavedMeal } from '@/lib/api';
import { dateKey, parseDateKey } from '@/lib/dates';

const MAX_WIDTH = 520;

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

/** One saved meal: its foods and totals, with Edit to change grams. `id` comes from the URL. */
export function MealScreen({ id }: { id: string }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const mealId = Number(id);
  const valid = Number.isInteger(mealId) && mealId > 0;
  const [meal, setMeal] = useState<SavedMeal | null>(null);
  const [loadError, setLoadError] = useState<string | null>(valid ? null : "That meal couldn't be found.");
  const [saveError, setSaveError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!valid) return;
    getMeal(mealId)
      .then(setMeal)
      .catch((e) => setLoadError(errorText(e)));
  }, [mealId, valid]);
  useEffect(load, [load]);

  const retry = () => {
    setLoadError(null);
    load();
  };

  const save = async (edits: DraftEdits) => {
    setSaveError(null);
    try {
      setMeal(await updateMeal(mealId, edits.items ?? []));
    } catch (e) {
      setSaveError(errorText(e));
      throw e; // keeps the card in editing, with the user's numbers
    }
  };

  // On web the page can be opened or refreshed directly, with nothing to go back to.
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const day = meal ? parseDateKey(meal.date) : null;
  const when = day
    ? `${meal!.date === dateKey(new Date()) ? 'Today' : day.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })} · ${meal!.time}`
    : null;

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
            <View style={styles.titleBlock}>
              {when && <Text style={styles.secondary}>{when}</Text>}
              <Text accessibilityRole="header" style={styles.title}>
                {meal ? capitalize(meal.mealType) : 'Meal'}
              </Text>
            </View>
          </View>

          {meal ? (
            <>
              <MealCard title="What you ate" status="saved" items={meal.items} totals={meal.totals} onSave={save} />
              {saveError && <Text style={styles.error}>{saveError}</Text>}
            </>
          ) : loadError ? (
            <>
              <Text style={styles.empty}>{loadError}</Text>
              {valid && <PrimaryButton label="Try again" onPress={retry} />}
            </>
          ) : (
            <ActivityIndicator color={C.textSecondary} />
          )}
        </View>
      </ScrollView>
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
  secondary: { fontSize: 13, color: C.textSecondary },
  empty: { fontSize: 15, lineHeight: 21, color: C.textSecondary },
  error: { fontSize: 14, lineHeight: 20, color: C.estimatedFg },
});
