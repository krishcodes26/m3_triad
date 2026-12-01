# Workout screen — implementation notes

Route: `/workout`  
Design reference: `designs/Workout.svg`  
Feature spec: `designs/WORKOUT.md`

## What is implemented

- **Command header** with weekly cadence, 7-day tonnage, working-set / rep telemetry and Muscle attribute XP.
- **Live session** with elapsed clock, rest timer (−15 s / +30 s / start-pause / skip), kg ↔ lb conversion, editable load / reps / RPE-notes, set completion, add/remove sets, substitute or remove exercises, session notes, save-as-template, discard (confirmed) and finish (confirmed).
- **Exercise library** with all **876** movements, name search, muscle-group, equipment, category and experience filters, expandable instructions and one-click add/replace.
- **Routine builder** with name, tag, description, ordered exercises, target sets, rep range, notes and edit/delete.
- **Routine picker** that starts a session and prefills each set from the most recent completed performance of the same movement.
- **History & PR ledger** with expandable session details, PR counts and XP.
- **Right rail** with Volume recovery HUD (14–18 working-set target), all-time PR hall of fame, Muscle attribute level and explicit formula notes.
- Empty, loading, error, success, device-only/offline and confirmation states.

## Exercise catalog

Source: [`yuhonas/free-exercise-db`](https://github.com/yuhonas/free-exercise-db) — public domain / Unlicense.  
Bundled file: `src/lib/workouts/exercise-catalog.json` (876 movements).  
Typed access, muscle mapping and search: `src/lib/workouts/catalog.ts`.

The catalog ships with the app, so the screen works without a database import. To also insert the movements into the Supabase `exercises` table:

```bash
# .env.local needs SUPABASE_SERVICE_ROLE_KEY (global default rows use user_id = NULL)
npm run import:exercises
```

## Calculations (single source: `src/app/workout/types.ts`)

| Metric | Formula |
| --- | --- |
| Tonnage | `Σ load × reps` over completed **working** sets (warm-ups excluded) |
| e1RM | `load × (1 + reps ÷ 30)` — Epley estimate |
| XP | `10 × completed working sets` |
| PR | a completed set whose e1RM beats every earlier completed set for that movement |
| Volume HUD | completed working sets per primary muscle group, target 14–18 |
| Weekly KPIs | sessions / sets / reps / tonnage / XP from completed sessions in the last 7 calendar days |

Units are stored per session. Switching kg ↔ lb converts every logged load and displays previous performances in the active unit.

## Persistence

- `src/app/workout/data.ts` is the only data entry point.
- **Demo mode** uses `src/lib/workouts/local.ts`, seeded once by `src/lib/demo/workouts.ts` with routines, a live session and dated history (relative to today, so the weekly KPIs and PRs remain meaningful).
- **Live mode** reads/writes the existing workout tables:
  - `workout_routines`, `routine_exercises`, `workout_sessions`, `workout_sets`
  - `exercises` rows are created on demand for catalog movements the user first saves.
- If a cloud write fails (RLS, missing migration, offline), the object is kept in a per-user local overlay, the header switches to **Device only · sync pending**, and the session can still be finished. The overlay is removed once the same object saves to cloud.
- `migrations/007_workout_meta.sql` adds the routine `tag` and session `name` columns. The app retries without those columns when the migration has not been applied.

## Design-system notes

- Workout accent is red (`--red`), completion is `--green-bright`, active exercise is purple-tinted; shared buttons keep the global purple primary.
- All numerals use tabular figures and the Saira Condensed display face.
- Tables collapse into stacked set cards below 720 px; the rail moves below the primary workflow on tablet.
- Modals trap focus, close on Escape (top-most dialog only) and restore focus to the opener.
