import { useLocalSearchParams } from 'expo-router';

import { MealScreen } from '@/components/atlas/meal-screen';

/** Opened from a meal under Macros on Home: one saved meal, which can be edited (/meal/42). */
export default function MealRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // The key starts fresh for each meal, so one meal's foods never show under another's title.
  return <MealScreen key={id} id={id} />;
}
