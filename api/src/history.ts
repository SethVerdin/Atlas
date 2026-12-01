// What the user logged on past days, for the calendar. Only status = 'saved' rows count.
//
//   GET /v1/history/months/2026-12?timeZone=America/Chicago     which days have something saved
//   GET /v1/history/days/2026-12-01?timeZone=America/Chicago    that day's meals and workouts
//
// Days and months follow the user's time zone.

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "./db";
import {
  MEAL_ITEM_COLUMNS,
  sumItems,
  toMealItem,
  toWorkoutEntry,
  type MealItemView,
  type WorkoutEntryView,
} from "./drafts";
import { formatClock, isValidTimeZone } from "./time";
import { currentUserId, loadUser } from "./user";

// Years 2000-2999: far more than needed, and always dates PostgreSQL accepts.
const MonthParams = z.object({ month: z.string().regex(/^2\d{3}-(0[1-9]|1[0-2])$/) });
const DayParams = z.object({ date: z.iso.date().startsWith("2") });

async function timeZoneFor(userId: number, query: unknown): Promise<string> {
  const tz = (query as { timeZone?: unknown }).timeZone;
  return isValidTimeZone(tz) ? tz : (await loadUser(userId)).timeZone;
}

export async function registerHistoryRoutes(app: FastifyInstance) {
  app.get("/v1/history/months/:month", async (req, reply) => {
    const params = MonthParams.safeParse(req.params);
    if (!params.success) return reply.code(400).send({ error: "month must be YYYY-MM" });
    const { month } = params.data;

    const userId = currentUserId(req);
    const timeZone = await timeZoneFor(userId, req.query);

    // The month's bounds are timestamps, so the time filters can use the indexes.
    const { rows } = await db.query(
      `with bounds as (
         select $3::date::timestamp at time zone $2 as starts,
                ($3::date + interval '1 month') at time zone $2 as ends
       ),
       logged as (
         select (m.eaten_at at time zone $2)::date as day, true as is_meal
         from bounds b, meals m
         where m.user_id = $1 and m.status = 'saved' and m.eaten_at >= b.starts and m.eaten_at < b.ends
         union all
         select (w.performed_at at time zone $2)::date, false
         from bounds b, workout_logs w
         where w.user_id = $1 and w.status = 'saved' and w.performed_at >= b.starts and w.performed_at < b.ends
       )
       select day::text as date, bool_or(is_meal) as has_meals, bool_or(not is_meal) as has_workouts
       from logged group by day order by day`,
      [userId, timeZone, `${month}-01`],
    );

    return {
      month,
      days: rows.map((r) => ({ date: r.date, hasMeals: r.has_meals, hasWorkouts: r.has_workouts })),
    };
  });

  app.get("/v1/history/days/:date", async (req, reply) => {
    const params = DayParams.safeParse(req.params);
    if (!params.success) return reply.code(400).send({ error: "That isn't a valid date." });
    const { date } = params.data;

    const userId = currentUserId(req);
    const timeZone = await timeZoneFor(userId, req.query);

    const mealRows = await db.query(
      `select m.meal_id, m.meal_type, m.eaten_at, ${MEAL_ITEM_COLUMNS}
       from meals m join meal_items i using (meal_id)
       where m.user_id = $1 and m.status = 'saved'
         and m.eaten_at >= $3::date::timestamp at time zone $2
         and m.eaten_at < ($3::date + 1)::timestamp at time zone $2
       order by m.eaten_at, m.meal_id, i.item_id`,
      [userId, timeZone, date],
    );
    const meals = new Map<number, { id: number; mealType: string; time: string; items: MealItemView[] }>();
    for (const r of mealRows.rows) {
      let meal = meals.get(r.meal_id);
      if (!meal) {
        meal = { id: r.meal_id, mealType: r.meal_type, time: formatClock(r.eaten_at, timeZone), items: [] };
        meals.set(r.meal_id, meal);
      }
      meal.items.push(toMealItem(r));
    }

    const workoutRows = await db.query(
      `select w.performed_at, w.log_id, w.exercise_id, e.name, w.sets, w.reps, w.weight, w.unit
       from workout_logs w join exercises e using (exercise_id)
       where w.user_id = $1 and w.status = 'saved'
         and w.performed_at >= $3::date::timestamp at time zone $2
         and w.performed_at < ($3::date + 1)::timestamp at time zone $2
       order by w.performed_at, w.log_id`,
      [userId, timeZone, date],
    );
    // Save stamps every row of a workout with the same performed_at (drafts.ts), so
    // that time identifies the workout.
    const workouts = new Map<number, { time: string; entries: WorkoutEntryView[] }>();
    for (const r of workoutRows.rows) {
      const key = r.performed_at.getTime();
      let workout = workouts.get(key);
      if (!workout) {
        workout = { time: formatClock(r.performed_at, timeZone), entries: [] };
        workouts.set(key, workout);
      }
      workout.entries.push(toWorkoutEntry(r));
    }

    return {
      date,
      totals: sumItems([...meals.values()].flatMap((m) => m.items)),
      meals: [...meals.values()].map((m) => ({ ...m, totals: sumItems(m.items) })),
      workouts: [...workouts.values()],
    };
  });
}
