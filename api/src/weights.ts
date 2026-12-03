// Daily weigh-ins, for the progress screen's body weight graph (table body_weights).
//
//   GET  /v1/weights?range=90&timeZone=America/Chicago   weigh-ins in the range, today's,
//                                                        and the starting weight
//   POST /v1/weights?timeZone=America/Chicago            { weight } → today's weigh-in and
//                                                        the updated user (GET /v1/me's shape)
//
// Weights are in the user's unit (lb or kg) both ways. One weigh-in per local day:
// logging again the same day replaces it. A weigh-in also becomes the profile weight,
// and the daily goals are worked out again from it, just like saving the profile
// (src/profile.ts). The starting weight (users.starting_weight_kg) never changes, so
// progress is always measured from where the user began.

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "./db";
import { dailyGoals } from "./macros";
import { loadMe } from "./profile";
import { localToday, Range, rangeStart } from "./progress";
import { isValidTimeZone } from "./time";
import { currentUserId, loadUser, type UserSettings } from "./user";

const LB_PER_KG = 2.20462;
const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** The profile's 30-300 kg in each unit (also the body_weights table's bounds). */
const LIMITS = { lb: { min: 67, max: 660 }, kg: { min: 30, max: 300 } } as const;

function timeZoneFor(query: unknown, user: UserSettings): string {
  const tz = (query as { timeZone?: unknown }).timeZone;
  return isValidTimeZone(tz) ? tz : user.timeZone;
}

export async function registerWeightRoutes(app: FastifyInstance) {
  app.get("/v1/weights", async (req, reply) => {
    const query = z.object({ range: Range, timeZone: z.string().optional() }).safeParse(req.query);
    if (!query.success) return reply.code(400).send({ error: "range must be 30, 90, 365, or all" });

    const userId = currentUserId(req);
    const user = await loadUser(userId);
    const timeZone = timeZoneFor(req.query, user);
    const today = await localToday(timeZone);
    const from = rangeStart(query.data.range, today);

    const { rows } = await db.query(
      // Converted to the user's unit when it was logged in the other one.
      `select b.day::text as date,
              round(case when b.unit::text = $2 then b.weight
                         when b.unit = 'kg' then b.weight * $3
                         else b.weight / $3 end, 1) as weight
       from body_weights b
       where b.user_id = $1 and ($4::date is null or b.day >= $4::date) and b.day <= $5::date
       order by b.day`,
      [userId, user.units, LB_PER_KG, from, today],
    );
    const entries = rows.map((r) => ({ date: r.date as string, weight: Number(r.weight) }));
    const last = entries[entries.length - 1];

    // Where the user started: the weight from their first "About you", on that day.
    const started = await db.query(
      `select starting_weight_kg, (profile_completed_at at time zone $2)::date::text as date
       from users where user_id = $1`,
      [userId, timeZone],
    );
    const s = started.rows[0];
    const start =
      s?.starting_weight_kg == null
        ? null
        : {
            date: s.date as string | null,
            weight: round1(user.units === "kg" ? Number(s.starting_weight_kg) : Number(s.starting_weight_kg) * LB_PER_KG),
          };

    return {
      range: query.data.range,
      from,
      to: today,
      unit: user.units,
      today: last?.date === today ? last.weight : null,
      start,
      entries,
    };
  });

  app.post("/v1/weights", async (req, reply) => {
    const userId = currentUserId(req);
    const user = await loadUser(userId);
    const { min, max } = LIMITS[user.units];
    const body = z
      .object({ weight: z.number().min(min).max(max) })
      .safeParse(req.body ?? {});
    if (!body.success) return reply.code(400).send({ error: `Enter a weight between ${min} and ${max} ${user.units}.` });

    const today = await localToday(timeZoneFor(req.query, user));
    const weight = round1(body.data.weight);
    // Stored to 0.01 kg, like the profile screen, so the weight shows back exactly (003).
    const weightKg = round2(user.units === "kg" ? weight : weight / LB_PER_KG);

    const client = await db.connect();
    try {
      await client.query("begin");
      await client.query(
        `insert into body_weights (user_id, day, weight, unit) values ($1, $2, $3, $4)
         on conflict (user_id, day) do update set weight = $3, unit = $4, updated_at = now()`,
        [userId, today, weight, user.units],
      );

      // The weigh-in becomes the profile weight, and the goals follow it as when the
      // profile is saved. The starting weight stays as it was.
      const { rows } = await client.query(
        `select sex, age, height_cm, body_goal from users where user_id = $1 and profile_completed_at is not null for update`,
        [userId],
      );
      if (rows.length) {
        const p = rows[0];
        const goals = dailyGoals({
          sex: p.sex,
          age: p.age,
          heightCm: Number(p.height_cm),
          weightKg,
          goal: p.body_goal,
        });
        await client.query(
          `update users set weight_kg = $2, starting_weight_kg = coalesce(starting_weight_kg, weight_kg),
                  goal_kcal = $3, goal_protein_g = $4, goal_carbs_g = $5, goal_fat_g = $6
           where user_id = $1`,
          [userId, weightKg, goals.kcal, goals.protein_g, goals.carbs_g, goals.fat_g],
        );
      }
      await client.query("commit");
    } catch (err) {
      await client.query("rollback");
      throw err;
    } finally {
      client.release();
    }

    return { date: today, weight, unit: user.units, me: await loadMe(userId) };
  });
}
