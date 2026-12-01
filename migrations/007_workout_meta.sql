-- ============================================================================
-- 007 — Workout metadata used by the Workout command screen
--
-- `tag`      Routine card label (PRIMARY PUSH, POWER VELOCITY, CUSTOM BLOCK).
-- `name`     Display name for ad-hoc sessions that are not started from a
--            routine. Without it the UI falls back to the routine name.
--
-- Additive only; the app retries writes without these columns when the
-- migration has not been applied yet.
-- ============================================================================

ALTER TABLE workout_routines ADD COLUMN IF NOT EXISTS tag TEXT;
ALTER TABLE workout_sessions ADD COLUMN IF NOT EXISTS name TEXT;

CREATE INDEX IF NOT EXISTS idx_routine_exercises_routine_id
  ON routine_exercises(routine_id);

CREATE INDEX IF NOT EXISTS idx_workout_sets_exercise_id
  ON workout_sets(exercise_id);
