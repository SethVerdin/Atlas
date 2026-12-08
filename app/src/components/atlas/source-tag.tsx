import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PrimaryButton } from '@/components/atlas/form';
import { AtlasIcon } from '@/components/atlas/icon';
import { AtlasColors as C } from '@/constants/theme';
import type { MealItem } from '@/lib/api';

type Source = MealItem['source'];

// Keep in step with "How nutrient values are determined" in the README. Both meanings
// show together, so each describes its tag rather than the food that was tapped.
const SOURCES: Record<Source, { label: string; fg: string; bg: string; meaning: string }> = {
  usda: {
    label: 'USDA',
    fg: C.usdaFg,
    bg: C.usdaBg,
    meaning:
      'Foods with this tag match a record in FoodData Central, the U.S. Department of Agriculture’s food database. Their calories, protein, carbs, and fat are calculated from that record.',
  },
  estimated: {
    label: 'ESTIMATED',
    fg: C.estimatedFg,
    bg: C.estimatedBg,
    meaning:
      'Foods with this tag had no clear USDA match, so Atlas’s AI estimated their calories, protein, carbs, and fat from typical values. The note next to the tag says what the estimate is based on. Atlas checks that the numbers add up, but they may not be exact.',
  },
};

/** USDA / ESTIMATED tag on a food. Tapping it explains both tags, the tapped one first. */
export function SourceTag({ source }: { source: Source }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const order: Source[] = source === 'usda' ? ['usda', 'estimated'] : ['estimated', 'usda'];

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={SOURCES[source].label}
        accessibilityHint="Explains where the nutrition values come from"
        onPress={() => setOpen(true)}
        hitSlop={12}
        style={({ pressed }) => pressed && styles.pressed}>
        <TagLabel source={source} info />
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={close}>
        <View style={styles.overlay}>
          {/* Behind the card, so only taps outside it close the pop-up. */}
          <Pressable accessibilityLabel="Close" onPress={close} style={[StyleSheet.absoluteFill, styles.scrim]} />
          <View accessibilityViewIsModal style={styles.card}>
            {/* Still scrolls when zoomed in or with large text; only the bar is hidden, like the feed. */}
            <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
              <Text accessibilityRole="header" style={styles.title}>
                Where these numbers come from
              </Text>
              {order.map((s) => (
                <View key={s} style={styles.section}>
                  <TagLabel source={s} />
                  <Text style={styles.meaning}>{SOURCES[s].meaning}</Text>
                </View>
              ))}
            </ScrollView>
            <PrimaryButton label="Got it" onPress={close} />
          </View>
        </View>
      </Modal>
    </>
  );
}

function TagLabel({ source, info = false }: { source: Source; info?: boolean }) {
  const { label, fg, bg } = SOURCES[source];
  return (
    <View style={[styles.tag, { backgroundColor: bg }]}>
      <Text style={[styles.tagText, { color: fg }]}>{label}</Text>
      {info && <AtlasIcon name="info" size={11} color={fg} />}
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 6,
    paddingVertical: 2,
    paddingHorizontal: 6,
  },
  tagText: { fontSize: 11, fontWeight: '600', letterSpacing: 0.5 },
  pressed: { opacity: 0.7 },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  scrim: { backgroundColor: C.scrim },
  card: {
    width: '100%',
    maxWidth: 360,
    maxHeight: '85%', // scrolls on short screens or with large text
    backgroundColor: C.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.border,
    padding: 20,
    gap: 20,
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: 16 },
  title: { fontSize: 18, fontWeight: '600', color: C.text },
  section: { gap: 8 },
  meaning: { fontSize: 14, lineHeight: 20, color: C.textBody },
});
