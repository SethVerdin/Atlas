import { useLocalSearchParams } from 'expo-router';

import { DayScreen } from '@/components/atlas/day-screen';

/** Opened from the calendar on Home: the meals and workouts saved on one day (/day/2026-12-01). */
export default function DayRoute() {
  const { date } = useLocalSearchParams<{ date: string }>();
  // The key starts fresh for each date, so one day's log never shows under another's title.
  return <DayScreen key={date} date={date} />;
}
