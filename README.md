# Atlas

490 Senior Project - Team 5

Atlas is a mobile fitness app where users log what they ate and how they trained by
chatting with an AI agent in plain language, such as "two scrambled eggs and a slice of
toast" or "bench press, 3 sets of 8 at 185". The agent turns each message into a draft
the user can edit before saving. It can also give basic fitness advice based on the
user's logged habits.

Guiding principle: **the model interprets, the code computes.** The AI decides what
was eaten or lifted and how much. Nutrient values come from USDA records whenever a
match exists. When no match exists, the AI may estimate them as a fallback (see
[How nutrient values are determined](#how-nutrient-values-are-determined)). All
arithmetic is done in code.

## Stack

| Layer | Technology |
| --- | --- |
| Mobile app | Expo (React Native) + TypeScript |
| API | Node.js + Fastify + TypeScript, running locally for the proof of concept |
| Database | PostgreSQL in Docker |
| AI | Google Gemini Flash (function calling) |
| Food data | USDA FoodData Central |

## How nutrient values are determined

Exact values won't always be available. USDA may have no record for a homemade dish
or a less common food, so the agent can estimate as a fallback. Each food in a meal
goes through these steps:

1. **USDA first.** The agent searches USDA FoodData Central. If a result clearly
   matches, its values are used and the item is labeled **USDA**. USDA's search matches
   words literally and names foods base-first ("toast" finds Melba toast; plain toast is
   "Bread, white, toasted"), so when nothing matches the agent searches again in USDA's
   wording before estimating. Homemade versions of standard recipes are often in USDA as
   "prepared from recipe" (e.g. homemade banana bread), so they're labeled USDA too.
2. **Estimate as a fallback.** If nothing matches but the food's typical values are
   well established (common whole foods, standard home recipes, widely known
   products), the agent estimates calories, protein, carbs, and fat per 100 g. It
   also gives a short reason, such as "typical homemade banana bread recipe". The
   item is labeled **Estimated**.
3. **Ask instead of guessing.** If the food is too vague or unfamiliar to estimate
   reasonably accurately, such as "some pasta thing" or an unknown restaurant dish,
   the agent asks one follow-up question about ingredients, brand, or preparation.
   It does the same when the amount is unknown ("a bowl").

Estimates are checked in code before the user sees them:

- protein + carbs + fat (+ alcohol, for drinks) can't exceed 100 g per 100 g of food
- calories must be within 20% (or 15 kcal) of what the macros imply (4 kcal/g
  protein, 4 kcal/g carbs, 9 kcal/g fat, 7 kcal/g alcohol). For alcoholic drinks the
  agent also estimates the grams of alcohol, which carries most of their calories.

If an estimate fails a check, it goes back to the agent to fix or to ask the user.
The **USDA** / **Estimated** label is set by the API, not the AI: an item counts as
USDA only if that record came back from a USDA search in the same chat turn.

Every meal is shown as an editable draft, and nothing is saved until the user taps
Save, so the user can correct any value first, estimated or not. The rules for the AI
live in [`api/src/agent/systemPrompt.ts`](api/src/agent/systemPrompt.ts) and the
checks in [`api/src/agent/mealDraft.ts`](api/src/agent/mealDraft.ts). See
[`docs/ai-agent.md`](docs/ai-agent.md) for details.

## Repository layout

```
Atlas/
├── api/                        Backend: Node.js + Fastify (TypeScript)
│   ├── src/
│   │   ├── server.ts           Server entry; GET /health checks the API, database, and migrations
│   │   ├── migrations.ts       Migration runner for database/migrations
│   │   ├── migrate.ts          CLI: npm run db:migrate, npm run db:new-migration
│   │   ├── chat.ts             Chat feed: GET /v1/messages, POST /v1/chat, POST /v1/drafts/:id/save
│   │   ├── drafts.ts           Stores drafts as status 'draft' rows; Save applies edits and marks them saved
│   │   ├── summary.ts          GET /v1/today (Macros button), GET /v1/exercises (Progress exercise picker)
│   │   ├── progress.ts         GET /v1/progress: daily totals vs. goals, top weight per exercise;
│   │   │                       GET /v1/progress/exercises/:id (strength graph)
│   │   ├── weights.ts          GET / POST /v1/weights: daily weigh-ins (body weight graph)
│   │   ├── history.ts          GET /v1/history/months/:month (calendar dots), /v1/history/days/:date (one day's log)
│   │   ├── meals.ts            GET / POST /v1/meals/:id: one saved meal, and changing its grams
│   │   ├── auth.ts             Sign-up, sign-in, sign-out; checks the session token on every /v1 route
│   │   ├── profile.ts          GET /v1/me, POST /v1/profile (first sign-in questions)
│   │   ├── macros.ts           Daily calorie and macro goals from the profile
│   │   ├── user.ts             The signed-in user (from the session) and their settings
│   │   ├── db.ts, time.ts      Shared PostgreSQL pool; time-zone helpers
│   │   ├── config.ts           Reads settings from the root .env
│   │   └── agent/              Gemini agent (see docs/ai-agent.md)
│   │       ├── systemPrompt.ts   Instructions sent to Gemini on every request
│   │       ├── tools.ts          Tool definitions + argument validation
│   │       ├── runTool.ts        Runs each tool call for the current user
│   │       ├── loop.ts           The agent loop: Gemini → tools → Gemini, up to 5 calls
│   │       ├── gemini.ts         Gemini REST call, timeout, and app-facing errors
│   │       ├── usda.ts           USDA FoodData Central search + usda_foods cache
│   │       ├── mealDraft.ts      Nutrient math and estimate checks
│   │       ├── workoutDraft.ts   Workout drafts (exercise IDs checked against the catalog)
│   │       └── context.ts        Builds each Gemini request (history + session context)
│   ├── examples/
│   │   └── sample-turn.json    One full chat turn as JSON
│   ├── package.json            API dependencies and scripts
│   ├── package-lock.json       Generated by npm; don't edit
│   ├── tsconfig.json           TypeScript settings
│   └── eslint.config.mjs       Lint rules
│
├── app/                        Mobile app: Expo (React Native, TypeScript)
│   ├── src/
│   │   ├── app/                Screens. Each file is a route (Expo Router)
│   │   │   ├── _layout.tsx       Root layout: picks sign-in, "About you", or Home from the session
│   │   │   ├── sign-in.tsx       Sign in or create an account (username + password)
│   │   │   ├── about-you.tsx     First sign-in questions, then the daily targets they give
│   │   │   ├── profile.tsx       "Your info" (person icon on Home): change those answers
│   │   │   ├── day/[date].tsx    One day's saved meals and workouts (opened from the calendar)
│   │   │   ├── meal/[id].tsx     One saved meal, with Edit (opened from a meal under Macros)
│   │   │   ├── progress.tsx      Body weight and strength graphs, daily weigh-in (chart icon on Home)
│   │   │   └── index.tsx         Home screen: chat feed, "Chat with Atlas" composer, Macros / Exercises
│   │   ├── components/atlas/   Home screen parts (chat feed, composer, sheets, calendar), sign-in form
│   │   │                       parts, the screens behind the routes (day-, meal-, progress-, and
│   │   │                       profile-screen.tsx), and line-chart.tsx (graphs, drawn with react-native-svg)
│   │   ├── components/         Other reusable UI (themed text/views, etc.)
│   │   ├── lib/api.ts          Finds the API's address; typed calls for the endpoints the app uses
│   │   ├── lib/dates.ts        Calendar dates (YYYY-MM-DD) in the device's time zone
│   │   ├── lib/auth.tsx        Session state: restore on launch, sign in / up / out
│   │   ├── lib/session-store*  Where the session token is kept (Keychain / Keystore; localStorage on web)
│   │   ├── constants/theme.ts  Colors (AtlasColors) and fonts
│   │   ├── hooks/              Color scheme, theme, and speech-to-text (web only for now)
│   │   ├── global.css          Font settings for the web version
│   │   └── expo-types.d.ts     Expo type references (needed for type-checking in CI)
│   ├── assets/                 App icons, splash screen, and images
│   ├── app.json                Expo app config (name, icons, plugins)
│   ├── package.json            App dependencies and scripts
│   ├── package-lock.json       Generated by npm; don't edit
│   ├── tsconfig.json           TypeScript settings
│   ├── eslint.config.js        Lint rules
│   └── AGENTS.md               Expo's notes for AI coding tools
│
├── database/
│   └── migrations/             Numbered schema changes, applied in order (docs/database.md)
│       ├── 001_initial_schema.sql  Tables: users, chat_messages, usda_foods, meals,
│       │                           meal_items, exercises, workout_logs; seeds exercises
│       │                           and a demo user
│       ├── 002_user_accounts.sql   Usernames, sessions, and the "About you" profile
│       ├── 003_weight_kg_precision.sql  Weight to 0.01 kg so lb values round-trip
│       ├── 004_body_weights.sql    Daily weigh-ins for the Progress screen
│       └── 005_starting_weight.sql Starting weight; weigh-ins use the profile's limits
├── docs/
│   ├── ai-agent.md             How the AI agent, its endpoints, and its context work
│   ├── database.md             Every table and column, and how migrations work
│   └── database-known-issues.md  Limits of the schema to handle later
├── scripts/
│   ├── setup.mjs               Runs on `npm run setup`
│   └── dev.mjs                 Runs on `npm run dev`
├── .github/workflows/ci.yml    CI checks on every pull request
├── docker-compose.yml          Local PostgreSQL
├── package.json                Root commands (setup, dev, db:*, lint, typecheck)
├── .env.example                All configuration variables (copied to .env by setup)
├── .gitignore                  Files Git ignores (.env, node_modules, ...)
├── .gitattributes              Line endings; marks lockfiles as generated
└── .nvmrc                      Node.js version (24)
```

Each `package.json` needs its `package-lock.json` beside it. The lockfiles pin exact
package versions so everyone, and CI, installs the same thing. They're long, but
GitHub collapses them in PRs. Commit them whenever `package.json` changes.

## Prerequisites

- [Git](https://git-scm.com/)
- [Node.js 24 LTS](https://nodejs.org/) or newer
- [Docker Desktop](https://www.docker.com/products/docker-desktop/). On Windows it
  also needs WSL 2: run `wsl --install` in an Administrator PowerShell, then restart.
- To run the app on a phone: the **Expo Go** app (iOS App Store / Google Play), on the
  same Wi-Fi network as your computer

## Quick start

Open Docker Desktop and wait until it shows "Engine running". Then:

```
git clone https://github.com/SethVerdin/Atlas.git
cd Atlas
npm run setup
npm run dev
```

`npm run setup` is safe to re-run. It:

1. checks that Node.js and Docker are installed and running
2. creates `.env` from `.env.example` (if you don't have one yet)
3. installs dependencies for `api/` and `app/`
4. starts PostgreSQL
5. applies the database migrations in `database/migrations/`

`npm run dev` applies any new migrations, then starts both servers in one terminal:

- **API** at http://localhost:3000. Open http://localhost:3000/health and you should see
  `{"ok":true,"db":"up"}`.
- **App:** Expo shows a QR code. Scan it with Expo Go (Android) or the Camera app (iOS).
  Or press `w` to open it in a web browser, or `a` for an Android emulator.

To chat with Atlas, add a Gemini key to `.env` first (`GEMINI_API_KEY=...`, free at
https://aistudio.google.com/apikey), then restart `npm run dev`. Without a key the
screen shows "AI is not set up." The app finds the API on its own: on a phone it uses
your computer's address on port 3000. To point it somewhere else, set
`EXPO_PUBLIC_API_URL` in `app/.env`.

**Pulled a schema change?** `npm run dev` applies new migrations for you and keeps your
data. If you start only the API (`npm run dev:api`), it warns "Database is missing
migrations" and `/health` answers `{"ok":false,"db":"outdated",...}`: run
`npm run db:migrate`.

Press `Ctrl+C` to stop both.

| Command | What it does |
| --- | --- |
| `npm run setup` | One-time setup (see above) |
| `npm run dev` | Start the API and the app |
| `npm run dev:api` / `npm run dev:app` | Start only one of them |
| `npm run db:up` / `npm run db:down` | Start or stop the database |
| `npm run db:migrate` | Apply new database migrations (keeps data) |
| `npm run db:new-migration -- <name>` | Create the next numbered migration file |
| `npm run db:reset` | Delete the local database and rebuild it from the migrations |
| `npm run lint` | Lint the API and the app (same as CI) |
| `npm run typecheck` | Type-check the API and the app (same as CI) |

## Using the app

**Sign in first.** On the first launch the app opens on the sign-in screen. Choose
**Create account** and pick a username (3–30 letters, numbers, dots, or underscores; not
case-sensitive) and a password (at least 8 characters). The eye button in a password box
shows or hides what you typed. The app remembers you until you sign out (the exit icon at
the top right of Home) or 30 days pass.

**About you** (first sign-in only): gender, age, height, weight (lb/ft or kg/cm), and a
goal: lose weight, maintain, or gain weight. The API works out your daily calories,
protein, carbs, and fat from these (formula in [`api/src/macros.ts`](api/src/macros.ts))
and shows them before opening Home. To change them later, tap the person icon next to
ATLAS on Home (**Your info**); saving recalculates the targets. A weigh-in on the
Progress screen also updates your weight here (and the targets with it).

**Your data is yours only.** Every request carries a session token, and the API takes the
user ID from that token, never from the app. Every query filters by it, so one account
can't see or change another account's chats, meals, or workouts.

Then **Home**. Everything on it comes from the API and database.

- **Chat with Atlas** (the box at the bottom): type what you ate or lifted, or ask a
  question, and tap the send arrow. Atlas replies in the feed above (marked "Atlas"),
  with a meal or workout card when it logged something. An empty chat shows a few
  examples; tapping one puts it in the box to edit or send.
- **Small mic** in the box: in a web browser it listens and types your words in. Expo Go
  on a phone has no speech-to-text, so there it reminds you to use the keyboard's own
  dictation key.
- **Draft cards:** a new meal or workout shows **Draft** with **Edit** and **Save**. Edit
  changes grams (meals) or sets, reps, and weight (workouts), with totals updating as
  you type. Nothing counts until you tap Save. Saying a correction ("make that 4 sets")
  replaces the draft.
- **USDA / Estimated tags:** tap the tag on any food to see what both tags mean.
- **Macros** (bottom left): today's calories and protein / carbs / fat against your
  goals, from saved meals only, plus today's meals. Tap a meal to see what you ate, and
  tap Edit there to change the grams.
- **Exercises** (bottom right): like Macros, but for today's workouts: how many exercises
  and sets, then each workout with its sets × reps · weight. Tap an exercise to start a
  message with its name. Past days are in the calendar.
- **Calendar** (tap the date above "Today"): drops down a month, with a green dot on days
  with saved meals and a blue dot on days with saved workouts. Tap today or any earlier day
  to open a screen with everything saved that day. Back returns to the calendar.
- **Progress** (chart icon next to ATLAS): a body weight graph with today's weigh-in
  (type your weight and tap Log weight; Change replaces it). A weigh-in also updates your
  profile weight and daily goals, while a dashed Start line and "since you started" keep
  the weight you began at. Below that, a strength graph of the heaviest set each day for
  the exercise you pick (reps for bodyweight exercises like pull-ups). 1M / 3M / 1Y / All
  sets how far back both graphs go.

## Configuration (`.env`)

All settings live in one `.env` file in the repo root, shared by Docker and the API.
`.env.example` lists every variable with a description. Setup copies it to `.env`.
`.env` is git-ignored: **never commit real passwords or API keys**, and only add new
variables to `.env.example` with empty or placeholder values.

| Variable | Used by | Notes |
| --- | --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` | Docker, API | Defaults: `localhost`, `5433`, `atlas`, `postgres` |
| `DB_PASSWORD` | Docker, API | Required. Set it before the first `npm run setup`. Changing it later requires a database reset (below) |
| `API_HOST`, `API_PORT` | API | Defaults: `0.0.0.0`, `3000` |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | API | Needed for chat (`POST /v1/chat`). The API starts without it, but chat returns "AI is not set up." Key from https://aistudio.google.com/apikey. Model defaults to `gemini-flash-latest` |
| `USDA_API_KEY` | API | Used by the agent's food search. Optional: without it the API uses USDA's shared `DEMO_KEY`, which is heavily rate limited. Key from https://fdc.nal.usda.gov/api-key-signup |

## Database

PostgreSQL runs in Docker as a container named `atlas_db` on **port 5433** (not the
default 5432). The tables come from numbered **migration files** in
`database/migrations/`. Each runs once per database, so schema changes keep your data.

- **Change the schema:** `npm run db:new-migration -- <name>` creates the next numbered
  file. Write the SQL, run `npm run db:migrate`, and commit the file. **Never edit a
  migration after it is merged**; add a new one. Details and rules:
  [Migrations](docs/database.md#migrations).
- **Check the tables:** `docker exec -it atlas_db psql -U postgres -d atlas -c "\dt"`
  should list `chat_messages`, `exercises`, `meal_items`, `meals`, `schema_migrations`, `sessions`,
  `usda_foods`, `users`, and `workout_logs`. See [`docs/database.md`](docs/database.md)
  for what each holds.
- **Reset the database** (deletes all local data, then applies every migration):
  `npm run db:reset`. Only needed after changing `DB_PASSWORD`, after editing your own
  unmerged migration, or when `db:migrate` says the database can't be upgraded.
- **Database tools** (DBeaver, pgAdmin): host `localhost`, port `5433`, database `atlas`,
  user `postgres`, and the password from your `.env`.

## Continuous integration

CI is a set of automatic checks GitHub runs on the code, defined in
`.github/workflows/ci.yml`. It catches broken changes before they reach `main`.

**When it runs**

- On **every pull request**, whatever branch it targets, and again on each new push to that PR
- On **every push to `main`**, for example when a PR is merged
- Pushing again while a run is in progress cancels the old run and starts a new one

**What it checks.** Two checks run side by side, each on a fresh Linux machine with
Node 24 (from `.nvmrc`):

| Check | Step | Catches |
| --- | --- | --- |
| `api` | `npm ci` | Packages that won't install; `package.json` and lockfile out of sync |
| | Lint (ESLint) | Common mistakes and bad patterns, e.g. unused variables |
| | Type-check (`tsc --noEmit`) | TypeScript type errors |
| | Build (`tsc`) | Code that doesn't compile to runnable JavaScript |
| | Migrations | A migration that fails on an empty PostgreSQL, or one that applies twice |
| | Validate `docker-compose.yml` | A broken Docker file, or one out of sync with `.env.example` |
| `app` | `npm ci` | Same as above, for the app |
| | Lint (`expo lint`) | Mistakes plus React rules |
| | Type-check (`tsc --noEmit`) | TypeScript type errors |
| | `expo-doctor` (offline) | Package versions that don't match the installed Expo SDK; config problems |

If any step fails, that check turns red on the PR. Click **Details** next to it to see
the log. When both checks are green, the PR is ready for review.

**Run the same checks locally before pushing:** `npm run lint` and `npm run typecheck`.
If you added a migration, `npm run db:migrate` applies it to your local database.

**What CI doesn't do yet**

- **Run tests.** There are none yet. When there are, add an `npm test` step to the
  matching job in `ci.yml`.
- **Start the app.** It checks that the code is valid, not that features work. (The
  `api` check starts an empty PostgreSQL only to apply the migrations.)
- **Deploy anything.**
- **Block merges on its own.** Until a repo admin completes the steps below, a red check
  is only a warning.

**Blocking merges (one-time, repo admin only).** CI reports results on every PR, but
GitHub only blocks merging once the checks are marked required:

1. Repo **Settings → Rules → Rulesets → New ruleset → New branch ruleset**
2. Name: `main`. Enforcement status: **Active**
3. Target branches: **Add target → Include default branch**
4. Enable **Require a pull request before merging**
5. Enable **Require status checks to pass**, then **Add checks** and add `api` and `app`.
   They only appear in the list after CI has run on at least one PR.
6. **Create**

## Making changes

1. Update `main` (`git switch main && git pull`), then create a branch:
   `git switch -c my-change`.
2. Make your changes. Run `npm run lint` and `npm run typecheck` before committing.
3. Push the branch and open a pull request into `main`.
4. Wait for the `api` and `app` checks to pass and for a teammate's review, then merge.

**Adding packages**

- API: `npm install <package>` inside `api/`
- App: `npx expo install <package>` inside `app/`. This picks a version compatible with
  the Expo SDK; don't use plain `npm install` there.
- Commit the updated `package-lock.json` together with `package.json`. Never edit a
  lockfile by hand.
- **Expo patch updates:** Expo publishes patch releases often. CI runs `expo-doctor`
  offline, so it checks the app against the Expo SDK in the lockfile and doesn't fail
  just because a newer patch came out. To pick up new patches, run
  `npx expo install --fix` inside `app/` and commit both files. `npx expo-doctor` (online)
  lists what's available.
- **Lockfile merge conflict:** keep either version, run `npm install` in that folder to
  regenerate it, and commit the result.
- **CI fails at `npm ci` with "not in sync"**: someone changed `package.json` without
  committing the lockfile. Run `npm install` in that folder and commit the lockfile.

**Changing the database schema:** never edit an existing migration. Run
`npm run db:new-migration -- <name>`, write the SQL in the new file, run
`npm run db:migrate`, and commit the file with the code that uses it. Update the table
docs in [`docs/database.md`](docs/database.md) too. Rules and examples:
[Migrations](docs/database.md#migrations).

**Adding a configuration variable:** add it to `.env.example` with an empty or
placeholder value and a comment, and to the table in [Configuration](#configuration-env).
Never put real secrets in `.env.example`.

## Troubleshooting

- **"Docker is installed but not running"** or **"failed to connect to the docker API"**:
  open Docker Desktop and wait for "Engine running".
- **"Set DB_PASSWORD in .env"**: your `.env` is missing or has no `DB_PASSWORD`. Run
  `npm run setup` or copy `.env.example` to `.env`.
- **"Migration error: …"** (from `npm run dev`, `setup`, or `db:migrate`): the message
  says what to do. "changed after it was applied": a migration file was edited; undo the
  edit and add a new migration. "share the number": two migrations got the same number;
  renumber the unmerged one. "can't be upgraded": the database predates migrations; run
  `npm run db:reset` (deletes local data). See [Migrations](docs/database.md#migrations).
- **"Can't reach the database"** or `/health` says `"db":"down"`: start it with
  `npm run db:up`.
- **Port 5433, 3000, or 8081 already in use**: another program is using it. Stop it, or
  change `DB_PORT` / `API_PORT` in `.env`.
- **PowerShell: "npm.ps1 cannot be loaded because running scripts is disabled"**:
  Windows blocks PowerShell scripts by default. Use `npm.cmd` instead of `npm` (for
  example `npm.cmd run dev`), or use Command Prompt or Git Bash. To fix it permanently
  for your user: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.
- **Phone can't load the app**: make sure your phone and computer are on the same Wi-Fi.
  On restrictive networks (e.g. campus Wi-Fi), stop `npm run dev` and run
  `npm run dev:api` in one terminal and `npx expo start --tunnel` inside `app/` in another.
  With a tunnel, the app can't find the API by itself: also set `EXPO_PUBLIC_API_URL` in
  `app/.env` to an address your phone can reach.
- **Phone loads the app, but the feed says "Can't reach the Atlas API"**: Windows Firewall may
  be blocking port 3000. When Windows asks about Node.js, allow it on **Private
  networks**. Or test in the browser (press `w`).

### Chat (AI) errors

The app shows a short message. The real cause is in the terminal's `[api]` log line
with the same message; its `detail` holds Google's full response.

Google's servers are often overloaded, especially on the free tier. They either answer
503 ("high demand") or leave the request hanging. The API retries each Gemini call up to
3 times (25 s per attempt, short pauses in between), so a reply can take 15–40 s while
Google is busy. The messages below appear only when every retry failed.

| App shows | Cause | Fix |
| --- | --- | --- |
| "AI is not set up" | No `GEMINI_API_KEY` in `.env`, or the API started before it was added | Add the key, then restart `npm run dev` (the API reads `.env` only at startup) |
| "The AI is busy right now" | Google rate limit (429) or overloaded servers (500/503/504) on every try | Wait a minute and try again |
| "The AI took too long" | No answer within 25 s, on every try | Try again. If it keeps happening, switch `GEMINI_MODEL` to a lite model (e.g. `gemini-3.1-flash-lite`), which answers faster |
| "The AI service returned an error" | Usually a key or project problem; see the log rows below | |

| `[api]` log says | Fix |
| --- | --- |
| `Gemini API has not been used in project … or it is disabled` (`SERVICE_DISABLED`) | Open the link in the message, click **Enable**, wait a few minutes. Or create a key in AI Studio, which enables it automatically |
| `API_KEY_SERVICE_BLOCKED` | The key is restricted to other APIs. In Google Cloud Console → Credentials, add **Generative Language API** to the key's allowed APIs, or create a new key in AI Studio |
| `402` `prepayment credits are depleted` | The key's project is on prepaid billing with no credits. Use a key from a project without billing (free tier), or add credits |
| `The caller does not have permission` | The key or its project was deleted or changed. Check https://aistudio.google.com/apikey and create a new key if needed |
| `model not found` / `404` | `GEMINI_MODEL` isn't available to your key. Copy an exact Flash model name from AI Studio into `.env` |

After changing `.env`, restart `npm run dev`. Use test messages only: on the free tier,
Google may use prompts to improve its products.
