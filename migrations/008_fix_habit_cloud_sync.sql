-- Migration 008: Repair habit cloud sync
--
-- Symptoms this fixes:
--   • protocols created in the app quietly fell back to the device store
--   • the UI showed “Cloud sync is unavailable. N protocols are saved on this device…”
--   • check-ins for those protocols never reached Supabase
--
-- Root causes covered here:
--   1. The authenticated role was never granted table privileges for habits
--      (migration 004 is commonly skipped on hosted projects that were set up
--      before it existed) → every insert returned 401/permission denied.
--   2. The user_id foreign keys still referenced public.users instead of
--      auth.users, so inserts failed even when RLS was correct.
--   3. Older deployments are missing columns the client writes.
--   4. habit_check_ins had no (habit_id, scheduled_date) uniqueness, so repeated
--      check-ins raced into duplicate rows.
--
-- Safe to run more than once.

-- 1) Schema + table privileges -------------------------------------------------
GRANT USAGE ON SCHEMA public TO authenticated;

GRANT ALL ON public.habits TO authenticated;
GRANT ALL ON public.habit_check_ins TO authenticated;

-- 2) Columns the client writes (no-ops if they already exist) ------------------
ALTER TABLE public.habits ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE public.habits ADD COLUMN IF NOT EXISTS vector vector;
ALTER TABLE public.habits ADD COLUMN IF NOT EXISTS frequency habit_frequency DEFAULT 'daily';
ALTER TABLE public.habits ADD COLUMN IF NOT EXISTS schedule_days TEXT;
ALTER TABLE public.habits ADD COLUMN IF NOT EXISTS schedule_time TIME;
ALTER TABLE public.habits ADD COLUMN IF NOT EXISTS target_value NUMERIC;
ALTER TABLE public.habits ADD COLUMN IF NOT EXISTS target_unit TEXT;
ALTER TABLE public.habits ADD COLUMN IF NOT EXISTS completion_rule TEXT DEFAULT 'binary';
ALTER TABLE public.habits ADD COLUMN IF NOT EXISTS timezone TEXT DEFAULT 'UTC';
ALTER TABLE public.habits ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active';
ALTER TABLE public.habits ADD COLUMN IF NOT EXISTS reminder_enabled BOOLEAN DEFAULT TRUE;
ALTER TABLE public.habits ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();

ALTER TABLE public.habit_check_ins ADD COLUMN IF NOT EXISTS completion_value NUMERIC;
ALTER TABLE public.habit_check_ins ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'pending';
ALTER TABLE public.habit_check_ins ADD COLUMN IF NOT EXISTS note TEXT;
ALTER TABLE public.habit_check_ins ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'manual';
ALTER TABLE public.habit_check_ins ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW();

-- 3) Foreign keys point at Supabase Auth users --------------------------------
DO $$
BEGIN
  ALTER TABLE public.habits DROP CONSTRAINT IF EXISTS habits_user_id_fkey;
  ALTER TABLE public.habits
    ADD CONSTRAINT habits_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

-- 4) One check-in per protocol per day ----------------------------------------
DELETE FROM public.habit_check_ins a
USING public.habit_check_ins b
WHERE a.ctid < b.ctid
  AND a.habit_id = b.habit_id
  AND a.scheduled_date = b.scheduled_date;

CREATE UNIQUE INDEX IF NOT EXISTS habit_check_ins_habit_date_key
  ON public.habit_check_ins (habit_id, scheduled_date);

-- 5) RLS policies -------------------------------------------------------------
ALTER TABLE public.habits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.habit_check_ins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own habits" ON public.habits;
DROP POLICY IF EXISTS "Users can insert their own habits" ON public.habits;
DROP POLICY IF EXISTS "Users can update their own habits" ON public.habits;
DROP POLICY IF EXISTS "Users can delete their own habits" ON public.habits;

CREATE POLICY "Users can view their own habits"
  ON public.habits FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own habits"
  ON public.habits FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own habits"
  ON public.habits FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete their own habits"
  ON public.habits FOR DELETE
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view check-ins for their habits" ON public.habit_check_ins;
DROP POLICY IF EXISTS "Users can insert check-ins for their habits" ON public.habit_check_ins;
DROP POLICY IF EXISTS "Users can update check-ins for their habits" ON public.habit_check_ins;
DROP POLICY IF EXISTS "Users can delete check-ins for their habits" ON public.habit_check_ins;

CREATE POLICY "Users can view check-ins for their habits"
  ON public.habit_check_ins FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.habits
      WHERE habits.id = habit_check_ins.habit_id
        AND habits.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert check-ins for their habits"
  ON public.habit_check_ins FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.habits
      WHERE habits.id = habit_id
        AND habits.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update check-ins for their habits"
  ON public.habit_check_ins FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.habits
      WHERE habits.id = habit_check_ins.habit_id
        AND habits.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.habits
      WHERE habits.id = habit_id
        AND habits.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete check-ins for their habits"
  ON public.habit_check_ins FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.habits
      WHERE habits.id = habit_check_ins.habit_id
        AND habits.user_id = auth.uid()
    )
  );
