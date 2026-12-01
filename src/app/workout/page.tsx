'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/providers';
import AppShell from '@/components/layouts/AppShell';
import {
  EXERCISES, MUSCLE_GROUPS, exerciseById,
  type Exercise, type MuscleGroupId,
} from '@/lib/workouts/catalog';
import {
  CompareModal, ExerciseLibraryModal, ExerciseLogCard, FinishModal, RoutineBuilderModal,
  RoutineCard, RoutinePickerModal, type LibraryTarget, type RoutineDraft,
} from './components';
import {
  deleteRoutine, deleteSession, getWorkoutSnapshot, saveRoutine, saveSession,
  syncLocalWorkouts, type WorkoutStorage,
} from './data';
import { useDialogs } from '@/components/ui/DialogProvider';
import { burstConfetti } from '@/components/ui/Confetti';
import {
  SET_TARGET_MAX, SET_TARGET_MIN, addDays, allTimeBests, completedSetCount, convertLoad, dateKey,
  detectPRs, formatDateFull, formatDateShort, formatDuration, formatDurationShort,
  formatNumber, formatTimeOfDay, formatWeight, levelFromXP, makeRoutineExercise, makeSession,
  makeSessionExercise, makeSet, previousSetsFor, routineFromSession, sessionMuscleGroups, sessionReps,
  sessionTonnage, sessionVolumeForExercise, sessionXP, totalSets, totalXP, uid, volumeByMuscleGroup,
  workingSetCount, type Routine, type SessionExercise, type Unit, type WorkoutSession, type WorkoutSet,
} from './types';
import {
  IconBolt, IconCheck, IconChevron, IconClock, IconDumbbell, IconEdit, IconHistory, IconInfo,
  IconPlay, IconPlus, IconShield, IconStack, IconTimer, IconTrophy,
} from './icons';
import styles from './page.module.css';

const WEEK_TARGET = 5;
const HUD_GROUPS: MuscleGroupId[] = ['chest', 'back', 'shoulders', 'quads', 'hamstrings', 'arms'];

/* ════════════════════════════════════════════════════════════════════════
   DRAFT / SESSION HELPERS
   ════════════════════════════════════════════════════════════════════════ */

function blankDraft(): RoutineDraft {
  return {
    id: null,
    name: '',
    description: '',
    tag: 'CUSTOM BLOCK',
    ordering: 0,
    created_at: null,
    exercises: [],
  };
}

function draftFromRoutine(routine: Routine): RoutineDraft {
  return {
    id: routine.id,
    name: routine.name,
    description: routine.description ?? '',
    tag: routine.tag,
    ordering: routine.ordering,
    created_at: routine.created_at,
    exercises: routine.exercises.map(row => ({ ...row })),
  };
}

function draftFromSession(session: WorkoutSession): RoutineDraft {
  const routine = routineFromSession(session, session.user_id, session.name);
  return {
    ...draftFromRoutine(routine),
    id: null,
    ordering: 0,
    created_at: null,
  };
}

function newSessionExercise(
  exercise: Exercise,
  ordering: number,
  unit: Unit,
  history: WorkoutSession[],
  startedAt: string,
  targets: [number, number, number] = [3, 8, 12],
): SessionExercise {
  const [targetSets, min, max] = targets;
  const previous = previousSetsFor(exercise.id, history, startedAt);
  const sets = Array.from({ length: targetSets }, (_, index) => {
    const prev = previous?.sets[index] ?? previous?.sets[previous.sets.length - 1];
    return makeSet(exercise.id, index + 1, unit, {
      load: prev?.load ?? null,
      reps: prev?.reps ?? null,
    });
  });
  return makeSessionExercise(exercise.id, ordering, {
    target_sets: targetSets,
    target_reps_min: min,
    target_reps_max: max,
    sets,
  });
}

function sessionFromRoutine(routine: Routine, userId: string, history: WorkoutSession[]): WorkoutSession {
  const session = makeSession(userId, routine.name, 'kg', { routine_id: routine.id });
  const startedAt = session.start_time;
  session.exercises = [...routine.exercises]
    .sort((a, b) => a.ordering - b.ordering)
    .map((row, index) => {
      const exercise = exerciseById(row.exercise_id);
      if (!exercise) {
        return makeSessionExercise(row.exercise_id, index, {
          target_sets: row.target_sets,
          target_reps_min: row.target_reps_min,
          target_reps_max: row.target_reps_max,
          notes: row.notes,
        });
      }
      const built = newSessionExercise(
        exercise, index, 'kg', history, startedAt,
        [row.target_sets, row.target_reps_min, row.target_reps_max],
      );
      return { ...built, notes: row.notes };
    });
  return session;
}

function sortRoutines(routines: Routine[]): Routine[] {
  return [...routines].sort((a, b) => a.ordering - b.ordering || a.name.localeCompare(b.name));
}

/* ════════════════════════════════════════════════════════════════════════
   PAGE
   ════════════════════════════════════════════════════════════════════════ */

export default function WorkoutPage() {
  const router = useRouter();
  const { session: authSession, loading: authLoading, isDemo } = useAuth();
  const { confirm } = useDialogs();
  const userId = authSession?.user.id ?? '';

  const [routines, setRoutines] = useState<Routine[]>([]);
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [storage, setStorage] = useState<WorkoutStorage>(isDemo ? 'demo' : 'cloud');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [activeRowId, setActiveRowId] = useState<string | null>(null);
  const [restSeconds, setRestSeconds] = useState(90);
  const [restRunning, setRestRunning] = useState(false);
  const [lastFinished, setLastFinished] = useState<WorkoutSession | null>(null);

  const [library, setLibrary] = useState<LibraryTarget | null>(null);
  const [routineModal, setRoutineModal] = useState<{ editing: boolean; draft: RoutineDraft } | null>(null);
  const [routineSaving, setRoutineSaving] = useState(false);
  const [routineError, setRoutineError] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [compareExerciseId, setCompareExerciseId] = useState<string | null>(null);
  const [finishOpen, setFinishOpen] = useState(false);
  const [finishSaving, setFinishSaving] = useState(false);
  const [showAllRoutines, setShowAllRoutines] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [expandedHistory, setExpandedHistory] = useState<string | null>(null);

  const sessionRef = useRef<HTMLElement | null>(null);
  const syncWarningRef = useRef(false);
  const suspendAutosaveRef = useRef(false);

  /* ── Auth guard + load ──────────────────────────────────────────────── */

  useEffect(() => {
    if (!authLoading && !authSession) router.push('/auth/login');
  }, [authLoading, authSession, router]);

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError('');
    try {
      const snapshot = await getWorkoutSnapshot(userId);
      setRoutines(sortRoutines(snapshot.routines));
      setSessions(snapshot.sessions);
      setStorage(snapshot.storage);
      const active = snapshot.sessions.find(row => row.status === 'active');
      const focusRow = active?.exercises.find(row => row.sets.some(set => !set.completed))
        ?? active?.exercises[0];
      setActiveRowId(focusRow?.id ?? null);
    } catch {
      setError('Could not load your workout data. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (authSession) void load();
  }, [authSession, load]);

  async function retryCloudSync() {
    if (!userId) return;
    setSyncing(true);
    try {
      const result = await syncLocalWorkouts(userId);
      await load();
      if (result.failed > 0) {
        setToast({
          type: 'error',
          message: `${result.failed} ${result.failed === 1 ? 'item is' : 'items are'} still saved on this device. Retrying continues in the background.`,
        });
      } else if (result.routines + result.sessions > 0) {
        setToast({
          type: 'success',
          message: `Synced ${result.routines} routine${result.routines === 1 ? '' : 's'} and ${result.sessions} session${result.sessions === 1 ? '' : 's'} to the cloud.`,
        });
      } else {
        setToast({ type: 'success', message: 'Everything is synced.' });
      }
    } catch {
      setToast({ type: 'error', message: 'Sync could not complete. Your data is safe on this device.' });
    } finally {
      setSyncing(false);
    }
  }

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3600);
    return () => clearTimeout(timer);
  }, [toast]);

  /* ── Derived state ──────────────────────────────────────────────────── */

  const history = useMemo(
    () => sessions
      .filter(row => row.status === 'completed')
      .sort((a, b) => new Date(b.start_time).getTime() - new Date(a.start_time).getTime()),
    [sessions],
  );

  const activeSession = useMemo(
    () => sessions
      .filter(row => row.status === 'active')
      .sort((a, b) => new Date(b.start_time).getTime() - new Date(a.start_time).getTime())[0] ?? null,
    [sessions],
  );

  const activePrs = useMemo(
    () => (activeSession ? detectPRs(activeSession, history) : []),
    [activeSession, history],
  );
  const prsByExercise = useMemo(
    () => new Map(activePrs.map(pr => [pr.exercise_id, pr])),
    [activePrs],
  );

  const finishedPrs = useMemo(
    () => (lastFinished ? detectPRs(lastFinished, history) : []),
    [lastFinished, history],
  );

  const lastFinishedXP = lastFinished ? sessionXP(lastFinished) : 0;

  const weekStart = addDays(dateKey(new Date()), -6);
  const previousStart = addDays(dateKey(new Date()), -13);
  const previousEnd = addDays(dateKey(new Date()), -7);

  const recent = useMemo(
    () => history.filter(row => dateKey(row.start_time) >= weekStart),
    [history, weekStart],
  );
  const weekDayBars = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, index) => addDays(dateKey(new Date()), -(6 - index)));
    const values = days.map(key => history
      .filter(row => dateKey(row.start_time) === key)
      .reduce((sum, row) => sum + sessionTonnage(row), 0));
    const max = Math.max(1, ...values);
    return days.map((key, index) => ({
      key,
      tonnage: values[index],
      pct: Math.round((values[index] / max) * 100),
    }));
  }, [history]);
  const previousWeek = useMemo(
    () => history.filter(row => {
      const key = dateKey(row.start_time);
      return key >= previousStart && key <= previousEnd;
    }),
    [history, previousStart, previousEnd],
  );

  const weeklyWorkouts = recent.length;
  const weeklySets = recent.reduce((sum, row) => sum + workingSetCount(row), 0);
  const weeklyReps = recent.reduce((sum, row) => sum + sessionReps(row), 0);
  const weeklyTonnage = recent.reduce((sum, row) => sum + sessionTonnage(row), 0);
  const previousTonnage = previousWeek.reduce((sum, row) => sum + sessionTonnage(row), 0);
  const tonnageDelta = previousTonnage > 0
    ? Math.round(((weeklyTonnage - previousTonnage) / previousTonnage) * 1000) / 10
    : null;
  const weeklyXP = recent.reduce((sum, row) => sum + sessionXP(row), 0);
  const lifetimeXP = totalXP(history) + (activeSession ? sessionXP(activeSession) : 0);
  const level = levelFromXP(lifetimeXP);
  const allBests = useMemo(() => allTimeBests(history), [history]);
  const weeklyPct = Math.min(100, Math.round((weeklyWorkouts / WEEK_TARGET) * 100));

  const activeGroups = activeSession ? sessionMuscleGroups(activeSession) : [];
  const hudSession = activeSession ?? history[0] ?? null;
  const hudVolume = useMemo(() => volumeByMuscleGroup(hudSession), [hudSession]);
  const activeSets = activeSession ? totalSets(activeSession) : 0;
  const activeCompleted = activeSession ? completedSetCount(activeSession) : 0;
  const activeTonnage = activeSession ? sessionTonnage(activeSession) : 0;
  const activeXP = activeSession ? sessionXP(activeSession) : 0;
  const canFinish = activeCompleted > 0;
  const elapsed = activeSession
    ? Math.max(0, Math.floor((now - new Date(activeSession.start_time).getTime()) / 1000))
    : 0;

  const historyPrCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of history) map.set(row.id, detectPRs(row, history).length);
    return map;
  }, [history]);

  const visibleRoutines = showAllRoutines ? routines : routines.slice(0, 6);
  const visibleHistory = showAllHistory ? history : history.slice(0, 3);

  /* ── Clock + rest timer ─────────────────────────────────────────────── */

  useEffect(() => {
    if (!activeSession) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [activeSession?.id]);

  useEffect(() => {
    if (activeSession) return;
    setRestRunning(false);
    setRestSeconds(90);
  }, [activeSession?.id, activeSession]);

  useEffect(() => {
    if (!restRunning) return;
    const timer = setInterval(() => {
      setRestSeconds(value => Math.max(0, value - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [restRunning]);

  useEffect(() => {
    if (restRunning && restSeconds === 0) {
      setRestRunning(false);
      setToast({ type: 'success', message: 'Rest complete — next set ready.' });
    }
  }, [restRunning, restSeconds]);

  /* ── Autosave the live session (debounced) ──────────────────────────── */

  useEffect(() => {
    if (loading || !activeSession || !userId || suspendAutosaveRef.current) return;
    const timer = setTimeout(async () => {
      if (suspendAutosaveRef.current) return;
      const result = await saveSession(userId, activeSession);
      setStorage(prev => (prev === result.storage ? prev : result.storage));
      if (result.storage === 'local' && !syncWarningRef.current) {
        syncWarningRef.current = true;
        setToast({ type: 'error', message: 'Keeping this session on your device until cloud sync succeeds.' });
      }
    }, 700);
    return () => clearTimeout(timer);
  }, [activeSession, loading, userId]);

  /* ── Session mutations ──────────────────────────────────────────────── */

  function updateSession(updater: (session: WorkoutSession) => WorkoutSession) {
    setSessions(prev => prev.map(row => {
      if (row.status !== 'active') return row;
      const next = updater(row);
      return { ...next, updated_at: new Date().toISOString() };
    }));
  }

  function updateSet(rowId: string, setId: string, patch: Partial<WorkoutSet>) {
    updateSession(session => ({
      ...session,
      exercises: session.exercises.map(row => row.id === rowId
        ? { ...row, sets: row.sets.map(set => set.id === setId ? { ...set, ...patch } : set) }
        : row),
    }));
  }

  function toggleSet(rowId: string, setId: string) {
    const row = activeSession?.exercises.find(exercise => exercise.id === rowId);
    const set = row?.sets.find(exerciseSet => exerciseSet.id === setId);
    if (!row || !set) return;
    const nextCompleted = !set.completed;
    if (nextCompleted && set.reps == null) {
      setToast({ type: 'error', message: 'Enter reps before logging the set.' });
      return;
    }
    updateSet(rowId, setId, { completed: nextCompleted });
    setActiveRowId(rowId);
    if (nextCompleted) {
      setRestSeconds(90);
      setRestRunning(true);
    }
  }

  function addSet(rowId: string) {
    if (!activeSession) return;
    const row = activeSession.exercises.find(exercise => exercise.id === rowId);
    if (!row) return;
    const last = row.sets[row.sets.length - 1];
    const next = makeSet(row.exercise_id, row.sets.length + 1, activeSession.unit, {
      load: last?.load ?? null,
      reps: last?.reps ?? null,
      completed: false,
    });
    updateSession(session => ({
      ...session,
      exercises: session.exercises.map(exercise => exercise.id === rowId
        ? { ...exercise, sets: [...exercise.sets, next] }
        : exercise),
    }));
    setActiveRowId(rowId);
  }

  function removeSet(rowId: string, setId: string) {
    updateSession(session => ({
      ...session,
      exercises: session.exercises.map(exercise => exercise.id === rowId
        ? {
            ...exercise,
            sets: exercise.sets
              .filter(set => set.id !== setId)
              .map((set, index) => ({ ...set, set_number: index + 1 })),
          }
        : exercise),
    }));
  }

  async function removeExercise(rowId: string) {
    const row = activeSession?.exercises.find(exercise => exercise.id === rowId);
    if (!row) return;
    const name = exerciseById(row.exercise_id)?.name ?? 'this exercise';
    const logged = row.sets.filter(set => set.completed).length;
    if (logged > 0) {
      const confirmed = await confirm({
        title: `Remove ${name}?`,
        message: `${logged} logged ${logged === 1 ? 'set' : 'sets'} will be dropped from this session.`,
        confirmLabel: 'Remove exercise',
        tone: 'danger',
      });
      if (!confirmed) return;
    }
    updateSession(session => ({
      ...session,
      exercises: session.exercises
        .filter(exercise => exercise.id !== rowId)
        .map((exercise, index) => ({ ...exercise, ordering: index })),
    }));
    setActiveRowId(prev => (prev === rowId ? null : prev));
    setToast({ type: 'success', message: `${name} removed from the session.` });
  }

  function updateSessionNotes(notes: string) {
    updateSession(session => ({ ...session, notes: notes || null }));
  }

  function switchUnit(unit: Unit) {
    if (!activeSession || activeSession.unit === unit) return;
    const from = activeSession.unit;
    updateSession(session => ({
      ...session,
      unit,
      exercises: session.exercises.map(row => ({
        ...row,
        sets: row.sets.map(set => ({
          ...set,
          unit,
          load: set.load == null ? null : convertLoad(set.load, from, unit),
        })),
      })),
    }));
    setToast({ type: 'success', message: `Weights switched to ${unit.toUpperCase()}.` });
  }

  /* ── Start / finish / discard ───────────────────────────────────────── */

  function guardActive(): boolean {
    if (!activeSession) return true;
    setToast({ type: 'error', message: 'Finish or discard the live session before starting another.' });
    sessionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return false;
  }

  async function startSession(next: WorkoutSession, message: string) {
    setSessions(prev => [next, ...prev]);
    setActiveRowId(next.exercises[0]?.id ?? null);
    setRestSeconds(90);
    setRestRunning(false);
    setLastFinished(null);
    setPickerOpen(false);
    const result = await saveSession(userId, next);
    setStorage(prev => (prev === result.storage ? prev : result.storage));
    setToast({ type: 'success', message });
    setTimeout(() => sessionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }

  function startEmpty() {
    if (!guardActive() || !userId) return;
    const session = makeSession(userId, 'Custom workout', 'kg');
    void startSession(session, 'Empty workout started — add your first movement.');
    setLibrary({ mode: 'session' });
  }

  function startFromRoutine(routine: Routine) {
    if (!guardActive() || !userId) return;
    const session = sessionFromRoutine(routine, userId, history);
    void startSession(session, `${routine.name} started · ${totalSets(session)} sets ready.`);
  }

  function addExerciseToSession(exercise: Exercise) {
    if (!userId) return;
    if (!activeSession) {
      const row = newSessionExercise(exercise, 0, 'kg', history, new Date().toISOString());
      const session = makeSession(userId, 'Custom workout', 'kg', { exercises: [row] });
      setActiveRowId(row.id);
      void startSession(session, `${exercise.name} added · workout started.`);
      setLibrary(null);
      return;
    }

    const existing = activeSession.exercises.find(row => row.exercise_id === exercise.id);
    if (existing) {
      setActiveRowId(existing.id);
      setToast({ type: 'error', message: `${exercise.name} is already in this session.` });
      setLibrary(null);
      return;
    }

    const row = newSessionExercise(
      exercise, activeSession.exercises.length, activeSession.unit, history, activeSession.start_time,
    );
    updateSession(session => ({ ...session, exercises: [...session.exercises, row] }));
    setActiveRowId(row.id);
    setToast({ type: 'success', message: `${exercise.name} added.` });
    setLibrary(null);
  }

  function replaceExercise(rowId: string, exercise: Exercise) {
    const row = activeSession?.exercises.find(exerciseRow => exerciseRow.id === rowId);
    if (!row) return;
    const oldName = exerciseById(row.exercise_id)?.name ?? 'Exercise';
    updateSession(session => ({
      ...session,
      exercises: session.exercises.map(exerciseRow => exerciseRow.id === rowId
        ? {
            ...exerciseRow,
            exercise_id: exercise.id,
            sets: exerciseRow.sets.map(set => ({ ...set, exercise_id: exercise.id })),
          }
        : exerciseRow),
    }));
    setActiveRowId(rowId);
    setToast({ type: 'success', message: `${oldName} substituted with ${exercise.name}.` });
    setLibrary(null);
  }

  function handleLibraryPick(exercise: Exercise) {
    if (!library) return;
    if (library.mode === 'routine') {
      if (routineModal) {
        setRoutineModal({
          ...routineModal,
          draft: {
            ...routineModal.draft,
            exercises: [
              ...routineModal.draft.exercises,
              makeRoutineExercise(exercise.id, routineModal.draft.exercises.length, {
                target_sets: 3, target_reps_min: 8, target_reps_max: 12,
              }),
            ],
          },
        });
      }
      setLibrary(null);
      return;
    }
    if (library.mode === 'replace' && library.rowId) {
      replaceExercise(library.rowId, exercise);
      return;
    }
    addExerciseToSession(exercise);
  }

  async function finishSession() {
    if (!activeSession) return;
    if (completedSetCount(activeSession) === 0) {
      setToast({ type: 'error', message: 'Log at least one set before finishing the session.' });
      return;
    }
    const ended = new Date();
    const startedAt = new Date(activeSession.start_time).getTime();
    const finished: WorkoutSession = {
      ...activeSession,
      status: 'completed',
      end_time: ended.toISOString(),
      duration_seconds: Math.max(1, Math.floor((ended.getTime() - startedAt) / 1000)),
      updated_at: ended.toISOString(),
    };
    setFinishSaving(true);
    suspendAutosaveRef.current = true;
    const result = await saveSession(userId, finished);
    suspendAutosaveRef.current = false;
    setFinishSaving(false);
    setSessions(prev => prev.map(row => row.id === finished.id ? finished : row));
    setStorage(prev => (prev === result.storage ? prev : result.storage));
    setLastFinished(finished);
    setFinishOpen(false);
    setRestRunning(false);
    setRestSeconds(90);
    setActiveRowId(null);
    const prs = detectPRs(finished, history);
    burstConfetti('large');
    setToast({
      type: 'success',
      message: `${finished.name} saved · +${sessionXP(finished)} XP${prs.length ? ` · ${prs.length} PR${prs.length === 1 ? '' : 's'}` : ''}.`,
    });
  }

  async function discardSession() {
    if (!activeSession) return;
    const confirmed = await confirm({
      title: 'Discard live session?',
      message: `“${activeSession.name}” will be removed. Completed history is not affected.`,
      confirmLabel: 'Discard session',
      tone: 'danger',
    });
    if (!confirmed) return;
    suspendAutosaveRef.current = true;
    await deleteSession(userId, activeSession.id);
    suspendAutosaveRef.current = false;
    setSessions(prev => prev.filter(row => row.id !== activeSession.id));
    setLastFinished(null);
    setActiveRowId(null);
    setRestRunning(false);
    setToast({ type: 'success', message: 'Live session discarded — nothing was added to history.' });
  }

  /* ── Routine mutations ─────────────────────────────────────────────── */

  function openCreateRoutine(): RoutineDraft {
    const draft = blankDraft();
    draft.ordering = routines.length;
    setRoutineError('');
    setRoutineModal({ editing: false, draft });
    return draft;
  }

  function openEditRoutine(routine: Routine) {
    setRoutineError('');
    setRoutineModal({ editing: true, draft: draftFromRoutine(routine) });
  }

  function openTemplateFromSession() {
    if (!activeSession) return;
    setRoutineError('');
    setRoutineModal({ editing: false, draft: draftFromSession(activeSession) });
  }

  function updateRoutineDraft(draft: RoutineDraft) {
    setRoutineModal(prev => (prev ? { ...prev, draft } : prev));
  }

  async function submitRoutine() {
    if (!routineModal || !userId) return;
    const { draft, editing } = routineModal;
    const name = draft.name.trim();

    if (name.length < 2) {
      setRoutineError('Give the routine a name (at least 2 characters).');
      return;
    }
    if (draft.exercises.length === 0) {
      setRoutineError('Add at least one exercise before saving.');
      return;
    }
    if (draft.exercises.some(row => row.target_reps_min > row.target_reps_max)) {
      setRoutineError('Rep ranges need the minimum to be less than or equal to the maximum.');
      return;
    }

    const stamp = new Date().toISOString();
    const routine: Routine = {
      id: draft.id ?? uid(),
      user_id: userId,
      name,
      description: draft.description.trim() || null,
      tag: draft.tag,
      ordering: draft.ordering,
      created_at: draft.created_at ?? stamp,
      updated_at: stamp,
      exercises: draft.exercises.map((row, index) => ({ ...row, ordering: index })),
    };

    setRoutineSaving(true);
    setRoutineError('');
    const result = await saveRoutine(userId, routine);
    setRoutineSaving(false);
    setStorage(prev => (prev === result.storage ? prev : result.storage));
    setRoutines(prev => sortRoutines([...prev.filter(row => row.id !== routine.id), routine]));
    if (!editing) setShowAllRoutines(true);
    setRoutineModal(null);
    setToast({
      type: 'success',
      message: result.storage === 'local'
        ? `${name} saved on this device — it will upload when sync succeeds.`
        : editing ? `${name} updated.` : `${name} created.`,
    });
  }

  async function removeRoutine(routine: Routine) {
    const confirmed = await confirm({
      title: 'Delete routine?',
      message: `“${routine.name}” is removed. Sessions already logged with it stay in your history.`,
      confirmLabel: 'Delete routine',
      tone: 'danger',
    });
    if (!confirmed) return;
    const ok = await deleteRoutine(userId, routine.id);
    setRoutines(prev => prev.filter(row => row.id !== routine.id));
    if (!ok) setStorage('local');
    setToast({ type: 'success', message: `${routine.name} deleted.` });
  }

  /* ── Render ────────────────────────────────────────────────────────── */

  if (authLoading) return null;
  if (!authSession) return null;

  const restPct = Math.min(100, Math.round((restSeconds / 90) * 100));

  return (
    <AppShell>
      <div className={styles.page}>
        {/* Header */}
        <header className={styles.pageHeader}>
          <div className={styles.headerCopy}>
            <div className={styles.eyebrowRow}>
              <span className={styles.eyebrowRed}><IconDumbbell /> Muscle vector // strength &amp; hypertrophy protocols</span>
              <span className={styles.eyebrowGreen}>
                <IconCheck /> {storage === 'local' ? 'Device store active' : 'Sync state verified'}
              </span>
            </div>
            <h1 className={styles.pageTitle}>Workout command &amp;<br />progressive overload</h1>
            <p className={styles.pageSubtitle}>
              Plan and run sessions, log every set, and track raw tonnage across the muscle attribute.
              Tonnage, XP and PRs are calculated from your records.
            </p>
          </div>
          <div className={styles.headerActions}>
            <button type="button" className={styles.actionPrimary} onClick={startEmpty}>
              <IconPlus /> Start empty workout
            </button>
            <button type="button" className="btn-secondary" onClick={() => setPickerOpen(true)}>
              <IconPlay /> Start from routine
            </button>
            <button type="button" className="btn-secondary" onClick={() => setLibrary({ mode: 'browse' })}>
              <IconDumbbell /> Exercise library ({EXERCISES.length})
            </button>
            <button type="button" className="btn-secondary" onClick={() => openCreateRoutine()}>
              <IconEdit /> Create routine
            </button>
          </div>
        </header>

        {error && (
          <div className={styles.errorState} role="alert">
            <span>{error}</span>
            <button type="button" className="btn-secondary" onClick={() => void load()}>Retry</button>
          </div>
        )}

        {storage === 'local' && !isDemo && (
          <div className={styles.localNotice} role="status">
            <IconInfo />
            <span>
              Routines and sessions are saved on this device and will move to the cloud automatically
              as soon as sync succeeds.
              {routines.length > 0 && ` ${routines.length} routine${routines.length === 1 ? '' : 's'} pending upload.`}
            </span>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void retryCloudSync()}
              disabled={syncing}
            >
              {syncing ? 'Syncing…' : 'Retry sync'}
            </button>
          </div>
        )}

        {/* KPI row */}
        <section className={styles.kpis} aria-label="Workout summary">
          <article className={styles.kpi}>
            <div className={styles.kpiTop}>
              <span className={styles.kpiLabel}>Weekly workouts</span>
              <span className={weeklyWorkouts >= WEEK_TARGET ? styles.tagGreen : styles.tagSoft}>
                {weeklyWorkouts >= WEEK_TARGET ? 'Target hit' : `${Math.max(0, WEEK_TARGET - weeklyWorkouts)} to go`}
              </span>
            </div>
            <div className={styles.kpiValueRow}>
              <span className={`${styles.kpiValue} display-kpi`}>{weeklyWorkouts}</span>
              <span className={styles.kpiDivider}>/</span>
              <span className={styles.kpiTotal}>{WEEK_TARGET}</span>
              <span className={styles.kpiUnit}>sessions</span>
            </div>
            <div className={styles.kpiTrack} role="progressbar" aria-valuenow={weeklyPct} aria-valuemin={0} aria-valuemax={100} aria-label={`${weeklyWorkouts} of ${WEEK_TARGET} weekly sessions`}>
              <span className={styles.kpiFillRed} style={{ width: `${weeklyPct}%` }} />
            </div>
            <div className={styles.kpiFoot}>
              <span>{weeklyPct}% target adherence</span>
              <span className={styles.kpiFootAccent}>Last 7 days</span>
            </div>
          </article>

          <article className={styles.kpi}>
            <div className={styles.kpiTop}>
              <span className={styles.kpiLabel}>Training tonnage</span>
              {tonnageDelta != null && (
                <span className={`${styles.tagGreen} ${tonnageDelta < 0 ? styles.tagWarn : ''}`}>
                  {tonnageDelta >= 0 ? '▲' : '▼'} {Math.abs(tonnageDelta)}%
                </span>
              )}
            </div>
            <div className={styles.kpiValueRow}>
              <span className={`${styles.kpiValue} display-kpi`}>{formatNumber(weeklyTonnage)}</span>
              <span className={styles.kpiUnitLarge}>{history[0]?.unit.toUpperCase() ?? 'KG'}</span>
            </div>
            <div className={styles.kpiFoot}>
              <span>Completed sets × load × reps</span>
              <span className={styles.kpiFootAccent}>{tonnageDelta == null ? 'no prior week' : 'vs prior 7 days'}</span>
            </div>
            <div
              className={styles.tonnageBars}
              role="img"
              aria-label={`Daily tonnage over the last seven days: ${weekDayBars.map(day => `${formatDateShort(day.key)} ${formatNumber(day.tonnage)} ${history[0]?.unit ?? 'kg'}`).join(', ')}`}
            >
              {weekDayBars.map(day => (
                <span
                  key={day.key}
                  className={`${styles.tonnageBar} ${day.tonnage === 0 ? styles.tonnageBarEmpty : ''}`}
                  style={{ height: `${Math.max(4, day.pct)}%` }}
                  title={`${formatDateShort(day.key)}: ${formatNumber(day.tonnage)} ${history[0]?.unit ?? 'kg'}`}
                />
              ))}
            </div>
          </article>

          <article className={styles.kpi}>
            <div className={styles.kpiTop}>
              <span className={styles.kpiLabel}>Sets &amp; reps telemetry</span>
              <span className={styles.tagNeutral}>{recent.length} {recent.length === 1 ? 'session' : 'sessions'}</span>
            </div>
            <div className={styles.kpiSplit}>
              <div>
                <span className={`${styles.kpiValue} display-kpi`}>{formatNumber(weeklySets)}</span>
                <span className={styles.kpiUnit}>sets</span>
              </div>
              <span className={styles.kpiDot} aria-hidden />
              <div>
                <span className={`${styles.kpiValue} display-kpi`}>{formatNumber(weeklyReps)}</span>
                <span className={styles.kpiUnit}>reps</span>
              </div>
            </div>
            <div className={styles.kpiFoot}>
              <span>Completed working sets</span>
              <span className={styles.kpiFootAccent}>last 7 days</span>
            </div>
          </article>

          <article className={styles.kpi}>
            <div className={styles.kpiTop}>
              <span className={styles.kpiLabel}>Muscle attribute yield</span>
              <span className={styles.levelChip}>Lv {level.level} <span>→</span> {level.level + 1}</span>
            </div>
            <div className={styles.kpiValueRow}>
              <span className={`${styles.kpiValue} ${styles.kpiValueXP} display-kpi`}>+{formatNumber(weeklyXP)}</span>
              <span className={styles.kpiUnitLarge}>XP</span>
            </div>
            <div className={styles.levelTrack} role="progressbar" aria-valuenow={level.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Level ${level.level}, ${level.pct}% to next level`}>
              <span className={styles.levelFill} style={{ width: `${level.pct}%` }} />
            </div>
            <div className={styles.kpiFoot}>
              <span>{formatNumber(level.into)} / {formatNumber(level.needed)} XP to LV {level.level + 1}</span>
              <span className={styles.kpiFootAccent}>{formatNumber(lifetimeXP)} lifetime</span>
            </div>
          </article>
        </section>

        {/* Session */}
        {loading ? (
          <section className={styles.sessionPanel} aria-label="Loading session">
            <div className={styles.skeletonHeader} />
            <div className={styles.skeletonMetricStrip} />
            <div className={styles.skeletonList}>
              {[1, 2, 3].map(n => <span key={n} className={styles.skeletonRow} />)}
            </div>
          </section>
        ) : activeSession ? (
          <section className={styles.sessionPanel} ref={sessionRef} aria-label="Live session">
            <header className={styles.sessionHeader}>
              <div className={styles.sessionTitleRow}>
                <span className={styles.liveChip}><span className={styles.liveChipDot} aria-hidden /> Live session in progress</span>
                <input
                  className={styles.sessionTitleInput}
                  value={activeSession.name}
                  onChange={event => {
                    const value = event.target.value;
                    updateSession(session => ({ ...session, name: value }));
                  }}
                  onBlur={() => {
                    if (!activeSession.name.trim()) {
                      updateSession(session => ({ ...session, name: 'Custom workout' }));
                    }
                  }}
                  maxLength={60}
                  aria-label="Session name"
                  style={{ width: `${Math.min(42, Math.max(12, activeSession.name.length + 2))}ch` }}
                />
                <span className={styles.dateChip}>{formatDateFull(activeSession.start_time)}</span>
                <span className={styles.sessionMuscles}>
                  {activeGroups.map(group => {
                    const def = MUSCLE_GROUPS.find(item => item.id === group);
                    return <span key={group} className={styles.muscleChip}>{def?.short ?? group}</span>;
                  })}
                </span>
              </div>
              <div className={styles.sessionHeaderActions}>
                <button type="button" className="btn-secondary" onClick={() => setLibrary({ mode: 'session' })}>
                  <IconPlus /> Add exercise
                </button>
                <button type="button" className={styles.finishMini} onClick={() => setFinishOpen(true)}
                  disabled={!canFinish} title={canFinish ? undefined : 'Log at least one set first'}>
                  Finish
                </button>
              </div>
            </header>

            <div className={styles.sessionToolbar}>
              <div className={styles.restTimer}>
                <span className={styles.timerIcon}><IconTimer /></span>
                <div className={styles.timerCopy}>
                  <span className={styles.timerLabel}>Rest timer</span>
                  <strong>{formatDuration(restSeconds).replace(/^0/, '')}</strong>
                </div>
                <div className={styles.timerControls}>
                  <button type="button" onClick={() => setRestSeconds(value => Math.max(0, value - 15))} aria-label="Subtract 15 seconds">−15s</button>
                  <button type="button" onClick={() => setRestSeconds(value => Math.min(600, value + 30))} aria-label="Add 30 seconds">+30s</button>
                  <button type="button" className={styles.timerStrong} onClick={() => setRestRunning(value => !value)}>
                    {restRunning ? 'Pause' : 'Start'}
                  </button>
                  <button type="button" onClick={() => { setRestSeconds(0); setRestRunning(false); }}>Skip</button>
                </div>
                <span className={styles.timerTrack} aria-hidden>
                  <span style={{ width: `${restPct}%` }} />
                </span>
              </div>

              <div className={styles.toolbarRight}>
                <span className={styles.autosaveNote}>
                  <IconCheck /> {storage === 'cloud' ? 'Autosaved to cloud' : storage === 'demo' ? 'Autosaved locally · demo' : 'Autosaved on this device'}
                </span>
                <div className={styles.unitToggle} role="group" aria-label="Weight unit">
                  <button type="button" className={activeSession.unit === 'kg' ? styles.unitActive : ''} onClick={() => switchUnit('kg')} aria-pressed={activeSession.unit === 'kg'}>KG</button>
                  <button type="button" className={activeSession.unit === 'lb' ? styles.unitActive : ''} onClick={() => switchUnit('lb')} aria-pressed={activeSession.unit === 'lb'}>LB</button>
                </div>
              </div>
            </div>

            <div className={styles.sessionMetrics}>
              <div>
                <span>Elapsed time</span>
                <strong>{formatDuration(elapsed)}</strong>
              </div>
              <div>
                <span>Current session tonnage</span>
                <strong>{formatNumber(activeTonnage)} <small>{activeSession.unit.toUpperCase()}</small></strong>
              </div>
              <div>
                <span>Sets completed</span>
                <strong>{activeCompleted} / {activeSets}</strong>
              </div>
              <div>
                <span>Reputation yield</span>
                <strong className={styles.metricXp}>+{activeXP} <small>XP</small></strong>
              </div>
            </div>

            <div className={styles.exerciseList}>
              {activeSession.exercises.length === 0 ? (
                <div className={styles.emptySession}>
                  <span className={styles.emptyIcon}><IconDumbbell /></span>
                  <h3>Empty session</h3>
                  <p>Add the first movement from the {EXERCISES.length}-exercise library. Last session loads are prefilled.</p>
                  <button type="button" className="btn-primary" onClick={() => setLibrary({ mode: 'session' })}>
                    <IconPlus /> Add exercise
                  </button>
                </div>
              ) : activeSession.exercises.map((row, index) => (
                <ExerciseLogCard
                  key={row.id}
                  row={row}
                  index={index}
                  active={activeRowId === row.id}
                  unit={activeSession.unit}
                  history={history}
                  startedAt={activeSession.start_time}
                  pr={prsByExercise.get(row.exercise_id) ?? null}
                  onFocus={() => setActiveRowId(row.id)}
                  onUpdateSet={(setId, patch) => updateSet(row.id, setId, patch)}
                  onToggleSet={setId => toggleSet(row.id, setId)}
                  onAddSet={() => addSet(row.id)}
                  onRemoveSet={setId => removeSet(row.id, setId)}
                  onRemoveExercise={() => void removeExercise(row.id)}
                  onCompare={() => setCompareExerciseId(row.exercise_id)}
                  onSubstitute={() => setLibrary({ mode: 'replace', rowId: row.id, exerciseId: row.exercise_id })}
                />
              ))}
            </div>

            <div className={styles.sessionNotes}>
              <label>
                <span className={styles.detailLabel}><IconEdit /> Session intel &amp; recovery log</span>
                <textarea
                  value={activeSession.notes ?? ''}
                  onChange={event => updateSessionNotes(event.target.value)}
                  placeholder="What worked, what to change next session, recovery notes…"
                  rows={2}
                  aria-label="Session notes"
                />
              </label>
            </div>

            <footer className={styles.sessionFooter}>
              <button type="button" className="btn-secondary" onClick={openTemplateFromSession}>
                <IconStack /> Save as template
              </button>
              <button type="button" className={styles.discardBtn} onClick={() => void discardSession()}>
                Discard session
              </button>
              {!canFinish && (
                <span className={styles.finishHint}><IconInfo /> Log at least one set to finish.</span>
              )}
              <button type="button" className={styles.finishBtn} onClick={() => setFinishOpen(true)}
                disabled={!canFinish} title={canFinish ? undefined : 'Log at least one set first'}>
                <IconCheck /> Finish workout &amp; claim +{activeXP} muscle XP
              </button>
            </footer>
          </section>
        ) : lastFinished ? (
          <section className={styles.completePanel} aria-labelledby="complete-title">
            <div className={styles.completeMain}>
              <span className={styles.completeChip}><IconCheck /> Session complete</span>
              <h2 id="complete-title" className={styles.completeTitle}>{lastFinished.name}</h2>
              <p className={styles.completeCopy}>
                {workingSetCount(lastFinished)} working sets banked. The session is in your history; PRs and the
                muscle attribute updated from the records.
              </p>
              <div className={styles.completeStats}>
                <div><span>Duration</span><strong>{formatDuration(lastFinished.duration_seconds ?? 0)}</strong></div>
                <div><span>Tonnage</span><strong>{formatNumber(sessionTonnage(lastFinished))} <small>{lastFinished.unit}</small></strong></div>
                <div><span>XP</span><strong className={styles.completeXp}>+{lastFinishedXP}</strong></div>
                <div><span>PRs</span><strong>{finishedPrs.length}</strong></div>
              </div>
              {finishedPrs.length > 0 && (
                <div className={styles.completePrs}>
                  {finishedPrs.map(pr => (
                    <span key={`${pr.exercise_id}-${pr.kind}`} className={styles.prChip}>
                      <IconBolt /> {exerciseById(pr.exercise_id)?.name}: {pr.kind === 'weight'
                        ? `+${formatWeight(pr.value - pr.previous)} ${pr.unit}`
                        : `e1RM +${formatNumber(pr.value - pr.previous, 1)} ${pr.unit}`}
                    </span>
                  ))}
                </div>
              )}
              <div className={styles.completeActions}>
                <button type="button" className={styles.finishBtn} onClick={startEmpty}>
                  <IconPlus /> Start another workout
                </button>
                <button type="button" className="btn-secondary" onClick={() => setPickerOpen(true)}>
                  <IconPlay /> Start from routine
                </button>
                <button type="button" className={styles.linkBtn} onClick={() => setLastFinished(null)}>Dismiss</button>
              </div>
            </div>
            <aside className={styles.completeAside}>
              <span className={styles.railLabel}>Session snapshot</span>
              <ul>
                {lastFinished.exercises.map(row => (
                  <li key={row.id}>
                    <span>{exerciseById(row.exercise_id)?.name ?? 'Exercise'}</span>
                    <strong>{row.sets.filter(set => set.completed).length}/{row.sets.length} sets</strong>
                  </li>
                ))}
              </ul>
            </aside>
          </section>
        ) : (
          <section className={styles.idlePanel} aria-labelledby="idle-title">
            <div className={styles.idleIcon}><IconDumbbell /></div>
            <div className={styles.idleCopy}>
              <span className={styles.railLabel}>Ready state</span>
              <h2 id="idle-title">No live session</h2>
              <p>
                Start empty and build on the fly, or pick a saved routine. Every completed set writes tonnage,
                XP and a dated history record.
              </p>
              <div className={styles.idleActions}>
                <button type="button" className={styles.finishBtn} onClick={startEmpty}>
                  <IconPlus /> Start empty workout
                </button>
                <button type="button" className="btn-secondary" onClick={() => setPickerOpen(true)}>
                  <IconPlay /> Start from routine
                </button>
                <button type="button" className={styles.linkBtn} onClick={() => openCreateRoutine()}>Create routine</button>
              </div>
            </div>
            <div className={styles.idleAside}>
              <span className={styles.railLabel}>Last session</span>
              {history[0] ? (
                <>
                  <strong>{history[0].name}</strong>
                  <span>{formatDateFull(history[0].start_time)} · {formatDurationShort(history[0].duration_seconds ?? 0)}</span>
                  <span>{formatNumber(sessionTonnage(history[0]))} {history[0].unit} · {workingSetCount(history[0])} sets</span>
                </>
              ) : (
                <p>No completed sessions yet. The first one starts the ledger.</p>
              )}
            </div>
          </section>
        )}

        {/* Lower grid */}
        <div className={styles.lowerGrid}>
          <div className={styles.lowerMain}>
            <section className={styles.panel} aria-labelledby="routines-title">
              <header className={styles.panelHeader}>
                <div className={styles.panelTitleWrap}>
                  <span className={styles.panelIcon}><IconStack /></span>
                  <h2 id="routines-title" className={styles.panelTitle}>Saved routines &amp; templates</h2>
                  <span className={styles.countChip}>{routines.length} active {routines.length === 1 ? 'preset' : 'presets'}</span>
                </div>
                <button type="button" className={styles.linkBtn} onClick={() => openCreateRoutine()}>
                  <IconPlus /> New routine
                </button>
              </header>

              {loading ? (
                <div className={styles.routineGrid}>
                  {[1, 2, 3, 4].map(n => <span key={n} className={styles.skeletonCard} />)}
                </div>
              ) : routines.length === 0 ? (
                <div className={styles.panelEmpty}>
                  <span className={styles.emptyIcon}><IconStack /></span>
                  <h3>Build your first routine</h3>
                  <p>
                    Add movements from the {EXERCISES.length}-exercise library, set target sets and rep ranges,
                    then start it in one tap.
                  </p>
                  <div className={styles.emptyActions}>
                    <button type="button" className="btn-primary" onClick={() => openCreateRoutine()}>
                      <IconPlus /> Create routine
                    </button>
                    <button type="button" className="btn-secondary" onClick={startEmpty}>Start empty workout</button>
                  </div>
                </div>
              ) : (
                <>
                  <div className={styles.routineGrid}>
                    {visibleRoutines.map(routine => (
                      <RoutineCard
                        key={routine.id}
                        routine={routine}
                        onStart={() => startFromRoutine(routine)}
                        onEdit={() => openEditRoutine(routine)}
                        onDelete={() => void removeRoutine(routine)}
                      />
                    ))}
                  </div>
                  {routines.length > 6 && (
                    <footer className={styles.panelFoot}>
                      <span><IconInfo /> Showing {visibleRoutines.length} of {routines.length} routines</span>
                      <button type="button" className={styles.linkBtn} onClick={() => setShowAllRoutines(value => !value)}>
                        {showAllRoutines ? 'Show recent' : 'View all routines'}
                      </button>
                    </footer>
                  )}
                </>
              )}
            </section>

            <section className={styles.panel} aria-labelledby="history-title">
              <header className={styles.panelHeader}>
                <div className={styles.panelTitleWrap}>
                  <span className={styles.panelIcon}><IconHistory /></span>
                  <h2 id="history-title" className={styles.panelTitle}>Workout history &amp; PR ledger</h2>
                  <span className={styles.countChip}>{history.length} {history.length === 1 ? 'session' : 'sessions'}</span>
                </div>
                {history.length > 3 && (
                  <button type="button" className={styles.linkBtn} onClick={() => setShowAllHistory(value => !value)}>
                    {showAllHistory ? 'Show recent' : 'View full ledger'}
                  </button>
                )}
              </header>

              {loading ? (
                <div className={styles.skeletonList}>
                  {[1, 2, 3].map(n => <span key={n} className={styles.skeletonRow} />)}
                </div>
              ) : history.length === 0 ? (
                <div className={styles.panelEmpty}>
                  <span className={styles.emptyIcon}><IconHistory /></span>
                  <h3>No sessions on record</h3>
                  <p>Finish a workout and it lands here with duration, tonnage, sets and any PRs it produced.</p>
                </div>
              ) : (
                <ul className={styles.historyList}>
                  {visibleHistory.map(row => {
                    const prs = historyPrCounts.get(row.id) ?? 0;
                    const isOpen = expandedHistory === row.id;
                    const date = new Date(row.start_time);
                    return (
                      <li key={row.id} className={`${styles.historyItem} ${isOpen ? styles.historyItemOpen : ''}`}>
                        <button
                          type="button"
                          className={styles.historyRow}
                          onClick={() => setExpandedHistory(isOpen ? null : row.id)}
                          aria-expanded={isOpen}
                        >
                          <span className={styles.historyDate}>
                            <span>{date.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()}</span>
                            <strong>{String(date.getDate()).padStart(2, '0')}</strong>
                          </span>
                          <span className={styles.historyCopy}>
                            <span className={styles.historyTop}>
                              <strong>{row.name}</strong>
                              {prs > 0 && <span className={styles.prCount}>{prs} PR{prs === 1 ? '' : 's'} hit</span>}
                            </span>
                            <span className={styles.historyMeta}>
                              <span><IconClock /> {formatDurationShort(row.duration_seconds ?? 0)}</span>
                              <span><IconDumbbell /> {formatNumber(sessionTonnage(row))} {row.unit}</span>
                              <span><IconCheck /> {workingSetCount(row)} sets</span>
                              <span>{formatTimeOfDay(row.start_time)}</span>
                            </span>
                          </span>
                          <span className={styles.historyXp}>+{sessionXP(row)} XP</span>
                          <span className={styles.historyChevron}><IconChevron dir={isOpen ? 'up' : 'down'} /></span>
                        </button>
                        {isOpen && (
                          <div className={styles.historyDetail}>
                            {row.exercises.map(exercise => {
                              const name = exerciseById(exercise.exercise_id)?.name ?? 'Exercise';
                              const completed = exercise.sets.filter(set => set.completed).length;
                              return (
                                <div key={exercise.id} className={styles.historyExercise}>
                                  <span>{name}</span>
                                  <span>
                                    {completed}/{exercise.sets.length} sets · {formatNumber(sessionVolumeForExercise(row, exercise.exercise_id))} {row.unit}
                                  </span>
                                </div>
                              );
                            })}
                            {row.notes && <p className={styles.historyNotes}>{row.notes}</p>}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          <aside className={styles.rail} aria-label="Workout telemetry">
            <section className={styles.card} aria-labelledby="volume-hud-title">
              <div className={styles.cardHeader}>
                <span id="volume-hud-title" className={styles.railLabel}><IconDumbbell /> Volume recovery HUD</span>
                <span className={styles.targetChip}>Target: {SET_TARGET_MIN}–{SET_TARGET_MAX} sets</span>
              </div>
              <p className={styles.railHint}>
                {activeSession ? 'Completed working sets in the live session.' : hudSession ? 'Completed working sets in the last session.' : 'Start a session to populate the volume HUD.'}
              </p>
              <div className={styles.hudList}>
                {HUD_GROUPS.map(group => {
                  const def = MUSCLE_GROUPS.find(item => item.id === group);
                  const count = hudVolume[group] ?? 0;
                  const pct = Math.min(100, Math.round((count / SET_TARGET_MIN) * 100));
                  const tone = count >= SET_TARGET_MIN ? styles.hudGreen : count >= 7 ? styles.hudPurple : styles.hudRed;
                  return (
                    <div key={group} className={styles.hudRow}>
                      <div className={styles.hudRowTop}>
                        <span>{def?.label ?? group}</span>
                        <strong className={tone}>{count} / {SET_TARGET_MIN} sets <span>({pct}%)</span></strong>
                      </div>
                      <div className={styles.hudTrack}>
                        <span className={`${styles.hudFill} ${tone}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <footer className={styles.cardFoot}>
                <span><IconInfo /> Primary movers only · warm-ups excluded</span>
              </footer>
            </section>

            <section className={styles.card} aria-labelledby="pr-title">
              <div className={styles.cardHeader}>
                <span id="pr-title" className={styles.railLabel}><IconTrophy /> Hall of Fame (PRs)</span>
                <span className={styles.targetChip}>All-time bests</span>
              </div>
              {allBests.length === 0 ? (
                <p className={styles.railEmptyText}>No completed sets yet. Your first logged working set becomes the baseline.</p>
              ) : (
                <ul className={styles.prList}>
                  {allBests.slice(0, 3).map(best => (
                    <li key={best.exercise_id} className={styles.prItem}>
                      <div className={styles.prItemTop}>
                        <span>{best.name}</span>
                        <strong>{formatWeight(best.load)} <small>{best.unit}</small> × {best.reps}</strong>
                      </div>
                      <div className={styles.prItemFoot}>
                        <span>e1RM {formatNumber(best.e1rm, 1)} {best.unit}</span>
                        <span>{formatDateShort(best.date)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <footer className={styles.cardFoot}>
                <span><IconInfo /> Epley estimate · completed working sets</span>
              </footer>
            </section>

            <section className={styles.card} aria-labelledby="attribute-title">
              <div className={styles.cardHeader}>
                <span id="attribute-title" className={styles.railLabel}><IconShield /> Attribute spec: Muscle</span>
                <span className={styles.levelChip}>Lv {level.level}</span>
              </div>
              <div className={styles.attributeValue}>
                <strong>+{formatNumber(weeklyXP)}</strong>
                <span>XP this week</span>
              </div>
              <div className={styles.levelTrack} role="progressbar" aria-valuenow={level.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Level ${level.level} progress`}>
                <span className={styles.levelFill} style={{ width: `${level.pct}%` }} />
              </div>
              <div className={styles.attributeMeta}>
                <span>{formatNumber(level.into)} / {formatNumber(level.needed)} XP to LV {level.level + 1}</span>
                <span>{formatNumber(lifetimeXP)} lifetime</span>
              </div>
              <p className={styles.railHint}>
                10 XP per completed working set. Warm-ups and unlogged sets earn nothing.
              </p>
            </section>

            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <span className={styles.railLabel}><IconInfo /> How the numbers work</span>
                <span className={styles.targetChip}>Formulas</span>
              </div>
              <ol className={styles.rulesList}>
                <li><strong>Tonnage</strong> — Σ load × reps across completed sets in the session unit.</li>
                <li><strong>e1RM</strong> — load × (1 + reps ÷ 30), used only to compare sets.</li>
                <li><strong>PR</strong> — a completed set that beats every earlier e1RM for that movement.</li>
                <li><strong>XP</strong> — 10 per completed working set; warm-ups are excluded.</li>
              </ol>
              {isDemo && (
                <footer className={styles.cardFoot}>
                  <span><IconInfo /> Demo values are seed records, not your live data.</span>
                </footer>
              )}
            </section>
          </aside>
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div className={`${styles.toast} ${toast.type === 'error' ? styles.toastError : styles.toastSuccess}`} role="status">
          {toast.type === 'success' ? <IconCheck /> : <IconInfo />}
          {toast.message}
        </div>
      )}

      {/* Modals */}
      {library && (
        <ExerciseLibraryModal
          target={library}
          onClose={() => setLibrary(null)}
          onPick={handleLibraryPick}
        />
      )}

      {routineModal && (
        <RoutineBuilderModal
          draft={routineModal.draft}
          editing={routineModal.editing}
          error={routineError}
          saving={routineSaving}
          onChange={updateRoutineDraft}
          onClose={() => setRoutineModal(null)}
          onSave={() => void submitRoutine()}
          onAddExercise={() => setLibrary({ mode: 'routine' })}
        />
      )}

      {pickerOpen && (
        <RoutinePickerModal
          routines={routines}
          onStart={startFromRoutine}
          onCreate={() => { setPickerOpen(false); openCreateRoutine(); }}
          onClose={() => setPickerOpen(false)}
        />
      )}

      {compareExerciseId && (
        <CompareModal
          exerciseId={compareExerciseId}
          history={history}
          unit={activeSession?.unit ?? 'kg'}
          onClose={() => setCompareExerciseId(null)}
        />
      )}

      {finishOpen && activeSession && (
        <FinishModal
          session={activeSession}
          prs={activePrs}
          saving={finishSaving}
          onClose={() => setFinishOpen(false)}
          onFinish={() => void finishSession()}
        />
      )}
    </AppShell>
  );
}
