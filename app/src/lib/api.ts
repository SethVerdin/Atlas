import Constants from 'expo-constants';
import { Platform } from 'react-native';

// Where the Atlas API lives.
// 1. EXPO_PUBLIC_API_URL, if set (e.g. in app/.env), always wins.
// 2. On a phone running Expo Go, use the same computer that serves the app
//    (the host from the Metro dev server URL) on port 3000.
// 3. Otherwise localhost (web, iOS simulator). Android emulators reach the
//    computer at 10.0.2.2.
function resolveApiUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');

  const hostUri = Constants.expoConfig?.hostUri; // e.g. "192.168.1.20:8081"
  const host = hostUri?.split(':')[0];
  if (host && host !== 'localhost' && host !== '127.0.0.1') return `http://${host}:3000`;

  if (Platform.OS === 'android') return 'http://10.0.2.2:3000';
  return 'http://localhost:3000';
}

export const API_URL = resolveApiUrl();

// ---- Types returned by the API (see api/src/chat.ts, drafts.ts, summary.ts, history.ts) ----

export type Macros = { kcal: number; protein_g: number; carbs_g: number; fat_g: number };

export type MealItem = {
  itemId: number;
  name: string;
  grams: number;
  source: 'usda' | 'estimated';
  estimateBasis: string | null;
  per100g: Macros;
  totals: Macros;
};

export type MealDraft = {
  type: 'meal';
  status: 'draft' | 'saved';
  mealType: string; // breakfast | lunch | dinner | snack
  items: MealItem[];
  totals: Macros;
};

export type WorkoutEntry = {
  logId: number;
  name: string;
  sets: number;
  reps: number;
  weight: number | null; // null = bodyweight
  unit: 'lb' | 'kg';
};

export type WorkoutDraft = { type: 'workout'; status: 'draft' | 'saved'; entries: WorkoutEntry[] };

export type Draft = MealDraft | WorkoutDraft;

export type ChatMessage = {
  id: number;
  role: 'user' | 'model';
  text: string;
  createdAt: string;
  /** Drafts shown under a model message: at most one meal and one workout, meal first. */
  drafts: Draft[];
};

export type Today = {
  goals: { kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null };
  totals: Macros;
  meals: { id: number; name: string; time: string; itemCount: number; kcal: number }[];
  nextMeal: string | null;
};

export type SavedExercise = {
  exerciseId: number;
  name: string;
  category: 'push' | 'pull' | 'legs' | 'core' | 'other';
  last: string;
  when: string;
};

/** A day with something saved, for the calendar. Days with nothing are left out. `date` is YYYY-MM-DD. */
export type LoggedDay = { date: string; hasMeals: boolean; hasWorkouts: boolean };

/** Everything saved on one day. */
export type DayLog = {
  date: string;
  totals: Macros;
  meals: { id: number; mealType: string; time: string; items: MealItem[]; totals: Macros }[];
  /** One per saved workout, oldest first. */
  workouts: { time: string; entries: WorkoutEntry[] }[];
};

/** How far back the progress graphs go: 30, 90, or 365 days, or everything. */
export type ProgressRange = '30' | '90' | '365' | 'all';

/** Weigh-ins in a range (api/src/weights.ts), in the user's unit. `from` is null for "all". */
export type WeightLog = {
  range: ProgressRange;
  from: string | null;
  to: string;
  unit: 'lb' | 'kg';
  /** Today's weigh-in, if logged. */
  today: number | null;
  /** The weight from the first "About you" and its day (YYYY-MM-DD); it never changes. */
  start: { date: string | null; weight: number } | null;
  entries: { date: string; weight: number }[];
};

/** One exercise's top set on each day it was trained (api/src/progress.ts). */
export type StrengthLog = {
  exercise: { exerciseId: number; name: string; category: SavedExercise['category'] };
  range: ProgressRange;
  from: string | null;
  to: string;
  unit: 'lb' | 'kg';
  /** `topWeight` null = only bodyweight sets that day; `reps` = most reps at the top weight. */
  sessions: { date: string; topWeight: number | null; reps: number }[];
};

/** One saved meal (api/src/meals.ts). `date` is YYYY-MM-DD. */
export type SavedMeal = {
  id: number;
  mealType: string;
  date: string;
  time: string;
  items: MealItem[];
  totals: Macros;
};

export type Sex ='male' | 'female' | 'other';
export type BodyGoal = 'lose' | 'maintain' | 'gain';

/** Answers to the first sign-in questions. Always metric; `units` is how weights are shown. */
export type Profile = { sex: Sex; age: number; heightCm: number; weightKg: number; goal: BodyGoal };

/** The signed-in user (api/src/profile.ts). `profile` is null until the first sign-in questions are answered. */
export type Me = {
  username: string;
  units: 'lb' | 'kg';
  /** `weightKg` follows the latest weigh-in; `startingWeightKg` is where the user began. */
  profile: (Profile & { startingWeightKg: number }) | null;
  goals: Today['goals'];
};

/** Changes the user made to a draft before tapping Save. */
export type DraftEdits = {
  items?: { itemId: number; grams: number }[];
  entries?: { logId: number; sets: number; reps: number; weight: number | null }[];
};

// ---- Calls ----

const timeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
};

// The session token sent with every request (set by lib/auth.tsx), and what to do
// when the API says it is no longer valid (sign out).
let sessionToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setSession(token: string | null, whenRejected: (() => void) | null = null) {
  sessionToken = token;
  onUnauthorized = whenRejected;
}

async function request<T>(path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (sessionToken) headers.Authorization = `Bearer ${sessionToken}`;

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error(`Can't reach the Atlas API at ${API_URL}. Is it running (npm run dev)?`);
  }

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  // A signed-in request was rejected: the session expired or was signed out elsewhere.
  if (res.status === 401 && sessionToken) onUnauthorized?.();
  if (!res.ok) throw new Error(data.error ?? `Something went wrong (HTTP ${res.status}).`);
  return data;
}

const tzQuery = () => {
  const tz = timeZone();
  return tz ? `?timeZone=${encodeURIComponent(tz)}` : '';
};

/** The stored chat feed, oldest first. */
export async function getMessages(): Promise<ChatMessage[]> {
  return (await request<{ messages: ChatMessage[] }>('/v1/messages')).messages;
}

/** Sends one message to Atlas. Returns the stored user message and Atlas's reply (with any draft). */
export async function sendMessage(message: string): Promise<ChatMessage[]> {
  return (await request<{ messages: ChatMessage[] }>('/v1/chat', { message, timeZone: timeZone() })).messages;
}

/** Saves the meal or workout draft shown under a model message, with any edits. Returns the saved draft. */
export async function saveDraft(messageId: number, type: Draft['type'], edits: DraftEdits = {}): Promise<Draft> {
  return (await request<{ draft: Draft }>(`/v1/drafts/${messageId}/save`, { ...edits, type })).draft;
}

export async function getToday(): Promise<Today> {
  return request<Today>(`/v1/today${tzQuery()}`);
}

export async function getExercises(): Promise<SavedExercise[]> {
  return (await request<{ exercises: SavedExercise[] }>(`/v1/exercises${tzQuery()}`)).exercises;
}

/** The days with saved meals or workouts in a month (YYYY-MM). */
export async function getLoggedDays(month: string): Promise<LoggedDay[]> {
  return (await request<{ days: LoggedDay[] }>(`/v1/history/months/${month}${tzQuery()}`)).days;
}

/** The meals and workouts saved on one day (YYYY-MM-DD). */
export async function getDayLog(date: string): Promise<DayLog> {
  return request<DayLog>(`/v1/history/days/${encodeURIComponent(date)}${tzQuery()}`);
}

/** One saved meal with its foods. */
export async function getMeal(id: number): Promise<SavedMeal> {
  return request<SavedMeal>(`/v1/meals/${id}${tzQuery()}`);
}

/** Changes the grams of a saved meal's foods. Returns the updated meal. */
export async function updateMeal(id: number, items: { itemId: number; grams: number }[]): Promise<SavedMeal> {
  return request<SavedMeal>(`/v1/meals/${id}${tzQuery()}`, { items });
}

const withTz = (path: string, params: Record<string, string>) => {
  const tz = timeZone();
  const query = new URLSearchParams(tz ? { ...params, timeZone: tz } : params);
  return `${path}?${query}`;
};

export async function getWeights(range: ProgressRange): Promise<WeightLog> {
  return request<WeightLog>(withTz('/v1/weights', { range }));
}

/**
 * Logs today's weight in the user's unit, replacing an earlier weigh-in today. It also
 * becomes the profile weight (and the goals follow it); returns the updated user.
 */
export async function logWeight(weight: number): Promise<Me> {
  return (await request<{ me: Me }>(withTz('/v1/weights', {}), { weight })).me;
}

export async function getStrength(exerciseId: number, range: ProgressRange): Promise<StrengthLog> {
  return request<StrengthLog>(withTz(`/v1/progress/exercises/${exerciseId}`, { range }));
}

// ---- Account ----

type SignedIn = { token: string; user: Me };

export async function register(username: string, password: string): Promise<SignedIn> {
  return request<SignedIn>('/v1/auth/register', { username, password });
}

export async function login(username: string, password: string): Promise<SignedIn> {
  return request<SignedIn>('/v1/auth/login', { username, password });
}

export async function logout(): Promise<void> {
  await request('/v1/auth/logout', {});
}

export async function getMe(): Promise<Me> {
  return request<Me>('/v1/me');
}

/** Saves the first sign-in answers. The API works out the daily goals from them. */
export async function saveProfile(profile: Profile, units: Me['units']): Promise<Me> {
  return request<Me>('/v1/profile', { ...profile, units });
}
