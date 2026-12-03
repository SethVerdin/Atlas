# Database: known issues to handle later

These issues came up while planning the schema (`users`, `meals`, `meal_items`,
`exercises`, `workout_logs`; `chat_messages` and `usda_foods` were added later). The
schema already prevents several others with constraints: per-100 g values, unique
exercise names, time zones, fixed muscle and status lists, and USDA IDs. The ones below
are **not** handled by the schema and need care in code or a later change.

## Handle in code now

1. **Drafts counted as real data.** Meals and workout logs have `status` = `draft` or
   `saved`. Any query for totals, history, "Last: 3 × 8", or the muscle diagram must use
   only `saved` rows, or unsaved drafts will inflate the numbers.
   *Status:* handled. Every total, history, and agent-tool query in the API filters on
   `status = 'saved'` (`api/src/summary.ts`, `api/src/progress.ts`, `api/src/history.ts`,
   `api/src/meals.ts`, `api/src/agent/runTool.ts`). New queries must do the same.
   *Later fix:* database views such as `saved_meals` that everyone queries instead.

2. **Users seeing each other's data.** Every query must filter by the user ID taken from
   the login token, never by an ID sent from the app or the AI.
   *Status:* every query filters by the current user's ID, which comes from
   the session token (`api/src/auth.ts` sets it; `currentUserId(req)` in
   `api/src/user.ts` reads it), never from the app or the AI. Requests without a valid
   token get 401.
   *Checked by hand:* user B gets an empty feed and a 404 when saving user A's draft, and
   A's draft stays unsaved. *Later:* an automated test once the project has tests.

3. **Double-tapped Save.** The app should disable Save while a save is in progress. Save
   should only change a draft's `status` to `saved`, which is safe to repeat, rather
   than insert a new row.
   *Status:* handled. The app disables Save while saving, and
   `POST /v1/drafts/:id/save` only flips `draft` rows to `saved`; repeating it returns
   the saved draft unchanged.

4. **Implausible numbers from the AI.** The schema blocks impossible values (negative
   grams, 0 reps, more than 900 kcal or 100 g of a macro per 100 g), but not values that
   are merely wrong (a 500 kcal egg). Keep the estimate checks in
   `api/src/agent/mealDraft.ts` and validate AI output before saving.
   *Status:* AI output is checked by `mealDraft.ts` and `tools.ts`; user edits are
   checked against the same limits by the app and `api/src/drafts.ts`. Merely-wrong
   values can still get through, which is why every draft is shown for review.

5. **Custom exercises can repeat a built-in name.** Names are unique per user, so a user
   can still create their own "bench press" next to the built-in "Bench Press", which
   splits their history. When the AI resolves an exercise, it should match built-in
   exercises (and the user's existing ones) before creating a new one.
   *Status:* partly handled. `find_exercise` lists built-in matches first, and a new name
   is matched to a built-in exercise of the same name (ignoring case) before a custom
   one is created. Near-misses ("flat bench") still depend on the AI picking the
   built-in, so `001_initial_schema.sql` seeds common lifts.

## Known limits of the simple design

6. **Mixed lb and kg.** `workout_logs` stores weight in the unit the user entered. If a
   user switches units, progress charts must convert to one unit before comparing.
   *Status:* partly handled. `GET /v1/progress` and the Progress screen's strength graph
   (`GET /v1/progress/exercises/:id`) convert every weight to the user's unit before
   picking the top weight, and weigh-ins (`body_weights`, which also keep their own unit)
   are converted the same way. The agent's `get_progress` tool and the Exercises list
   ("Last: …") still use each row's own unit.
   *Later fix:* store everything in kg and convert only for display.

7. **Sets that differ (8, 8, 6 reps; drop sets).** A `workout_logs` row's `sets`, `reps`,
   and `weight` describe all its sets the same way.
   *Status:* handled without a schema change. `api/src/drafts.ts` stores one row per run
   of identical sets, all with the same `chat_message_id`: 8, 8, 6 reps become 2 × 8 and
   1 × 6, and a drop set becomes one row per weight. `log_id` keeps the order.
   *Later fix (only if needed):* an `exercise_sets` table, for per-set details such as
   RPE or rest times.

8. **Deleting an exercise that has history.** Deleting is blocked while workout logs use
   it (the foreign key has no cascade). The app needs a "hide" option instead.
   *Later fix:* an `is_archived` column on `exercises`.

9. **Abandoned drafts pile up.** Drafts the user never saves stay forever. (A new draft
   does replace the user's earlier unsaved draft of the same kind, so at most one meal
   draft and one workout draft are waiting at a time.)
   *Later fix:* a cleanup job that deletes drafts older than a few days.

## Process

10. **Re-running `schema.sql` deletes all data.** It started with `DROP TABLE`, so every
   schema change meant resetting everyone's database.
   *Status:* handled. The schema is now built by numbered migration files in
   `database/migrations/`, and each runs once per database (see
   [Migrations](database.md#migrations)). Schema changes are new files that keep
   existing data. Never edit a merged migration.

## Left out on purpose (add when a feature needs them)

| Feature | What to add |
| --- | --- |
| Per-set details (RPE, rest times) | `exercise_sets` table (see 7) |
| Goal history (chart goal changes over time; goals now also change with each weigh-in) | `goals` table with start dates |
| Grouping exercises into workout sessions | `workouts` table |
| Many exercises sharing complex muscle data | `muscle_groups` + `exercise_muscles` tables, replacing the muscle columns |
