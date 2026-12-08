# Atlas AI agent: context and request design

How the API talks to Gemini Flash for chat-based meal and workout logging. It is based on
the Atlas Technical Evaluation. Guiding principle: **the model interprets, the code computes.**

The agent lives in `api/src/agent/`. The routes that use it are `api/src/chat.ts` and
`api/src/drafts.ts`.

| File | Purpose |
| --- | --- |
| `systemPrompt.ts` | System instruction: persona, logging rules, estimate rules, advice limits, scope |
| `tools.ts` | Gemini function declarations (6 tools) + Zod schemas to validate the arguments Gemini sends |
| `loop.ts` | The agent loop for one turn: call Gemini, run tool calls, repeat (up to 5 calls) |
| `runTool.ts` | Runs one tool call, scoped to the current user. Reads only `saved` rows |
| `gemini.ts` | Gemini REST call: 25 s timeout per attempt, retries when Google is busy, and the error messages the app shows |
| `usda.ts` | `search_foods`: USDA FoodData Central search; results cached in `usda_foods` |
| `mealDraft.ts` | Turns `draft_meal` arguments into a draft: USDA values or checked estimates, all math in code |
| `workoutDraft.ts` | Turns `draft_workout` arguments into a draft; exercise IDs are checked against the catalog |
| `context.ts` | Builds each Gemini request: system prompt + tools + trimmed history + per-turn session context |
| `../examples/sample-turn.json` | One full chat turn, showing tool calls, an estimate, and what gets stored |

## How a request is built

Gemini is stateless, so every call sends:

1. **`systemInstruction`**, the same every time (`SYSTEM_PROMPT`).
2. **`tools`**: `search_foods`, `find_exercise`, `draft_meal`, `draft_workout`,
   `get_nutrition_summary`, `get_progress`. None takes a `userId`: the API scopes
   every call to the signed-in user from the session token (OWASP API1). None writes data.
3. **`contents`**: the last 14 stored messages (user text + model replies only),
   then the new message prefixed with fresh session context:
   ```
   [Session context, provided by the app]
   Local time: 2026-10-08, 08:14 (America/New_York)
   Units: lb
   Daily goals: 2400 kcal, 160 g protein
   Pending unsaved meal draft: {...}      (one line per pending draft, meal and/or workout)
   [End session context]

   2 scrambled eggs and a slice of my mom's banana bread
   ```

### Context window strategy

- **History is needed but kept small.** Follow-ups ("about 200 g") and corrections
  ("make that 4 sets") need the previous turn; about 7 exchanges is enough.
- **Old tool traffic is not stored.** USDA payloads are large; the agent re-queries tools when it needs data.
- **The user's logs are not put in the prompt.** For advice, the agent calls
  `get_nutrition_summary` / `get_progress`.
- **Session context is rebuilt each turn and not stored**, so the date, goals, and draft are never stale.
- **The agent loop is capped at about 5 Gemini calls per turn**, which also protects
  the USDA 1,000 requests/hour limit.

## Agent loop (POST /v1/chat)

1. Load the signed-in user (`api/src/user.ts`), their last 14
   messages from `chat_messages`, and their latest unsaved draft.
2. `buildChatRequest(history, message, session)` and call Gemini.
3. For each `functionCall`: validate with `ToolArgs[name]`, run it for the current user,
   and append the call and a `functionResponse`. Record fdcIds returned by `search_foods`
   in `seenFdcIds`. The model's turn is sent back unchanged, since newer models attach
   thought signatures to function calls. Repeat, up to 5 Gemini calls.
4. On the final text reply: store the user message and reply in `chat_messages`, and store
   any draft as `status = 'draft'` rows (`meals` + `meal_items`, or `workout_logs`)
   linked to the reply. A new draft replaces the user's earlier unsaved draft of the same
   kind (e.g. "make that 4 sets"). Return both messages, with the draft attached.
5. `POST /v1/drafts/:messageId/save` applies the user's edits (grams per item, or sets /
   reps / weight per row) and flips the rows to `saved`. Repeating it is harmless. Only
   saved rows count in totals, history, and the agent's summary tools.

## Estimated nutrients

When USDA has no good match, the model may estimate per-100 g values, **only for foods
whose typical values are well established** (common whole foods, standard home recipes,
well-known products), with a one-line `estimateBasis`. For vague or unfamiliar foods it
asks one follow-up question instead.

Code still checks every estimate (`checkEstimate` in `mealDraft.ts`):

- protein + carbs + fat + alcohol must not exceed 100 g per 100 g
- kcal must be within 20% (or 15 kcal) of 4P + 4C + 9F + 7A

**Alcoholic drinks.** Alcohol has 7 kcal/g and carries most of a drink's calories (beer:
about 43 kcal per 100 g from under 1 g of fat and protein and 4 g of carbs). So for
drinks the model also sends `alcohol_g` in `estimatePer100g`, and the check counts it.
`alcohol_g` is optional and only feeds the check: its calories are already in `kcal`,
and meal items store kcal, protein, carbs, and fat, so it is not saved. A drink
estimated without `alcohol_g` fails the check, and the error tells the model to add it.
USDA drinks don't need this: their calories come straight from USDA (`usda.ts` also
counts alcohol, nutrient 221, when a food has no calorie value).

A failed check goes back to Gemini as a tool error. The **API**, not the model, sets the
final `usda` / `estimated` label: an `fdcId` counts as USDA only if `search_foods`
returned it in the same turn.

## Integration notes for the team

- **Packages:** `zod` (v4) is installed in `api/package.json`. The Gemini call uses
  Node's built-in `fetch` against the REST API, so no Google SDK is needed.
  `@google/genai` is optional if the team prefers the SDK later.
- **CI:** the agent files are part of the API, so CI lints, type-checks, and builds them
  on every pull request (see the README's Continuous integration section).
- **Endpoints** (the app calls all but `/v1/progress` through `app/src/lib/api.ts`):
  - `GET /v1/messages`: the stored feed (last 100), each model message with its `drafts`
    (at most one meal and one workout: one message can log both).
  - `POST /v1/chat` `{ message, timeZone }` → `{ messages: [user, model] }`. History
    is loaded from `chat_messages`, so the app no longer sends it. Errors return
    `{ error }` (400 bad input, 503 no `GEMINI_API_KEY`, 502 Gemini failure).
  - `POST /v1/drafts/:messageId/save` `{ type?: "meal" | "workout", items?: [{ itemId, grams }],
    entries?: [{ logId, sets, reps, weight }] }` → `{ draft }` (404 if a newer draft replaced it).
    `type` picks which draft to save; it may be left out when the message has only one.
  - `GET /v1/today` (`api/src/summary.ts`) feeds the Macros button. The Exercises button
    shows today's workouts from `GET /v1/history/days/<today>` (below). `GET
    /v1/exercises` (also `summary.ts`) lists every saved exercise with its last session,
    for the Progress screen's exercise picker. All take `?timeZone=`.
  - `GET /v1/progress?days=7|30&timeZone=` (`api/src/progress.ts`): daily nutrition and
    top weights, not used by the app (its Progress screen uses the routes further down).
    Covers the last 7 or 30 calendar days in the user's
    time zone, today included (any other `days` → 400). Returns `{ days, from, to,
    timeZone, goals, nutrition, unit, exercises }`:
    - `nutrition`: one entry per day, oldest first, even days with nothing saved:
      `{ date, meals, kcal, protein_g, carbs_g, fat_g }`. `meals: 0` means nothing was
      logged that day. Compare with `goals` (the user's current goals).
    - `exercises`: each exercise trained in the window, most recently trained first:
      `{ exerciseId, name, category, sessions: [{ date, topWeight, reps }] }`, one
      session per day trained. `topWeight` is that day's heaviest weight in `unit` (the
      user's lb/kg; rows logged in the other unit are converted), and `reps` is the most
      reps at that weight. `topWeight: null` means only bodyweight sets that day.
  - `GET /v1/history/months/:month?timeZone=` (`api/src/history.ts`, month as `YYYY-MM`)
    feeds the calendar's dots: `{ month, days: [{ date, hasMeals, hasWorkouts }] }`, only
    days with something saved. `GET /v1/history/days/:date?timeZone=` (`YYYY-MM-DD`) feeds
    the day screen: `{ date, totals, meals, workouts }`. Each meal has its items and
    totals, and each workout its entries, in the same shape as the chat drafts. An
    invalid month or date → 400. A day with nothing saved returns empty lists.
  - `GET /v1/meals/:id?timeZone=` (`api/src/meals.ts`) feeds the meal screen (tap a meal
    under Macros): `{ id, mealType, date, time, items, totals }`, items in the chat
    drafts' shape. `POST /v1/meals/:id?timeZone=` with `{ items: [{ itemId, grams }] }`
    changes grams (same limits as editing a draft) and returns the updated meal. Only the
    user's saved meals: anything else → 404, and a food from another meal → 400 with
    nothing changed. Totals are generated columns, so Macros, the day screen, and the
    meal's chat card all show the new numbers.
  - The Progress screen uses three routes, all taking `range` = `30`, `90` (default),
    `365`, or `all`, and `timeZone`. `GET /v1/weights` (`api/src/weights.ts`) returns
    `{ range, from, to, unit, today, start, entries: [{ date, weight }] }`, weights in the
    user's unit, `today` = today's weigh-in or null, and `start` = `{ date, weight }` from
    the first "About you" (null before it). `POST /v1/weights` with `{ weight }` logs
    today's weight in the user's unit (67–660 lb or 30–300 kg, the profile's limits),
    replacing an earlier one today. It also becomes the profile weight and the goals are
    recalculated, as when the profile is saved; the starting weight never changes. It
    returns `{ date, weight, unit, me }`, `me` in `GET /v1/me`'s shape.
    `GET /v1/progress/exercises/:id` (`api/src/progress.ts`) returns
    `{ exercise, range, from, to, unit, sessions: [{ date, topWeight, reps }] }`: per day
    trained, the heaviest saved set in the user's unit and the most reps at it
    (`topWeight: null` = bodyweight only). Another user's custom exercise → 404.
  - **Tools are sent.** The temporary `NO_TOOLS_NOTE` from the first version is gone.
  - **Output cap.** `maxOutputTokens` (in `context.ts`) is 4096 because it counts
    Gemini's internal thinking tokens as well as the reply. At 800, thinking (often
    600+ tokens) left too little room, and replies were cut off mid-sentence. Reply
    length is kept short by the prompt instead.
  - **Timeouts, retries, and errors** (`gemini.ts`). When Google is overloaded it
    answers 503 ("high demand") or leaves the request hanging, and one turn makes 2–4
    Gemini calls, so a single hiccup used to fail the whole answer. Each call now has a
    25 s timeout and is retried up to 3 times (after 1, 2, and 4 s) on timeouts,
    network errors, and 429/500/503/504. Replies can take 15–40 s while Google is busy.
    Only if every attempt fails does the app see an error: 429/5xx → "The AI is busy
    right now"; timeout → "The AI took too long"; any other error → "The AI service
    returned an error". The API log line carries Google's full response in `detail`.
  - **Model choice.** In testing, `gemini-3.1-flash-lite` answered each call in about
    1–8 s, while `gemini-flash-latest` sometimes hung past 90 s under load.
- **Not built yet:** in-app
  speech-to-text on iOS/Android (Expo Go has no speech module; the composer takes typed
  text, and the keyboard's dictation works. On web it listens via the Web Speech API),
  and nutrition charts (daily calories vs. goals; their data endpoint, `GET /v1/progress`,
  exists). The Progress screen has body weight and strength graphs.
- **Database fit:** drafts are item-based, matching the `meals` + `meal_items` tables
  (each food keeps its grams, source, and per-100 g values). A `usda` item needs an
  `fdc_id` and an `estimated` item needs an `estimate_basis`. A workout draft with
  uneven sets (8, 8, 6) becomes one `workout_logs` row per run of identical sets. See
  `docs/database.md`.
- **Model name:** keep it in config (`GEMINI_MODEL`), since Google renames models often.

## Open items

- Markdown in replies: the prompt now asks for plain text, since the feed doesn't render
  Markdown. If Gemini still slips, render Markdown in the app instead.
- An AI test set, per the evaluation's Testing Strategy: foods that should use USDA,
  foods that should be estimated, and foods that should trigger a follow-up.
- Estimates drift when a draft is corrected. The pending draft in the session context
  (`compactDraft` in `context.ts`) has each item's name, grams, and source, but not its
  per-100 g values, so the model re-estimates `estimated` items on every correction. In
  testing, an espresso martini went from 146 to 204 kcal per 100 g when another drink
  was added to the draft. Fix: include `estimatePer100g` (and `estimateBasis`) for
  estimated items in the compact draft, and tell the model to reuse them.
