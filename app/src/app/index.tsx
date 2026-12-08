import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomBar, type Panel } from '@/components/atlas/bottom-bar';
import { CalendarDropdown } from '@/components/atlas/calendar-dropdown';
import { ChatFeed } from '@/components/atlas/chat-feed';
import { Composer } from '@/components/atlas/composer';
import { ExercisesSheet } from '@/components/atlas/exercises-sheet';
import { AtlasIcon } from '@/components/atlas/icon';
import { MacrosSheet } from '@/components/atlas/macros-sheet';
import { AtlasColors as C } from '@/constants/theme';
import {
  getDayLog,
  getMessages,
  getToday,
  saveDraft,
  sendMessage,
  type ChatMessage,
  type DayLog,
  type Draft,
  type DraftEdits,
  type Today,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dateKey } from '@/lib/dates';

/** Gap between the top safe-area edge and an open sheet, so the header peeks out. */
const SHEET_TOP_OFFSET = 48;
const MAX_WIDTH = 520;

/** A CSS gradient as a background. React Native Web doesn't know `experimental_backgroundImage`
 * (it would pass it through as an invalid CSS property), so web gets the standard name. */
const gradient = (value: string): ViewStyle =>
  Platform.OS === 'web' ? ({ backgroundImage: value } as ViewStyle) : { experimental_backgroundImage: value };

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { signOut } = useAuth();
  const router = useRouter();
  const [panel, setPanel] = useState<Panel | 'calendar' | null>(null);
  // The calendar drops down from the bottom edge of the header.
  const [headerHeight, setHeaderHeight] = useState(0);
  const composerRef = useRef<TextInput>(null);
  const [draftText, setDraftText] = useState('');

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  const [today, setToday] = useState<Today | null>(null);
  const [workouts, setWorkouts] = useState<DayLog['workouts'] | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);

  // Sheets show the last data right away and refresh every time they open.
  const refreshSheet = useCallback((next: Panel) => {
    setSheetError(null);
    if (next === 'macros') getToday().then(setToday).catch((e) => setSheetError(errorText(e)));
    // Today's workouts, from the same day log the calendar's day screen uses.
    if (next === 'exercises')
      getDayLog(dateKey(new Date()))
        .then((log) => setWorkouts(log.workouts))
        .catch((e) => setSheetError(errorText(e)));
  }, []);

  // Loads the feed on arrival, and reloads it (with the open sheet) on coming back from
  // another screen: a meal edited on its screen changes its chat card and today's totals.
  const panelRef = useRef(panel);
  useEffect(() => {
    panelRef.current = panel;
  }, [panel]);
  useFocusEffect(
    useCallback(() => {
      getMessages()
        .then(setMessages)
        .catch((e) => setChatError(errorText(e)));
      const open = panelRef.current;
      if (open === 'macros' || open === 'exercises') refreshSheet(open);
    }, [refreshSheet]),
  );

  const toggle = (next: Panel) => {
    if (panel === next) return setPanel(null);
    setPanel(next);
    refreshSheet(next);
  };
  const close = () => setPanel(null);

  const toggleCalendar = () => {
    Keyboard.dismiss(); // leaves room for the whole month
    setPanel(panel === 'calendar' ? null : 'calendar');
  };

  /** Closes any sheet and puts the cursor in the composer, optionally with starting text. */
  const compose = (text?: string) => {
    setPanel(null);
    if (text !== undefined) setDraftText(text);
    composerRef.current?.focus();
  };

  const send = async (text: string) => {
    setPanel(null);
    setDraftText('');
    setSending(text);
    setChatError(null);
    try {
      const added = await sendMessage(text);
      setMessages((m) => [...m, ...added]);
    } catch (e) {
      setChatError(errorText(e));
      // Put the message back so it can be sent again without retyping.
      setDraftText((current) => current || text);
    } finally {
      setSending(null);
    }
  };

  const save = async (messageId: number, type: Draft['type'], edits: DraftEdits) => {
    setChatError(null);
    try {
      const draft = await saveDraft(messageId, type, edits);
      setMessages((m) =>
        m.map((x) => (x.id === messageId ? { ...x, drafts: x.drafts.map((d) => (d.type === type ? draft : d)) } : x)),
      );
    } catch (e) {
      setChatError(errorText(e));
      // A newer draft may have replaced this one; reload so the feed matches the server.
      getMessages().then(setMessages).catch(() => {});
    }
  };

  const date = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.column}>
        {/* Header and feed; sheets open over this area, above the composer. */}
        <View style={styles.main}>
          <View
            onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}
            style={[styles.header, { paddingTop: insets.top + 16 }]}>
            {/* The date opens the calendar (and closes it again). */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Calendar"
              accessibilityHint="See what you logged on past days"
              accessibilityState={{ expanded: panel === 'calendar' }}
              onPress={toggleCalendar}
              hitSlop={8}
              style={({ pressed }) => [styles.titleBlock, pressed && styles.pressed]}>
              <View style={styles.dateRow}>
                <Text style={[styles.date, panel === 'calendar' && styles.dateOpen]}>{date}</Text>
                <AtlasIcon
                  name={panel === 'calendar' ? 'chevronUp' : 'chevronDown'}
                  size={14}
                  color={panel === 'calendar' ? C.accent : C.textSecondary}
                />
              </View>
              <Text accessibilityRole="header" style={styles.title}>
                Today
              </Text>
            </Pressable>
            <View style={styles.headerRight}>
              <Text style={styles.brand}>ATLAS</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Progress"
                accessibilityHint="Body weight and strength over time"
                onPress={() => router.push('/progress')}
                hitSlop={8}
                style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}>
                <AtlasIcon name="progress" size={16} color={C.textSecondary} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Your info"
                onPress={() => router.push('/profile')}
                hitSlop={8}
                style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}>
                <AtlasIcon name="profile" size={16} color={C.textSecondary} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Sign out"
                onPress={signOut}
                hitSlop={8}
                style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}>
                <AtlasIcon name="signOut" size={16} color={C.textSecondary} />
              </Pressable>
            </View>
          </View>

          <ChatFeed
            messages={messages}
            sending={sending}
            error={chatError}
            onSave={save}
            onSuggest={(text) => compose(text)}
          />
          {/* Messages fade out under the header instead of being cut off. */}
          <View pointerEvents="none" style={[styles.fade, { top: headerHeight }]} />
          {/* A faint lime glow fading down from the top edge. Drawn over the header, fade, and messages alike so
              there's no seam where the fade starts; it's too faint to hide anything. */}
          <View pointerEvents="none" style={styles.glow} />

          {panel && panel !== 'calendar' && (
            <View style={StyleSheet.absoluteFill}>
              <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(150)} style={StyleSheet.absoluteFill}>
                <Pressable accessibilityLabel="Close" onPress={close} style={styles.scrim} />
              </Animated.View>
              {panel === 'macros' && (
                <MacrosSheet
                  today={today}
                  error={sheetError}
                  top={insets.top + SHEET_TOP_OFFSET}
                  onClose={close}
                  onLogMeal={() => compose()}
                  onOpenMeal={(id) => router.navigate({ pathname: '/meal/[id]', params: { id: String(id) } })}
                />
              )}
              {panel === 'exercises' && (
                <ExercisesSheet
                  workouts={workouts}
                  onLogWorkout={() => compose()}
                  error={sheetError}
                  top={insets.top + SHEET_TOP_OFFSET}
                  onClose={close}
                  onPick={(name) => compose(`${name} `)}
                />
              )}
            </View>
          )}
        </View>

        <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Composer
            ref={composerRef}
            value={draftText}
            onChangeText={setDraftText}
            onSend={send}
            busy={sending !== null}
          />
          <BottomBar active={panel === 'calendar' ? null : panel} onPress={toggle} />
        </View>

        {/* Starts below the header, so the date stays tappable to close it, and covers the
            chat box and bottom buttons too, so a whole month fits without scrolling. The
            calendar stays open behind a day's screen, so going back returns to it. */}
        {panel === 'calendar' && (
          <View style={[StyleSheet.absoluteFill, { top: headerHeight }]}>
            <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(150)} style={StyleSheet.absoluteFill}>
              <Pressable accessibilityLabel="Close" onPress={close} style={styles.scrim} />
            </Animated.View>
            {/* Keeps the card clear of the home indicator. */}
            <View pointerEvents="box-none" style={[styles.calendarArea, { bottom: insets.bottom }]}>
              <CalendarDropdown
                onPick={(picked) => router.navigate({ pathname: '/day/[date]', params: { date: picked } })}
              />
            </View>
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  column: { flex: 1, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', overflow: 'hidden' },
  main: { flex: 1 },
  glow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 280,
    ...gradient('linear-gradient(to bottom, rgba(198, 242, 78, 0.08), transparent)'),
  },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 24,
    ...gradient(`linear-gradient(to bottom, ${C.bg}, transparent)`),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  titleBlock: { gap: 2, flexShrink: 1 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  date: { fontSize: 13, color: C.textSecondary },
  dateOpen: { color: C.accent },
  title: { fontSize: 20, fontWeight: '700', letterSpacing: -0.3, color: C.text },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // Round header buttons (progress, your info, sign out).
  headerButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.nav,
    borderWidth: 1,
    borderColor: C.border,
  },
  pressed: { opacity: 0.8 },
  brand: { fontSize: 20, fontWeight: '700', letterSpacing: 3, color: C.accent },
  scrim: { flex: 1, backgroundColor: C.scrim },
  calendarArea: { position: 'absolute', top: 0, left: 0, right: 0 },
  bottom: { paddingHorizontal: 12, paddingTop: 8, gap: 10, backgroundColor: C.bg },
});
