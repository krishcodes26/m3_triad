/**
 * Habit data layer — Supabase in live mode, local demo store in demo mode.
 *
 * Uses the existing `habits` and `habit_check_ins` tables. The kind is stored in
 * the `schedule_days` TEXT column as a small JSON envelope (see types.ts), so
 * no migration is required.
 */

import { supabase } from '@/lib/supabase';
import { isDemoMode } from '@/lib/demo';
import * as demo from '@/lib/demo/habits';
import * as local from '@/lib/habits/local';
import type {
  CheckInStatus, CompletionRule, Habit, HabitCheckIn, Vector,
} from './types';
import {
  decodeSchedule, encodeSchedule, frequencyFor,
} from './types';

export type HabitInput = demo.HabitInput;
export type HabitsSnapshot = demo.HabitsSnapshot;
export { isLocalHabitId } from '@/lib/habits/local';

export interface HabitSyncResult {
  synced: number;
  failed: number;
  remaining: number;
}

type Row = Record<string, unknown>;
type DbError = { code?: string; message?: string } | null;

/* ── Schema-drift tolerant writes ────────────────────────────────────────── */

/**
 * The hosted project may lag behind the migration files. If PostgREST reports
 * an unknown column (PGRST204 / 42703), drop that column from the payload and
 * retry. Core columns always exist, so the write still lands instead of
 * silently falling back to the device store.
 */
function missingColumn(error: DbError): string | null {
  if (!error) return null;
  const message = error.message ?? '';
  if (error.code !== 'PGRST204' && error.code !== '42703' && !/column/i.test(message)) {
    return null;
  }
  const postgrest = message.match(/Could not find the '([^']+)' column/i);
  if (postgrest) return postgrest[1];
  const postgres = message.match(/column "([^"]+)"/i);
  if (postgres) return postgres[1];
  return null;
}

async function insertRow(table: 'habits' | 'habit_check_ins', row: Row) {
  const payload: Row = { ...row };
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const { data, error } = await supabase.from(table).insert(payload).select('*').single();
    if (!error) return { data, error: null };
    const column = missingColumn(error);
    if (!column || !(column in payload)) return { data: null, error };
    console.warn(`${table}.${column} is missing on the server; retrying without it.`);
    delete payload[column];
  }
  return { data: null, error: { message: `Could not insert into ${table}` } };
}

async function updateRow(table: 'habits' | 'habit_check_ins', id: string, row: Row) {
  const payload: Row = { ...row };
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const { data, error } = await supabase
      .from(table)
      .update(payload)
      .eq('id', id)
      .select('*')
      .single();
    if (!error) return { data, error: null };
    const column = missingColumn(error);
    if (!column || !(column in payload)) return { data: null, error };
    console.warn(`${table}.${column} is missing on the server; retrying without it.`);
    delete payload[column];
  }
  return { data: null, error: { message: `Could not update ${table}` } };
}

function habitToRow(userId: string, habit: Habit): Row {
  return {
    user_id: userId,
    name: habit.name,
    description: habit.description,
    vector: habit.vector,
    frequency: habit.frequency,
    schedule_days: encodeSchedule(habit.kind, habit.schedule_days, {
      trigger: habit.enemy_trigger,
      counter: habit.enemy_counter,
    }),
    schedule_time: habit.schedule_time ?? null,
    target_value: habit.target_value,
    target_unit: habit.target_unit,
    completion_rule: habit.completion_rule,
    status: habit.status,
    timezone: typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC',
    reminder_enabled: true,
    updated_at: new Date().toISOString(),
  };
}

async function writeCheckIn(
  habitId: string,
  date: string,
  status: CheckInStatus,
  value: number | null,
  note: string | null,
) {
  const { data: existing, error: findError } = await supabase
    .from('habit_check_ins')
    .select('id')
    .eq('habit_id', habitId)
    .eq('scheduled_date', date)
    .limit(1)
    .maybeSingle();

  if (findError) return { data: null, error: findError };

  const row: Row = {
    habit_id: habitId,
    scheduled_date: date,
    status,
    completion_value: value,
    note,
    source: 'manual',
    updated_at: new Date().toISOString(),
  };

  return existing?.id
    ? updateRow('habit_check_ins', existing.id, row)
    : insertRow('habit_check_ins', row);
}

/* ── Local → cloud reconciliation ────────────────────────────────────────── */

const syncInFlight = new Map<string, Promise<HabitSyncResult>>();

/**
 * Copy every protocol and check-in that was written to the device store up to
 * the cloud. Successful rows are removed from the local overlay, so the banner
 * disappears once sync works instead of persisting forever.
 */
export function syncLocalHabits(userId: string): Promise<HabitSyncResult> {
  const running = syncInFlight.get(userId);
  if (running) return running;

  const task = (async (): Promise<HabitSyncResult> => {
    if (isDemoMode()) return { synced: 0, failed: 0, remaining: 0 };

    const snapshot = local.getLocalSnapshot(userId);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { synced: 0, failed: 0, remaining: snapshot.habits.length };
    }

    let synced = 0;
    let failed = 0;

    for (const habit of snapshot.habits) {
      let cloudId = local.getLocalMapping(userId, habit.id);

      if (!cloudId) {
        const { data, error } = await insertRow('habits', habitToRow(userId, habit));
        if (error || !data) {
          if (error) console.error('syncLocalHabits (protocol kept on device):', error);
          failed += 1;
          continue;
        }
        cloudId = data.id as string;
        local.setLocalMapping(userId, habit.id, cloudId);
      }

      const pending = snapshot.checkIns.filter(checkIn => checkIn.habit_id === habit.id);
      let checkInsFailed = 0;
      for (const checkIn of pending) {
        const result = await writeCheckIn(
          cloudId,
          checkIn.scheduled_date,
          checkIn.status,
          checkIn.completion_value,
          checkIn.note,
        );
        if (result.data) local.removeLocalCheckIn(userId, habit.id, checkIn.scheduled_date);
        else checkInsFailed += 1;
      }

      if (checkInsFailed > 0) {
        // Keep the local protocol + mapping so the next retry resumes instead
        // of creating a duplicate cloud row.
        failed += 1;
        continue;
      }

      local.removeLocalHabit(userId, habit.id);
      local.clearLocalMapping(userId, habit.id);
      synced += 1;
    }

    return {
      synced,
      failed,
      remaining: local.getLocalSnapshot(userId).habits.length,
    };
  })().finally(() => {
    syncInFlight.delete(userId);
  });

  syncInFlight.set(userId, task);
  return task;
}

/* ── Local overlay merge ─────────────────────────────────────────────────── */

function mergeHabits(liveHabits: Habit[], localHabits: Habit[]): Habit[] {
  const map = new Map(liveHabits.map(h => [h.id, h]));
  for (const habit of localHabits) map.set(habit.id, habit);
  return [...map.values()];
}

function mergeCheckIns(liveCheckIns: HabitCheckIn[], localCheckIns: HabitCheckIn[]): HabitCheckIn[] {
  const map = new Map(liveCheckIns.map(c => [`${c.habit_id}|${c.scheduled_date}`, c]));
  for (const checkIn of localCheckIns) {
    map.set(`${checkIn.habit_id}|${checkIn.scheduled_date}`, checkIn);
  }
  return [...map.values()];
}

function normalizeTime(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  return value.slice(0, 5);
}

function normalizeRule(value: unknown): CompletionRule {
  return value === 'count' || value === 'duration' ? value : 'binary';
}

function rowToHabit(row: any): Habit {
  const { kind, days, trigger, counter } = decodeSchedule(row.schedule_days, row.frequency);
  const normalizedDays =
    (kind === 'non_negotiable' || kind === 'enemy') && days.length === 0
      ? ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
      : days;
  return {
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    description: row.description ?? null,
    vector: row.vector as Vector,
    kind,
    frequency: frequencyFor(kind, normalizedDays),
    schedule_days: normalizedDays,
    schedule_time: normalizeTime(row.schedule_time),
    target_value: row.target_value == null ? null : Number(row.target_value),
    target_unit: row.target_unit ?? null,
    completion_rule: normalizeRule(row.completion_rule),
    status: row.status === 'paused' || row.status === 'archived' ? row.status : 'active',
    enemy_trigger: kind === 'enemy' ? trigger : null,
    enemy_counter: kind === 'enemy' ? counter : null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function rowToCheckIn(row: any): HabitCheckIn {
  return {
    habit_id: row.habit_id,
    scheduled_date: String(row.scheduled_date).slice(0, 10),
    status: row.status === 'completed' || row.status === 'skipped' ? row.status : 'pending',
    completion_value: row.completion_value == null ? null : Number(row.completion_value),
    note: row.note ?? null,
  };
}

function inputToRow(userId: string, input: HabitInput) {
  const days = input.kind === 'non_negotiable' || input.kind === 'enemy'
    ? ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
    : input.days;
  return {
    user_id: userId,
    name: input.name.trim(),
    description: input.description?.trim() || null,
    vector: input.vector,
    frequency: frequencyFor(input.kind, days),
    schedule_days: encodeSchedule(input.kind, days, {
      trigger: input.enemy_trigger,
      counter: input.enemy_counter,
    }),
    schedule_time: input.time ? `${input.time}:00` : null,
    target_value: input.rule === 'binary' ? null : input.target_value,
    target_unit: input.rule === 'binary' ? null : input.target_unit,
    completion_rule: input.rule,
    status: 'active',
    timezone: typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC',
    reminder_enabled: true,
    updated_at: new Date().toISOString(),
  };
}

export async function getHabits(userId: string): Promise<HabitsSnapshot> {
  if (isDemoMode()) return demo.getHabits(userId);

  // Reconnect first: anything written to the device while the cloud was
  // unreachable is copied up before the snapshot is read.
  try {
    await syncLocalHabits(userId);
  } catch (error) {
    console.error('getHabits local → cloud sync:', error);
  }

  const localSnapshot = local.getLocalSnapshot(userId);

  const { data: rows, error } = await supabase
    .from('habits')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error || !rows) {
    if (error) console.error('getHabits (using local overlay):', error);
    return localSnapshot;
  }

  const liveHabits = rows.map(rowToHabit);

  // Load the full history so “lifetime hits” and best streaks are truthful.
  let liveCheckIns: HabitCheckIn[] = [];
  if (liveHabits.length > 0) {
    const { data: checkRows, error: checkError } = await supabase
      .from('habit_check_ins')
      .select('habit_id, scheduled_date, status, completion_value, note')
      .in('habit_id', liveHabits.map(h => h.id));

    if (checkError) console.error('getHabits check-ins (using local overlay):', checkError);
    liveCheckIns = (checkRows ?? []).map(rowToCheckIn);
  }

  return {
    habits: mergeHabits(liveHabits, localSnapshot.habits),
    checkIns: mergeCheckIns(liveCheckIns, localSnapshot.checkIns),
  };
}

export async function createHabit(userId: string, input: HabitInput): Promise<Habit | null> {
  if (isDemoMode()) return demo.createHabit(userId, input);

  const { data, error } = await insertRow('habits', inputToRow(userId, input));

  if (error || !data) {
    if (error) console.error('createHabit (saving locally):', error);
    return local.createLocalHabit(userId, input);
  }
  return rowToHabit(data);
}

export async function updateHabit(userId: string, habitId: string, input: HabitInput): Promise<Habit | null> {
  if (isDemoMode()) return demo.updateHabit(habitId, input);
  if (local.isLocalHabitId(habitId)) return local.updateLocalHabit(userId, habitId, input);

  const { user_id: _ignored, status: _status, ...payload } = inputToRow(userId, input);
  const { data, error } = await updateRow('habits', habitId, payload);

  if (error || !data) {
    if (error) console.error('updateHabit:', error);
    return null;
  }
  return rowToHabit(data);
}

export async function saveCheckIn(
  userId: string,
  habitId: string,
  date: string,
  status: CheckInStatus,
  value: number | null,
  note: string | null = null,
): Promise<HabitCheckIn | null> {
  if (isDemoMode()) return demo.saveCheckIn(habitId, date, status, value, note);
  if (local.isLocalHabitId(habitId)) {
    return local.saveLocalCheckIn(userId, habitId, date, status, value, note);
  }

  const { data, error } = await writeCheckIn(habitId, date, status, value, note);
  if (error || !data) {
    if (error) console.error('saveCheckIn (saving locally):', error);
    return local.saveLocalCheckIn(userId, habitId, date, status, value, note);
  }
  return rowToCheckIn(data);
}

export async function setHabitStatus(userId: string, habitId: string, status: Habit['status']): Promise<boolean> {
  if (isDemoMode()) return demo.setHabitStatus(habitId, status);
  if (local.isLocalHabitId(habitId)) return local.setLocalStatus(userId, habitId, status);

  const { error } = await supabase
    .from('habits')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', habitId);

  if (error) {
    console.error('setHabitStatus:', error);
    return false;
  }
  return true;
}

export async function deleteHabit(userId: string, habitId: string): Promise<boolean> {
  if (isDemoMode()) return demo.deleteHabit(habitId);
  if (local.isLocalHabitId(habitId)) return local.deleteLocalHabit(userId, habitId);

  const { error } = await supabase.from('habits').delete().eq('id', habitId);
  if (error) {
    console.error('deleteHabit:', error);
    return false;
  }
  return true;
}

