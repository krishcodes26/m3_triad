/**
 * Workout domain model and calculations.
 *
 * Tonnage, XP, estimated 1RM and PRs are all derived with explicit formulas:
 * - tonnage  = Σ (load × reps) over completed sets
 * - e1RM     = load × (1 + reps / 30)   (Epley)
 * - XP       = 10 per completed working set (warm-ups earn nothing)
 * A PR is only reported when a set beats a previously recorded best.
 */

import {
  exerciseById, exerciseMuscleGroups, type Exercise, type MuscleGroupId,
} from '@/lib/workouts/catalog';

export type Unit = 'kg' | 'lb';
export type SetKind = 'warmup' | 'working' | 'drop' | 'amrap';
export type SessionStatus = 'active' | 'completed';

export interface RoutineExercise {
  id: string;
  exercise_id: string;
  ordering: number;
  target_sets: number;
  target_reps_min: number;
  target_reps_max: number;
  notes: string | null;
}

export interface Routine {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  tag: string;
  ordering: number;
  created_at: string;
  updated_at: string;
  exercises: RoutineExercise[];
}

export interface WorkoutSet {
  id: string;
  exercise_id: string;
  set_number: number;
  load: number | null;
  reps: number | null;
  unit: Unit;
  set_type: SetKind;
  rpe: number | null;
  note: string | null;
  completed: boolean;
}

export interface SessionExercise {
  id: string;
  exercise_id: string;
  ordering: number;
  target_sets: number;
  target_reps_min: number;
  target_reps_max: number;
  notes: string | null;
  sets: WorkoutSet[];
}

export interface WorkoutSession {
  id: string;
  user_id: string;
  routine_id: string | null;
  name: string;
  status: SessionStatus;
  start_time: string;
  end_time: string | null;
  duration_seconds: number | null;
  notes: string | null;
  unit: Unit;
  exercises: SessionExercise[];
  created_at: string;
  updated_at: string;
}

export interface PreviousSet {
  load: number | null;
  reps: number | null;
  unit: Unit;
  date: string;
}

export interface ExercisePR {
  exercise_id: string;
  kind: 'weight' | 'e1rm';
  value: number;
  previous: number;
  reps: number;
  unit: Unit;
}

export interface AllTimeBest {
  exercise_id: string;
  name: string;
  load: number;
  reps: number;
  e1rm: number;
  unit: Unit;
  date: string;
}

export const KG_PER_LB = 0.45359237;
export const SET_TARGET_MIN = 14;
export const SET_TARGET_MAX = 18;
export const XP_PER_WORKING_SET = 10;

/* ── Factories ───────────────────────────────────────────────────────────── */

/** RFC 4122 id so locally-created rows can also be written to Supabase. */
export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, char => {
    const random = (Math.random() * 16) | 0;
    const value = char === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

export function makeSet(
  exerciseId: string,
  setNumber: number,
  unit: Unit = 'kg',
  overrides: Partial<WorkoutSet> = {},
): WorkoutSet {
  return {
    id: uid(),
    exercise_id: exerciseId,
    set_number: setNumber,
    load: null,
    reps: null,
    unit,
    set_type: 'working',
    rpe: null,
    note: null,
    completed: false,
    ...overrides,
  };
}

export function makeSessionExercise(
  exerciseId: string,
  ordering: number,
  overrides: Partial<SessionExercise> = {},
): SessionExercise {
  const targetSets = overrides.target_sets ?? 3;
  return {
    id: uid(),
    exercise_id: exerciseId,
    ordering,
    target_sets: targetSets,
    target_reps_min: 8,
    target_reps_max: 12,
    notes: null,
    sets: Array.from({ length: targetSets }, (_, index) =>
      makeSet(exerciseId, index + 1, overrides.sets?.[0]?.unit ?? 'kg'),
    ),
    ...overrides,
  };
}

export function makeSession(
  userId: string,
  name: string,
  unit: Unit = 'kg',
  overrides: Partial<WorkoutSession> = {},
): WorkoutSession {
  const now = new Date().toISOString();
  return {
    id: uid(),
    user_id: userId,
    routine_id: null,
    name,
    status: 'active',
    start_time: now,
    end_time: null,
    duration_seconds: null,
    notes: null,
    unit,
    exercises: [],
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

export function makeRoutineExercise(
  exerciseId: string,
  ordering: number,
  overrides: Partial<RoutineExercise> = {},
): RoutineExercise {
  return {
    id: uid(),
    exercise_id: exerciseId,
    ordering,
    target_sets: 3,
    target_reps_min: 8,
    target_reps_max: 12,
    notes: null,
    ...overrides,
  };
}

/* ── Exercise lookup ─────────────────────────────────────────────────────── */

export function getExercise(id: string): Exercise | undefined {
  return exerciseById(id);
}

export function sessionExerciseGroups(exercise: SessionExercise | RoutineExercise): MuscleGroupId[] {
  return exerciseMuscleGroups(exerciseById(exercise.exercise_id));
}

/* ── Volume & counts ─────────────────────────────────────────────────────── */

export function setVolume(set: WorkoutSet): number {
  if (!set.completed || set.set_type === 'warmup' || set.load == null || set.reps == null) return 0;
  return set.load * set.reps;
}

export function totalSets(session: WorkoutSession): number {
  return session.exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0);
}

export function completedSetCount(session: WorkoutSession): number {
  return session.exercises.reduce(
    (sum, exercise) => sum + exercise.sets.filter(set => set.completed).length,
    0,
  );
}

export function workingSetCount(session: WorkoutSession, completedOnly = true): number {
  return session.exercises.reduce(
    (sum, exercise) => sum + exercise.sets.filter(
      set => set.set_type !== 'warmup' && (!completedOnly || set.completed),
    ).length,
    0,
  );
}

export function sessionTonnage(session: WorkoutSession): number {
  return session.exercises.reduce(
    (sum, exercise) => sum + exercise.sets.reduce((exerciseSum, set) => exerciseSum + setVolume(set), 0),
    0,
  );
}

export function sessionVolumeForExercise(session: WorkoutSession, exerciseId: string): number {
  const exercise = session.exercises.find(row => row.exercise_id === exerciseId);
  if (!exercise) return 0;
  return exercise.sets.reduce((sum, set) => sum + setVolume(set), 0);
}

export function sessionReps(session: WorkoutSession): number {
  return session.exercises.reduce(
    (sum, exercise) => sum + exercise.sets.reduce(
      (exerciseSum, set) => exerciseSum + (
        set.completed && set.set_type !== 'warmup' && set.reps != null ? set.reps : 0
      ),
      0,
    ),
    0,
  );
}

/** Completed working sets per major muscle group. */
export function volumeByMuscleGroup(session: WorkoutSession | null): Record<string, number> {
  const result: Record<string, number> = {};
  if (!session) return result;
  for (const row of session.exercises) {
    const sets = row.sets.filter(set => set.completed && set.set_type !== 'warmup').length;
    if (sets === 0) continue;
    for (const group of sessionExerciseGroups(row)) {
      result[group] = (result[group] ?? 0) + sets;
    }
  }
  return result;
}

export function sessionMuscleGroups(session: WorkoutSession): MuscleGroupId[] {
  const groups = new Set<MuscleGroupId>();
  for (const row of session.exercises) {
    for (const group of sessionExerciseGroups(row)) groups.add(group);
  }
  return [...groups];
}

/* ── Estimated 1RM & PRs ─────────────────────────────────────────────────── */

export function estimated1RM(load: number | null, reps: number | null): number {
  if (load == null || reps == null || reps <= 0) return 0;
  return reps === 1 ? load : load * (1 + reps / 30);
}

export function bestE1rmForExercise(session: WorkoutSession, exerciseId: string): number {
  const row = session.exercises.find(exercise => exercise.exercise_id === exerciseId);
  if (!row) return 0;
  return row.sets.reduce(
    (best, set) => set.completed && set.set_type !== 'warmup'
      ? Math.max(best, estimated1RM(set.load, set.reps))
      : best,
    0,
  );
}

export function bestWeightForExercise(session: WorkoutSession, exerciseId: string): number {
  const row = session.exercises.find(exercise => exercise.exercise_id === exerciseId);
  if (!row) return 0;
  return row.sets.reduce(
    (best, set) => (set.completed && set.set_type !== 'warmup' && set.load != null ? Math.max(best, set.load) : best),
    0,
  );
}

function previousHistory(current: WorkoutSession, history: WorkoutSession[]): WorkoutSession[] {
  const start = new Date(current.start_time).getTime();
  return history.filter(session =>
    session.status === 'completed'
    && session.id !== current.id
    && new Date(session.start_time).getTime() < start,
  );
}

/** Sets that beat the best previously logged set for the exercise. */
export function detectPRs(current: WorkoutSession, history: WorkoutSession[]): ExercisePR[] {
  const prior = previousHistory(current, history);
  const prs: ExercisePR[] = [];

  for (const row of current.exercises) {
    const currentBestE1rm = bestE1rmForExercise(current, row.exercise_id);
    if (currentBestE1rm <= 0) continue;

    let previousE1rm = 0;
    let previousWeight = 0;
    let bestReps = 0;
    let bestLoad = 0;

    for (const past of prior) {
      const pastRow = past.exercises.find(exercise => exercise.exercise_id === row.exercise_id);
      if (!pastRow) continue;
      for (const set of pastRow.sets) {
        if (!set.completed || set.set_type === 'warmup') continue;
        previousE1rm = Math.max(previousE1rm, estimated1RM(set.load, set.reps));
        previousWeight = Math.max(previousWeight, set.load ?? 0);
      }
    }

    if (previousE1rm <= 0) continue;

    for (const set of row.sets) {
      if (!set.completed || set.set_type === 'warmup' || set.load == null || set.reps == null) continue;
      if (estimated1RM(set.load, set.reps) > currentBestE1rm - 0.0001) {
        bestLoad = set.load;
        bestReps = set.reps;
      }
    }

    if (currentBestE1rm > previousE1rm + 0.01) {
      prs.push({
        exercise_id: row.exercise_id,
        kind: 'e1rm',
        value: currentBestE1rm,
        previous: previousE1rm,
        reps: bestReps,
        unit: row.sets[0]?.unit ?? current.unit,
      });
    } else if (bestLoad > previousWeight + 0.01) {
      prs.push({
        exercise_id: row.exercise_id,
        kind: 'weight',
        value: bestLoad,
        previous: previousWeight,
        reps: bestReps,
        unit: row.sets[0]?.unit ?? current.unit,
      });
    }
  }

  return prs;
}

export function allTimeBests(history: WorkoutSession[]): AllTimeBest[] {
  const best = new Map<string, AllTimeBest>();

  for (const session of history) {
    if (session.status !== 'completed') continue;
    for (const row of session.exercises) {
      for (const set of row.sets) {
        if (!set.completed || set.set_type === 'warmup' || set.load == null || set.reps == null) continue;
        const e1rm = estimated1RM(set.load, set.reps);
        const existing = best.get(row.exercise_id);
        if (!existing || e1rm > existing.e1rm) {
          best.set(row.exercise_id, {
            exercise_id: row.exercise_id,
            name: exerciseById(row.exercise_id)?.name ?? 'Exercise',
            load: set.load,
            reps: set.reps,
            e1rm,
            unit: set.unit,
            date: session.start_time,
          });
        }
      }
    }
  }

  return [...best.values()].sort((a, b) => b.e1rm - a.e1rm);
}

/* ── Previous performance ────────────────────────────────────────────────── */

/** Most recent completed sets for an exercise, used for the target/precious column. */
export function previousSetsFor(
  exerciseId: string,
  history: WorkoutSession[],
  before: string,
): { date: string; sets: WorkoutSet[] } | null {
  const cutoff = new Date(before).getTime();
  const candidates = history
    .filter(session =>
      session.status === 'completed'
      && new Date(session.start_time).getTime() < cutoff
      && session.exercises.some(row => row.exercise_id === exerciseId),
    )
    .sort((a, b) => new Date(b.start_time).getTime() - new Date(a.start_time).getTime());

  const session = candidates[0];
  if (!session) return null;
  const row = session.exercises.find(exercise => exercise.exercise_id === exerciseId);
  if (!row) return null;
  return { date: session.start_time, sets: row.sets.filter(set => set.completed && set.set_type !== 'warmup') };
}

export function previousSetAt(
  exerciseId: string,
  setIndex: number,
  history: WorkoutSession[],
  before: string,
): PreviousSet | null {
  const previous = previousSetsFor(exerciseId, history, before);
  if (!previous) return null;
  const set = previous.sets[setIndex] ?? previous.sets[previous.sets.length - 1];
  if (!set) return null;
  return { load: set.load, reps: set.reps, unit: set.unit, date: previous.date };
}

/* ── XP & levels ─────────────────────────────────────────────────────────── */

export function sessionXP(session: WorkoutSession): number {
  return workingSetCount(session) * XP_PER_WORKING_SET;
}

export function totalXP(sessions: WorkoutSession[]): number {
  return sessions
    .filter(session => session.status === 'completed')
    .reduce((sum, session) => sum + sessionXP(session), 0);
}

export function levelFromXP(xp: number): { level: number; into: number; needed: number; pct: number } {
  const perLevel = 1000;
  const safe = Math.max(0, Math.round(xp));
  const level = Math.floor(safe / perLevel) + 1;
  const into = safe % perLevel;
  return { level, into, needed: perLevel, pct: Math.round((into / perLevel) * 100) };
}

/* ── Routine estimates ───────────────────────────────────────────────────── */

export function routineStats(routine: Routine): {
  exercises: number;
  sets: number;
  minutes: number;
  groups: MuscleGroupId[];
} {
  const groups = new Set<MuscleGroupId>();
  let sets = 0;
  for (const row of routine.exercises) {
    sets += row.target_sets;
    for (const group of sessionExerciseGroups(row)) groups.add(group);
  }
  // 2.5 min per working set plus 3 min of setup per movement.
  const minutes = Math.round(routine.exercises.length * 3 + sets * 2.5);
  return { exercises: routine.exercises.length, sets, minutes, groups: [...groups] };
}

export function routineFromSession(session: WorkoutSession, userId: string, name: string): Routine {
  const now = new Date().toISOString();
  return {
    id: uid(),
    user_id: userId,
    name,
    description: session.notes,
    tag: 'CUSTOM BLOCK',
    ordering: 99,
    created_at: now,
    updated_at: now,
    exercises: session.exercises.map((row, index) => ({
      id: uid(),
      exercise_id: row.exercise_id,
      ordering: index,
      target_sets: Math.max(1, row.sets.length),
      target_reps_min: row.target_reps_min,
      target_reps_max: row.target_reps_max,
      notes: row.notes,
    })),
  };
}

/* ── Units ───────────────────────────────────────────────────────────────── */

export function convertLoad(value: number, from: Unit, to: Unit): number {
  if (from === to) return value;
  const converted = from === 'kg' ? value / KG_PER_LB : value * KG_PER_LB;
  return Math.round(converted * 10) / 10;
}

export function unitLabel(unit: Unit): string {
  return unit.toUpperCase();
}

/* ── Formatting ──────────────────────────────────────────────────────────── */

const numberFormat = new Intl.NumberFormat('en-US');

export function formatNumber(value: number, maximumFractionDigits = 0): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits }).format(value);
}

export function formatWeight(value: number | null | undefined, unit?: Unit): string {
  if (value == null) return '—';
  const rounded = Math.round(value * 10) / 10;
  return `${formatNumber(rounded, 1)}${unit ? ` ${unit}` : ''}`;
}

export function formatReps(value: number | null | undefined): string {
  return value == null ? '—' : `${formatNumber(value)}`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(secs)}` : `${pad(minutes)}:${pad(secs)}`;
}

export function formatDurationShort(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.round((safe % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

export function dateKey(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function todayKey(): string {
  return dateKey(new Date());
}

export function addDays(key: string, days: number): string {
  const date = new Date(`${key}T12:00:00`);
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

export function formatDateShort(value: string): string {
  return new Date(value).toLocaleDateString('en-US', { month: 'short', day: '2-digit' }).toUpperCase();
}

export function formatDateLong(value: string): string {
  return new Date(value).toLocaleDateString('en-US', {
    weekday: 'long', month: 'short', day: 'numeric',
  });
}

export function formatDateFull(value: string): string {
  return new Date(value).toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

export function formatTimeOfDay(value: string): string {
  return new Date(value).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

export function niceNumber(value: number): string {
  if (value >= 100000) return `${formatNumber(value / 1000, 0)}k`;
  if (value >= 10000) return formatNumber(value);
  return numberFormat.format(Math.round(value));
}

export function plural(count: number, singular: string, pluralForm?: string): string {
  return `${count} ${count === 1 ? singular : pluralForm ?? `${singular}s`}`;
}
