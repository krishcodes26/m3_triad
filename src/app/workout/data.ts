/**
 * Workout data layer.
 *
 * Demo mode uses the seeded local store. Live accounts read and write the
 * existing workout tables in Supabase; if a write is rejected (missing
 * migration, RLS, offline) the object is kept in the local overlay so the
 * workout still finishes and the UI labels it as device-only.
 */

import { supabase } from '@/lib/supabase';
import { isDemoMode } from '@/lib/demo';
import { exerciseById, exerciseByName } from '@/lib/workouts/catalog';
import * as local from '@/lib/workouts/local';
import type {
  Routine, RoutineExercise, SessionExercise, WorkoutSession, WorkoutSet,
} from './types';

export type WorkoutStorage = 'demo' | 'cloud' | 'local';

export interface WorkoutState {
  routines: Routine[];
  sessions: WorkoutSession[];
  storage: WorkoutStorage;
}

export interface SaveResult<T> {
  value: T;
  storage: WorkoutStorage;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Serialise cloud writes. Autosave can fire while a finish/delete request is
 * still in flight; running them one at a time keeps the last state authoritative.
 */
let writeChain: Promise<unknown> = Promise.resolve();

function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = writeChain.then(task, task);
  writeChain = next.then(() => undefined, () => undefined);
  return next;
}

/** catalog id → database exercise uuid, scoped per signed-in user. */
const catalogToUuid = new Map<string, string>();
/** database exercise uuid → catalog id. */
const uuidToCatalog = new Map<string, string>();

function mapKey(userId: string, catalogId: string): string {
  return `${userId}:${catalogId}`;
}

function registerExerciseRow(row: { id: string; name: string }): void {
  const catalog = exerciseByName(row.name);
  if (catalog) uuidToCatalog.set(row.id, catalog.id);
}

function resolveCatalogId(uuid: string): string {
  return uuidToCatalog.get(uuid) ?? uuid;
}

/* ── Cloud read ──────────────────────────────────────────────────────────── */

async function loadCloud(userId: string): Promise<{ routines: Routine[]; sessions: WorkoutSession[] }> {
  const routinesQuery = await supabase
    .from('workout_routines')
    .select('*')
    .eq('user_id', userId);

  if (routinesQuery.error) throw routinesQuery.error;
  const routineRows = routinesQuery.data ?? [];
  const routineIds = routineRows.map(row => row.id);

  const routineExerciseRows = routineIds.length
    ? await supabase.from('routine_exercises').select('*').in('routine_id', routineIds)
    : { data: [] as any[], error: null };
  if (routineExerciseRows.error) throw routineExerciseRows.error;

  const sessionsQuery = await supabase
    .from('workout_sessions')
    .select('*')
    .eq('user_id', userId)
    .order('start_time', { ascending: false });

  if (sessionsQuery.error) throw sessionsQuery.error;
  const sessionRows = sessionsQuery.data ?? [];
  const sessionIds = sessionRows.map(row => row.id);

  const setRowsQuery = sessionIds.length
    ? await supabase.from('workout_sets').select('*').in('session_id', sessionIds)
    : { data: [] as any[], error: null };
  if (setRowsQuery.error) throw setRowsQuery.error;
  const setRows = setRowsQuery.data ?? [];

  const exerciseIds = new Set<string>();
  for (const row of routineExerciseRows.data ?? []) exerciseIds.add(row.exercise_id);
  for (const row of setRows) exerciseIds.add(row.exercise_id);

  const exerciseRows = exerciseIds.size
    ? await supabase.from('exercises').select('id,name').in('id', [...exerciseIds])
    : { data: [] as any[], error: null };
  if (exerciseRows.error) throw exerciseRows.error;
  for (const row of exerciseRows.data ?? []) registerExerciseRow(row);

  const routineNameById = new Map(routineRows.map(row => [row.id, row.name]));

  const routineExercises = new Map<string, any[]>();
  for (const row of routineExerciseRows.data ?? []) {
    const list = routineExercises.get(row.routine_id) ?? [];
    list.push(row);
    routineExercises.set(row.routine_id, list);
  }

  const routines: Routine[] = routineRows.map(row => {
    const rows = (routineExercises.get(row.id) ?? [])
      .sort((a, b) => (a.ordering ?? 0) - (b.ordering ?? 0));
    return {
      id: row.id,
      user_id: row.user_id,
      name: row.name,
      description: row.description ?? null,
      tag: row.tag ?? 'CUSTOM BLOCK',
      ordering: row.ordering ?? 0,
      created_at: row.created_at,
      updated_at: row.updated_at,
      exercises: rows.map<RoutineExercise>((exercise, index) => ({
        id: exercise.id,
        exercise_id: resolveCatalogId(exercise.exercise_id),
        ordering: exercise.ordering ?? index,
        target_sets: exercise.target_sets ?? 3,
        target_reps_min: exercise.target_reps_min ?? 8,
        target_reps_max: exercise.target_reps_max ?? 12,
        notes: exercise.notes ?? null,
      })),
    };
  });

  const setsBySession = new Map<string, any[]>();
  for (const row of setRows) {
    const list = setsBySession.get(row.session_id) ?? [];
    list.push(row);
    setsBySession.set(row.session_id, list);
  }

  const sessions: WorkoutSession[] = sessionRows.map(row => {
    const rows = (setsBySession.get(row.id) ?? [])
      .sort((a, b) => (a.set_number ?? 0) - (b.set_number ?? 0));

    const byExercise = new Map<string, any[]>();
    for (const set of rows) {
      const list = byExercise.get(set.exercise_id) ?? [];
      list.push(set);
      byExercise.set(set.exercise_id, list);
    }

    const exercises: SessionExercise[] = [...byExercise.entries()].map(([uuid, list], index) => {
      const sets: WorkoutSet[] = list
        .sort((a, b) => (a.set_number ?? 0) - (b.set_number ?? 0))
        .map((set, setIndex) => ({
          id: set.id,
          exercise_id: resolveCatalogId(uuid),
          set_number: set.set_number ?? setIndex + 1,
          load: set.load == null ? null : Number(set.load),
          reps: set.reps == null ? null : Number(set.reps),
          unit: set.unit === 'lb' ? 'lb' : 'kg',
          set_type: set.set_type === 'warmup' ? 'warmup'
            : set.set_type === 'drop_set' ? 'drop'
              : set.set_type === 'amrap' ? 'amrap' : 'working',
          rpe: set.rpe == null ? null : Number(set.rpe),
          note: null,
          completed: Boolean(set.completed),
        }));

      const reps = sets.map(set => set.reps).filter((value): value is number => value != null);
      return {
        id: `${row.id}-${uuid}`,
        exercise_id: resolveCatalogId(uuid),
        ordering: index,
        target_sets: sets.length,
        target_reps_min: reps.length ? Math.min(...reps) : 8,
        target_reps_max: reps.length ? Math.max(...reps) : 12,
        notes: null,
        sets,
      };
    });

    return {
      id: row.id,
      user_id: row.user_id,
      routine_id: row.routine_id ?? null,
      name: row.name ?? routineNameById.get(row.routine_id) ?? 'Custom workout',
      status: row.status === 'active' ? 'active' : 'completed',
      start_time: row.start_time,
      end_time: row.end_time ?? null,
      duration_seconds: row.duration_seconds ?? null,
      notes: row.notes ?? null,
      unit: row.unit_preference === 'lb' ? 'lb' : 'kg',
      exercises,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  });

  routines.sort((a, b) => a.ordering - b.ordering || a.name.localeCompare(b.name));
  sessions.sort((a, b) => new Date(b.start_time).getTime() - new Date(a.start_time).getTime());

  return { routines, sessions };
}

/* ── Merge ───────────────────────────────────────────────────────────────── */

function mergeById<T extends { id: string }>(cloud: T[], overlay: T[]): T[] {
  const map = new Map(cloud.map(row => [row.id, row]));
  for (const row of overlay) map.set(row.id, row);
  return [...map.values()];
}

/* ── Snapshot ────────────────────────────────────────────────────────────── */

export async function getWorkoutSnapshot(userId: string): Promise<WorkoutState> {
  if (isDemoMode()) {
    const snapshot = local.readLocalWorkoutSnapshot(userId);
    return { ...snapshot, storage: 'demo' };
  }

  const overlay = local.readLocalWorkoutSnapshot(userId);

  try {
    const cloud = await loadCloud(userId);
    const routines = mergeById(cloud.routines, overlay.routines)
      .sort((a, b) => a.ordering - b.ordering || a.name.localeCompare(b.name));
    const sessions = mergeById(cloud.sessions, overlay.sessions)
      .sort((a, b) => new Date(b.start_time).getTime() - new Date(a.start_time).getTime());
    return {
      routines,
      sessions,
      storage: overlay.routines.length || overlay.sessions.length ? 'local' : 'cloud',
    };
  } catch (error) {
    console.error('getWorkoutSnapshot (using device store):', error);
    return { ...overlay, storage: 'local' };
  }
}

/* ── Exercise resolution ─────────────────────────────────────────────────── */

async function ensureExerciseRows(userId: string, catalogIds: string[]): Promise<void> {
  const unique = [...new Set(catalogIds)];
  // IDs that are already database UUIDs (custom/imported rows) are reused as-is.
  for (const id of unique) {
    if (UUID_RE.test(id)) catalogToUuid.set(mapKey(userId, id), id);
  }

  const missing = unique.filter(id => !UUID_RE.test(id) && !catalogToUuid.get(mapKey(userId, id)));
  if (missing.length === 0) return;

  const names = missing.map(id => exerciseById(id)?.name ?? id);

  const existing = await supabase
    .from('exercises')
    .select('id,name')
    .eq('user_id', userId)
    .in('name', names);

  if (existing.error) throw existing.error;

  const byName = new Map<string, string>();
  for (const row of existing.data ?? []) {
    byName.set(row.name.toLowerCase(), row.id);
    registerExerciseRow(row);
  }

  const toInsert: any[] = [];
  for (const catalogId of missing) {
    const catalog = exerciseById(catalogId);
    const name = catalog?.name ?? catalogId;
    const found = byName.get(name.toLowerCase());
    if (found) {
      catalogToUuid.set(mapKey(userId, catalogId), found);
      continue;
    }
    const id = crypto.randomUUID();
    catalogToUuid.set(mapKey(userId, catalogId), id);
    byName.set(name.toLowerCase(), id);
    toInsert.push({
      id,
      user_id: userId,
      name,
      movement_category: catalog?.category ?? null,
      equipment: catalog?.equipment ?? null,
      muscle_group: catalog?.primary[0] ?? null,
      is_custom: false,
    });
  }

  if (toInsert.length > 0) {
    const { error } = await supabase.from('exercises').insert(toInsert);
    if (error) throw error;
  }
}

function exerciseUuid(userId: string, catalogId: string): string {
  const uuid = catalogToUuid.get(mapKey(userId, catalogId));
  if (!uuid) throw new Error(`Exercise ${catalogId} was not registered`);
  return uuid;
}

/* ── Routines ────────────────────────────────────────────────────────────── */

export function saveRoutine(
  userId: string,
  routine: Routine,
): Promise<SaveResult<Routine>> {
  if (isDemoMode()) {
    local.upsertLocalRoutine(userId, routine);
    return Promise.resolve({ value: routine, storage: 'demo' });
  }

  return enqueueWrite(async () => {
    try {
      await ensureExerciseRows(userId, routine.exercises.map(row => row.exercise_id));

    const payload: Record<string, unknown> = {
      id: routine.id,
      user_id: userId,
      name: routine.name,
      description: routine.description,
      tag: routine.tag,
      ordering: routine.ordering,
      updated_at: new Date().toISOString(),
    };

    let { error } = await supabase.from('workout_routines').upsert(payload, { onConflict: 'id' });
    if (error && /tag/i.test(error.message)) {
      delete payload.tag;
      ({ error } = await supabase.from('workout_routines').upsert(payload, { onConflict: 'id' }));
    }
    if (error) throw error;

    const { error: deleteError } = await supabase
      .from('routine_exercises')
      .delete()
      .eq('routine_id', routine.id);
    if (deleteError) throw deleteError;

    if (routine.exercises.length > 0) {
      const rows = routine.exercises.map((exercise, index) => ({
        routine_id: routine.id,
        exercise_id: exerciseUuid(userId, exercise.exercise_id),
        ordering: index,
        target_sets: exercise.target_sets,
        target_reps_min: exercise.target_reps_min,
        target_reps_max: exercise.target_reps_max,
        notes: exercise.notes,
      }));
      const { error: insertError } = await supabase.from('routine_exercises').insert(rows);
      if (insertError) throw insertError;
    }

    local.deleteLocalRoutine(userId, routine.id);
    return { value: routine, storage: 'cloud' };
    } catch (error) {
      console.error('saveRoutine (keeping on device):', error);
      local.upsertLocalRoutine(userId, routine);
      return { value: routine, storage: 'local' };
    }
  });
}

export function deleteRoutine(userId: string, routineId: string): Promise<boolean> {
  if (isDemoMode()) {
    local.deleteLocalRoutine(userId, routineId);
    return Promise.resolve(true);
  }

  return enqueueWrite(async () => {
    local.deleteLocalRoutine(userId, routineId);
    const { error } = await supabase.from('workout_routines').delete().eq('id', routineId);
    if (error) {
      console.error('deleteRoutine (removed on device only):', error);
      return false;
    }
    return true;
  });
}

/* ── Sessions ────────────────────────────────────────────────────────────── */

function setTypeForDatabase(type: WorkoutSet['set_type']): string {
  if (type === 'drop') return 'drop_set';
  if (type === 'amrap') return 'amrap';
  if (type === 'warmup') return 'warmup';
  return 'working';
}

export function saveSession(
  userId: string,
  session: WorkoutSession,
): Promise<SaveResult<WorkoutSession>> {
  if (isDemoMode()) {
    local.upsertLocalSession(userId, session);
    return Promise.resolve({ value: session, storage: 'demo' });
  }

  return enqueueWrite(async () => {
    try {
      const exerciseIds = session.exercises.map(row => row.exercise_id);
    await ensureExerciseRows(userId, exerciseIds);

    const payload: Record<string, unknown> = {
      id: session.id,
      user_id: userId,
      routine_id: session.routine_id && UUID_RE.test(session.routine_id) ? session.routine_id : null,
      name: session.name,
      status: session.status,
      start_time: session.start_time,
      end_time: session.end_time,
      duration_seconds: session.duration_seconds,
      notes: session.notes,
      unit_preference: session.unit,
      updated_at: new Date().toISOString(),
    };

    let { error } = await supabase.from('workout_sessions').upsert(payload, { onConflict: 'id' });
    if (error && /name/i.test(error.message)) {
      delete payload.name;
      ({ error } = await supabase.from('workout_sessions').upsert(payload, { onConflict: 'id' }));
    }
    if (error) throw error;

    const { error: deleteError } = await supabase
      .from('workout_sets')
      .delete()
      .eq('session_id', session.id);
    if (deleteError) throw deleteError;

    const setRows = session.exercises.flatMap(exercise =>
      exercise.sets.map(set => ({
        id: set.id,
        session_id: session.id,
        exercise_id: exerciseUuid(userId, exercise.exercise_id),
        set_number: set.set_number,
        load: set.load,
        reps: set.reps,
        unit: set.unit,
        set_type: setTypeForDatabase(set.set_type),
        rpe: set.rpe,
        completed: set.completed,
        updated_at: new Date().toISOString(),
      })),
    );

    if (setRows.length > 0) {
      const { error: insertError } = await supabase.from('workout_sets').insert(setRows);
      if (insertError) throw insertError;
    }

    local.deleteLocalSession(userId, session.id);
    return { value: session, storage: 'cloud' };
    } catch (error) {
      console.error('saveSession (keeping on device):', error);
      local.upsertLocalSession(userId, session);
      return { value: session, storage: 'local' };
    }
  });
}

export function deleteSession(userId: string, sessionId: string): Promise<boolean> {
  if (isDemoMode()) {
    local.deleteLocalSession(userId, sessionId);
    return Promise.resolve(true);
  }

  return enqueueWrite(async () => {
    local.deleteLocalSession(userId, sessionId);
    const { error } = await supabase.from('workout_sessions').delete().eq('id', sessionId);
    if (error) {
      console.error('deleteSession (removed on device only):', error);
      return false;
    }
    return true;
  });
}

/* ── Device overlay → cloud reconciliation ───────────────────────────────── */

export interface WorkoutSyncResult {
  routines: number;
  sessions: number;
  failed: number;
  remaining: number;
}

/**
 * Re-upload routines and sessions that were kept on the device while the cloud
 * rejected writes. Successful rows leave the overlay, so the “saved on this
 * device” notice clears itself once sync works.
 */
export async function syncLocalWorkouts(userId: string): Promise<WorkoutSyncResult> {
  if (isDemoMode()) return { routines: 0, sessions: 0, failed: 0, remaining: 0 };

  const overlay = local.readLocalWorkoutSnapshot(userId);
  let routines = 0;
  let sessions = 0;
  let failed = 0;

  for (const routine of overlay.routines) {
    const result = await saveRoutine(userId, routine);
    if (result.storage === 'cloud') routines += 1;
    else failed += 1;
  }

  for (const session of overlay.sessions) {
    const result = await saveSession(userId, session);
    if (result.storage === 'cloud') sessions += 1;
    else failed += 1;
  }

  const remainingSnapshot = local.readLocalWorkoutSnapshot(userId);
  return {
    routines,
    sessions,
    failed,
    remaining: remainingSnapshot.routines.length + remainingSnapshot.sessions.length,
  };
}
