/**
 * Seeded workout data for demo mode.
 *
 * Numbers are produced by the real domain functions (tonnage, XP, e1RM), not
 * copied from the SVG. Dates are relative to the current day so the weekly
 * telemetry and PR ledger stay meaningful whenever the demo is opened.
 */

import {
  makeRoutineExercise, makeSession, makeSessionExercise, makeSet,
  type Routine, type SessionExercise, type Unit, type WorkoutSession, type WorkoutSet,
} from '@/app/workout/types';

export interface WorkoutSnapshot {
  routines: Routine[];
  sessions: WorkoutSession[];
}

type SetSeed = [load: number | null, reps: number | null, completed?: boolean, note?: string];

function exercise(
  exerciseId: string,
  targets: [sets: number, min: number, max: number],
  seeds: SetSeed[],
  unit: Unit,
  notes: string | null = null,
): SessionExercise {
  const sets: WorkoutSet[] = seeds.map(([load, reps, completed = true, note], index) =>
    makeSet(exerciseId, index + 1, unit, {
      load, reps, completed, note: note ?? null,
      set_type: 'working',
    }),
  );
  return {
    ...makeSessionExercise(exerciseId, 0, {
      target_sets: targets[0],
      target_reps_min: targets[1],
      target_reps_max: targets[2],
      notes,
    }),
    sets,
  };
}

function session(
  userId: string,
  id: string,
  name: string,
  minutesAgo: number,
  durationSeconds: number,
  exercises: SessionExercise[],
  notes: string | null,
  routineId: string | null = null,
): WorkoutSession {
  const start = new Date(Date.now() - minutesAgo * 60 * 1000);
  const end = new Date(start.getTime() + durationSeconds * 1000);
  return makeSession(userId, name, 'kg', {
    id,
    routine_id: routineId,
    status: 'completed',
    start_time: start.toISOString(),
    end_time: end.toISOString(),
    duration_seconds: durationSeconds,
    notes,
    exercises: exercises.map((row, index) => ({ ...row, ordering: index })),
  });
}

export function buildDemoWorkouts(userId: string): WorkoutSnapshot {
  const now = new Date().toISOString();

  const pushExercises = [
    ['barbell-bench-press-medium-grip', 4, 6, 8],
    ['incline-dumbbell-press', 3, 8, 12],
    ['dumbbell-shoulder-press', 3, 8, 10],
    ['side-lateral-raise', 3, 12, 15],
    ['triceps-pushdown-rope-attachment', 3, 10, 12],
  ] as const;

  const pullExercises = [
    ['bent-over-barbell-row', 4, 6, 8],
    ['wide-grip-lat-pulldown', 3, 8, 12],
    ['seated-cable-rows', 3, 10, 12],
    ['face-pull', 3, 12, 15],
    ['barbell-curl', 3, 8, 12],
    ['hammer-curls', 3, 10, 12],
  ] as const;

  const legExercises = [
    ['barbell-squat', 4, 5, 8],
    ['romanian-deadlift', 3, 8, 10],
    ['leg-press', 3, 10, 12],
    ['standing-calf-raises', 3, 12, 15],
    ['hanging-leg-raise', 3, 10, 15],
  ] as const;

  const powerExercises = [
    ['barbell-bench-press-medium-grip', 5, 3, 5],
    ['chin-up', 4, 4, 6],
    ['push-press', 4, 3, 5],
    ['bent-over-barbell-row', 4, 5, 6],
  ] as const;

  const routines: Routine[] = [
    {
      id: 'demo-routine-push',
      user_id: userId,
      name: 'Push Day',
      description: 'Chest, shoulders and triceps hypertrophy block',
      tag: 'PRIMARY PUSH',
      ordering: 0,
      created_at: now,
      updated_at: now,
      exercises: pushExercises.map(([id, sets, min, max], index) =>
        makeRoutineExercise(id, index, { target_sets: sets, target_reps_min: min, target_reps_max: max }),
      ),
    },
    {
      id: 'demo-routine-pull',
      user_id: userId,
      name: 'Pull Day',
      description: 'Back, rear delts and biceps for complete upper-body balance',
      tag: 'PRIMARY PULL',
      ordering: 1,
      created_at: now,
      updated_at: now,
      exercises: pullExercises.map(([id, sets, min, max], index) =>
        makeRoutineExercise(id, index, { target_sets: sets, target_reps_min: min, target_reps_max: max }),
      ),
    },
    {
      id: 'demo-routine-legs',
      user_id: userId,
      name: 'Legs & Core',
      description: 'Quads, hamstrings, calves and trunk strength',
      tag: 'LOWER DOMINANCE',
      ordering: 2,
      created_at: now,
      updated_at: now,
      exercises: legExercises.map(([id, sets, min, max], index) =>
        makeRoutineExercise(id, index, { target_sets: sets, target_reps_min: min, target_reps_max: max }),
      ),
    },
    {
      id: 'demo-routine-power',
      user_id: userId,
      name: 'Upper Body Power',
      description: 'Speed bench, weighted chins and explosive pressing',
      tag: 'POWER VELOCITY',
      ordering: 3,
      created_at: now,
      updated_at: now,
      exercises: powerExercises.map(([id, sets, min, max], index) =>
        makeRoutineExercise(id, index, { target_sets: sets, target_reps_min: min, target_reps_max: max }),
      ),
    },
  ];

  /* ── Live session ─────────────────────────────────────────────────────── */

  const activeExercises: SessionExercise[] = [
    exercise('barbell-bench-press-medium-grip', [3, 6, 8], [
      [95, 8, true, 'Strong lockout, no shoulder pinch.'],
      [95, 8, true, 'RPE 8.0 — bar speed consistent.'],
      [95, 8, true, 'RPE 8.5 — final rep slowed.'],
    ], 'kg', 'Pause every rep. Elbows at roughly 75°.'),
    exercise('incline-dumbbell-press', [3, 8, 12], [
      [32.5, 10, true, 'Clean arch, no lower-back lift.'],
      [32.5, 10, true],
      [32.5, 9, true, '1 rep short of target.'],
    ], 'kg'),
    exercise('dumbbell-shoulder-press', [3, 8, 10], [
      [24, 10, true, 'RPE 7.5'],
      [24, 10, true, 'RPE 8.0'],
      [24, 10, true, 'RPE 8.5 — press out of the rack strong.'],
    ], 'kg'),
    exercise('side-lateral-raise', [3, 12, 15], [
      [11, 12, true, 'Strict tempo, slight forward lean.'],
      [11, 12, true],
      [11, 12, true, 'Burnout drop on the last set.'],
    ], 'kg'),
    exercise('triceps-pushdown-rope-attachment', [3, 10, 12], [
      [42.5, 12, true, 'Peak squeeze at the bottom.'],
      [42.5, 12, true, 'RPE 8.0'],
      [42.5, 11, false, 'Failure on the 12th rep.'],
    ], 'kg'),
  ];

  const activeStart = new Date(Date.now() - 70 * 60 * 1000 - 45 * 1000);
  const active: WorkoutSession = makeSession(userId, 'Push Day (Hypertrophy)', 'kg', {
    id: 'demo-active-session',
    routine_id: 'demo-routine-push',
    status: 'active',
    start_time: activeStart.toISOString(),
    notes: 'Felt strong throughout. Keep the bench bar path consistent and review shoulder-press load before the next push cycle.',
    exercises: activeExercises.map((row, index) => ({ ...row, ordering: index })),
  });

  /* ── History ──────────────────────────────────────────────────────────── */

  const pull = session(
    userId,
    'demo-session-pull',
    'Pull Day (Hypertrophy & Lats)',
    3 * 24 * 60 + 90,
    4400,
    [
      exercise('bent-over-barbell-row', [4, 6, 8], [
        [105, 5, true], [105, 5, true], [105, 5, true],
      ], 'kg', 'Hinge from the hips, keep the bar over mid-foot.'),
      exercise('wide-grip-lat-pulldown', [3, 8, 12], [
        [75, 10, true], [75, 10, true], [75, 9, true],
      ], 'kg'),
      exercise('seated-cable-rows', [3, 10, 12], [
        [65, 12, true], [65, 12, true], [65, 12, true],
      ], 'kg'),
      exercise('face-pull', [3, 12, 15], [
        [25, 15, true], [25, 15, true], [25, 15, true],
      ], 'kg', 'High elbows, external rotation at the end range.'),
      exercise('barbell-curl', [3, 8, 12], [
        [37.5, 10, true], [37.5, 10, true], [37.5, 9, true],
      ], 'kg'),
      exercise('hammer-curls', [3, 10, 12], [
        [16, 12, true], [16, 12, true], [16, 12, true],
      ], 'kg'),
    ],
    'Best lat pump in weeks. Rows stayed strict; keep the same load next pull day.',
  );

  const legs = session(
    userId,
    'demo-session-legs',
    'Legs & Posterior Chain Sprint',
    5 * 24 * 60 + 130,
    3800,
    [
      exercise('barbell-squat', [4, 5, 8], [
        [130, 5, true], [130, 5, true], [130, 5, true],
      ], 'kg', 'Bracing sequence before every rep.'),
      exercise('romanian-deadlift', [3, 8, 10], [
        [110, 8, true], [110, 8, true], [110, 8, true],
      ], 'kg'),
      exercise('leg-press', [3, 10, 12], [
        [200, 12, true], [200, 12, true], [200, 12, true],
      ], 'kg'),
      exercise('standing-calf-raises', [3, 12, 15], [
        [70, 15, true], [70, 15, true], [70, 15, true],
      ], 'kg', 'Two-second pause at the top of every rep.'),
      exercise('hanging-leg-raise', [3, 10, 15], [
        [null, 12, true], [null, 12, true], [null, 12, true],
      ], 'kg', 'Bodyweight — controlled negative.'),
    ],
    'Squat depth consistent. Hamstrings were the limiter on RDLs; keep load steady.',
  );

  const power = session(
    userId,
    'demo-session-power',
    'Upper Body Dynamic Power',
    8 * 24 * 60 + 80,
    3294,
    [
      exercise('barbell-bench-press-medium-grip', [4, 3, 5], [
        [85, 4, true], [85, 4, true], [85, 4, true], [85, 4, true],
      ], 'kg', 'Speed focus: every concentric under 0.4 s.'),
      exercise('chin-up', [4, 4, 6], [
        [null, 8, true], [null, 8, true], [null, 7, true],
      ], 'kg', 'Bodyweight — full hang each rep.'),
      exercise('push-press', [4, 3, 5], [
        [60, 5, true], [60, 5, true], [60, 5, true], [60, 5, true],
      ], 'kg'),
      exercise('bent-over-barbell-row', [4, 5, 6], [
        [80, 6, true], [80, 6, true], [80, 6, true],
      ], 'kg'),
    ],
    'Bar speed was excellent. Keep the power day away from failure.',
  );

  const fullBody = session(
    userId,
    'demo-session-full-body',
    'Full Body Strength',
    11 * 24 * 60 + 150,
    4100,
    [
      exercise('barbell-squat', [4, 5, 8], [
        [120, 5, true], [120, 5, true], [120, 5, true], [120, 5, true],
      ], 'kg'),
      exercise('barbell-bench-press-medium-grip', [3, 6, 8], [
        [75, 8, true], [75, 8, true], [75, 8, true],
      ], 'kg'),
      exercise('romanian-deadlift', [3, 8, 10], [
        [100, 8, true], [100, 8, true], [100, 8, true],
      ], 'kg'),
      exercise('bent-over-barbell-row', [3, 8, 12], [
        [80, 8, true], [80, 8, true], [80, 8, true],
      ], 'kg'),
      exercise('leg-press', [3, 10, 12], [
        [160, 12, true], [160, 12, true], [160, 12, true],
      ], 'kg'),
    ],
    'Held everything at RPE 8. A good baseline week before the push block.',
  );

  const deadlift = session(
    userId,
    'demo-session-deadlift',
    'Deadlift Strength Check',
    16 * 24 * 60 + 60,
    2700,
    [
      exercise('barbell-deadlift', [3, 1, 3], [
        [185, 1, true], [185, 1, true], [185, 1, true],
      ], 'kg', 'Conventional stance. Reset the brace between singles.'),
      exercise('barbell-squat', [3, 5, 8], [
        [100, 5, true], [100, 5, true], [100, 5, true],
      ], 'kg'),
      exercise('romanian-deadlift', [3, 8, 10], [
        [90, 8, true], [90, 8, true], [90, 8, true],
      ], 'kg'),
    ],
    'Heavy single moved cleanly. Lifetime deadlift best logged at 185 kg.',
  );

  return { routines, sessions: [active, pull, legs, power, fullBody, deadlift] };
}
