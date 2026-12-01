/**
 * Local workout store.
 *
 * Demo mode is seeded with routines, a live session and a year-relevant history
 * so the design can be reviewed end-to-end. Live accounts start empty; if a
 * cloud write is rejected, the same store becomes an explicit local overlay.
 */

import { isDemoMode } from '@/lib/demo';
import { buildDemoWorkouts, type WorkoutSnapshot } from '@/lib/demo/workouts';
import type { Routine, WorkoutSession } from '@/app/workout/types';

const SCHEMA_VERSION = 1;

interface StoredDb extends WorkoutSnapshot {
  version: number;
}

function storageKey(userId: string): string {
  return `m3triad:workouts:${userId}`;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function load(userId: string): StoredDb {
  if (isBrowser()) {
    try {
      const raw = window.localStorage.getItem(storageKey(userId));
      if (raw) {
        const parsed = JSON.parse(raw) as StoredDb;
        if (
          parsed?.version === SCHEMA_VERSION
          && Array.isArray(parsed.routines)
          && Array.isArray(parsed.sessions)
        ) {
          return parsed;
        }
      }
    } catch {
      /* corrupt or blocked storage — fall through */
    }
  }

  const seeded = isDemoMode() ? buildDemoWorkouts(userId) : { routines: [], sessions: [] };
  const db: StoredDb = { version: SCHEMA_VERSION, ...seeded };
  persist(userId, db);
  return db;
}

function persist(userId: string, db: StoredDb): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(db));
  } catch {
    /* storage full or blocked — in-memory state still works for this view */
  }
}

function write(userId: string, snapshot: WorkoutSnapshot): StoredDb {
  const db: StoredDb = {
    version: SCHEMA_VERSION,
    routines: snapshot.routines,
    sessions: snapshot.sessions,
  };
  persist(userId, db);
  return db;
}

/* ── Snapshot ────────────────────────────────────────────────────────────── */

export function readLocalWorkoutSnapshot(userId: string): WorkoutSnapshot {
  const db = load(userId);
  return { routines: db.routines, sessions: db.sessions };
}

export function writeLocalWorkoutSnapshot(userId: string, snapshot: WorkoutSnapshot): WorkoutSnapshot {
  write(userId, snapshot);
  return snapshot;
}

export function hasLocalWorkoutData(userId: string): boolean {
  const db = load(userId);
  return db.routines.length > 0 || db.sessions.length > 0;
}

/* ── Routines ────────────────────────────────────────────────────────────── */

export function upsertLocalRoutine(userId: string, routine: Routine): Routine {
  const db = load(userId);
  const index = db.routines.findIndex(row => row.id === routine.id);
  const routines = index >= 0
    ? db.routines.map(row => (row.id === routine.id ? routine : row))
    : [...db.routines, routine];
  write(userId, { ...db, routines });
  return routine;
}

export function deleteLocalRoutine(userId: string, routineId: string): void {
  const db = load(userId);
  write(userId, { ...db, routines: db.routines.filter(row => row.id !== routineId) });
}

/* ── Sessions ────────────────────────────────────────────────────────────── */

export function upsertLocalSession(userId: string, session: WorkoutSession): WorkoutSession {
  const db = load(userId);
  const index = db.sessions.findIndex(row => row.id === session.id);
  const sessions = index >= 0
    ? db.sessions.map(row => (row.id === session.id ? session : row))
    : [...db.sessions, session];
  write(userId, { ...db, sessions });
  return session;
}

export function deleteLocalSession(userId: string, sessionId: string): void {
  const db = load(userId);
  write(userId, { ...db, sessions: db.sessions.filter(row => row.id !== sessionId) });
}

export function resetLocalWorkouts(userId: string): WorkoutSnapshot {
  const seeded = buildDemoWorkouts(userId);
  return writeLocalWorkoutSnapshot(userId, seeded);
}
