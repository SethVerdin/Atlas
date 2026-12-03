// One saved meal, for the meal screen (tap a meal under Macros). Drafts aren't
// reachable here: they're edited and saved from the chat (src/drafts.ts).
//
//   GET  /v1/meals/:id?timeZone=America/Chicago    the meal with its foods
//   POST /v1/meals/:id?timeZone=America/Chicago    change foods' grams; returns the updated meal
//
// Totals are generated columns, so changing grams updates every total that reads
// them: Macros, the calendar's day screen, and the meal's card in the chat.

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "./db";
import { MEAL_ITEM_COLUMNS, sumItems, toMealItem, type MealItemView } from "./drafts";
import { formatClock, isValidTimeZone } from "./time";
import { currentUserId, loadUser } from "./user";

type Queryable = Pick<typeof db, "query">;

const MealParams = z.object({ id: z.coerce.number().int().positive().max(2147483647) });

/** Same grams limits as editing a draft (DraftEdits in drafts.ts). */
const MealEdits = z.object({
  items: z
    .array(z.object({ itemId: z.number().int(), grams: z.number().positive().max(3000) }))
    .min(1)
    .max(30),
});

const round1 = (n: number) => Math.round(n * 10) / 10;

async function timeZoneFor(userId: number, query: unknown): Promise<string> {
  const tz = (query as { timeZone?: unknown }).timeZone;
  return isValidTimeZone(tz) ? tz : (await loadUser(userId)).timeZone;
}

/** The user's saved meal, or null if it isn't theirs, isn't saved, or doesn't exist. */
async function loadMeal(q: Queryable, userId: number, mealId: number, timeZone: string) {
  const { rows } = await q.query(
    `select m.meal_type, m.eaten_at, (m.eaten_at at time zone $3)::date::text as date, ${MEAL_ITEM_COLUMNS}
     from meals m join meal_items i using (meal_id)
     where m.meal_id = $1 and m.user_id = $2 and m.status = 'saved'
     order by i.item_id`,
    [mealId, userId, timeZone],
  );
  if (!rows.length) return null;
  const items: MealItemView[] = rows.map(toMealItem);
  return {
    id: mealId,
    mealType: rows[0].meal_type as string,
    date: rows[0].date as string,
    time: formatClock(rows[0].eaten_at, timeZone),
    items,
    totals: sumItems(items),
  };
}

const NOT_FOUND = { error: "That meal isn't saved anymore." };

export async function registerMealRoutes(app: FastifyInstance) {
  app.get("/v1/meals/:id", async (req, reply) => {
    const params = MealParams.safeParse(req.params);
    if (!params.success) return reply.code(400).send({ error: "Invalid meal" });
    const userId = currentUserId(req);
    const meal = await loadMeal(db, userId, params.data.id, await timeZoneFor(userId, req.query));
    return meal ?? reply.code(404).send(NOT_FOUND);
  });

  app.post("/v1/meals/:id", async (req, reply) => {
    const params = MealParams.safeParse(req.params);
    const edits = MealEdits.safeParse(req.body ?? {});
    if (!params.success || !edits.success) {
      return reply.code(400).send({ error: "Check the numbers: grams up to 3,000." });
    }
    const mealId = params.data.id;
    const userId = currentUserId(req);
    const timeZone = await timeZoneFor(userId, req.query);

    const client = await db.connect();
    try {
      await client.query("begin");
      // Locks the meal so two edits at once apply one after the other.
      const owned = await client.query(
        `select 1 from meals where meal_id = $1 and user_id = $2 and status = 'saved' for update`,
        [mealId, userId],
      );
      if (!owned.rows.length) {
        await client.query("rollback");
        return reply.code(404).send(NOT_FOUND);
      }
      for (const e of edits.data.items) {
        const updated = await client.query(`update meal_items set grams = $1 where item_id = $2 and meal_id = $3`, [
          round1(e.grams),
          e.itemId,
          mealId,
        ]);
        if (updated.rowCount !== 1) {
          await client.query("rollback");
          return reply.code(400).send({ error: "That food isn't part of this meal." });
        }
      }
      const meal = await loadMeal(client, userId, mealId, timeZone);
      await client.query("commit");
      return meal;
    } catch (err) {
      await client.query("rollback");
      throw err;
    } finally {
      client.release();
    }
  });
}
