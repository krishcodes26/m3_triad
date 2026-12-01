/**
 * Exercise catalog.
 *
 * The full library (876 movements) is imported from the public-domain
 * `yuhonas/free-exercise-db` dataset. The JSON is normalised at build time in
 * `exercise-catalog.json`; this module adds typed accessors, muscle-group
 * mapping and the search used by the workout builder.
 */

import rawCatalog from './exercise-catalog.json';

export interface Exercise {
  id: string;
  name: string;
  force: string | null;
  level: string | null;
  mechanic: string | null;
  equipment: string | null;
  primary: string[];
  secondary: string[];
  category: string | null;
  instructions: string[];
}

export const EXERCISES: Exercise[] = rawCatalog as unknown as Exercise[];

export const EXERCISE_BY_ID: ReadonlyMap<string, Exercise> = new Map(
  EXERCISES.map(exercise => [exercise.id, exercise]),
);

/* ── Muscle groups ───────────────────────────────────────────────────────── */

export type MuscleGroupId =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'arms'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'core'
  | 'calves';

export interface MuscleGroupDef {
  id: MuscleGroupId;
  label: string;
  short: string;
  muscles: string[];
}

export const MUSCLE_GROUPS: MuscleGroupDef[] = [
  { id: 'chest', label: 'Chest (Pectorals)', short: 'Chest', muscles: ['chest'] },
  { id: 'back', label: 'Back & Lats', short: 'Back', muscles: ['lats', 'middle back', 'lower back', 'traps'] },
  { id: 'shoulders', label: 'Shoulders (Deltoids)', short: 'Shoulders', muscles: ['shoulders', 'neck'] },
  { id: 'quads', label: 'Quadriceps & Glutes', short: 'Quads', muscles: ['quadriceps'] },
  { id: 'hamstrings', label: 'Hamstrings', short: 'Hamstrings', muscles: ['hamstrings'] },
  { id: 'glutes', label: 'Glutes & Hips', short: 'Glutes', muscles: ['glutes', 'abductors', 'adductors'] },
  { id: 'arms', label: 'Arms (Biceps & Triceps)', short: 'Arms', muscles: ['biceps', 'triceps', 'forearms'] },
  { id: 'core', label: 'Core & Abs', short: 'Core', muscles: ['abdominals'] },
  { id: 'calves', label: 'Calves', short: 'Calves', muscles: ['calves'] },
];

const MUSCLE_TO_GROUP = new Map<string, MuscleGroupId>();
for (const group of MUSCLE_GROUPS) {
  for (const muscle of group.muscles) MUSCLE_TO_GROUP.set(muscle, group.id);
}

export function muscleGroupFor(muscle: string): MuscleGroupId | null {
  return MUSCLE_TO_GROUP.get(muscle) ?? null;
}

/** Every major group an exercise trains through its primary muscles. */
export function exerciseMuscleGroups(exercise: Exercise | undefined): MuscleGroupId[] {
  if (!exercise) return [];
  const groups = new Set<MuscleGroupId>();
  for (const muscle of exercise.primary) {
    const group = muscleGroupFor(muscle);
    if (group) groups.add(group);
  }
  return [...groups];
}

export function muscleLabel(muscle: string): string {
  return muscle.replace(/\b\w/g, char => char.toUpperCase());
}

/* ── Labels ──────────────────────────────────────────────────────────────── */

const EQUIPMENT_LABELS: Record<string, string> = {
  'body only': 'Bodyweight',
  machine: 'Machine',
  other: 'Other',
  'foam roll': 'Foam roller',
  kettlebells: 'Kettlebell',
  dumbbell: 'Dumbbells',
  cable: 'Cable',
  barbell: 'Barbell',
  bands: 'Bands',
  'medicine ball': 'Medicine ball',
  'exercise ball': 'Exercise ball',
  'e-z curl bar': 'E-Z curl bar',
};

const CATEGORY_LABELS: Record<string, string> = {
  strength: 'Strength',
  stretching: 'Mobility',
  plyometrics: 'Plyometrics',
  strongman: 'Strongman',
  powerlifting: 'Powerlifting',
  cardio: 'Cardio',
  'olympic weightlifting': 'Olympic lifting',
};

export const LEVELS = ['beginner', 'intermediate', 'expert'] as const;
export type ExerciseLevel = (typeof LEVELS)[number];

export const EQUIPMENT_OPTIONS = [...new Set(EXERCISES.map(exercise => exercise.equipment ?? 'other'))]
  .sort((a, b) => equipmentLabel({ equipment: a } as Exercise).localeCompare(equipmentLabel({ equipment: b } as Exercise)));

export const CATEGORY_OPTIONS = [...new Set(EXERCISES.map(exercise => exercise.category ?? 'other'))]
  .sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b)));

export function equipmentLabel(exercise: Pick<Exercise, 'equipment'>): string {
  if (!exercise.equipment) return 'No equipment';
  return EQUIPMENT_LABELS[exercise.equipment] ?? muscleLabel(exercise.equipment);
}

export function categoryLabel(category: string | null): string {
  if (!category) return 'Other';
  return CATEGORY_LABELS[category] ?? muscleLabel(category);
}

export function levelLabel(level: string | null): string {
  return level ? level.replace(/\b\w/g, char => char.toUpperCase()) : 'Unrated';
}

export function exerciseMeta(exercise: Exercise): string {
  const primary = exercise.primary.slice(0, 2).map(muscleLabel).join(' · ');
  return `${primary || categoryLabel(exercise.category)} · ${equipmentLabel(exercise)}`;
}

export function exerciseSubtitle(exercise: Exercise): string {
  const primary = exercise.primary.slice(0, 3).map(muscleLabel).join(' · ');
  const mechanic = exercise.mechanic ? ` · ${muscleLabel(exercise.mechanic)}` : '';
  return `${primary || categoryLabel(exercise.category)}${mechanic}`;
}

/* ── Search ──────────────────────────────────────────────────────────────── */

export interface ExerciseFilters {
  muscle?: MuscleGroupId | 'all';
  equipment?: string | 'all';
  category?: string | 'all';
  level?: ExerciseLevel | 'all';
}

export const POPULAR_EXERCISE_IDS = [
  'barbell-bench-press-medium-grip',
  'barbell-squat',
  'barbell-deadlift',
  'bent-over-barbell-row',
  'dumbbell-shoulder-press',
  'wide-grip-lat-pulldown',
  'incline-dumbbell-press',
  'romanian-deadlift',
  'leg-press',
  'chin-up',
  'seated-cable-rows',
  'hammer-curls',
  'side-lateral-raise',
  'triceps-pushdown-rope-attachment',
  'plank',
  'hanging-leg-raise',
];

const POPULAR_RANK = new Map(POPULAR_EXERCISE_IDS.map((id, index) => [id, index]));

/** Multi-term, case-insensitive name search with a small popularity bias. */
export function searchExercises(
  query: string,
  filters: ExerciseFilters = {},
  limit = 60,
): { results: Exercise[]; total: number } {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);

  const matched = EXERCISES.filter(exercise => {
    if (filters.muscle && filters.muscle !== 'all') {
      if (!exerciseMuscleGroups(exercise).includes(filters.muscle)) return false;
    }
    if (filters.equipment && filters.equipment !== 'all') {
      if ((exercise.equipment ?? 'other') !== filters.equipment) return false;
    }
    if (filters.category && filters.category !== 'all') {
      if ((exercise.category ?? 'other') !== filters.category) return false;
    }
    if (filters.level && filters.level !== 'all') {
      if (exercise.level !== filters.level) return false;
    }
    if (terms.length === 0) return true;
    const haystack = exercise.name.toLowerCase();
    return terms.every(term => haystack.includes(term));
  });

  const scored = terms.length
    ? [...matched].sort((a, b) => score(b, terms) - score(a, terms) || a.name.localeCompare(b.name))
    : [...matched].sort((a, b) => {
        const rankA = POPULAR_RANK.get(a.id) ?? 999;
        const rankB = POPULAR_RANK.get(b.id) ?? 999;
        return rankA - rankB || a.name.localeCompare(b.name);
      });

  return { results: scored.slice(0, limit), total: matched.length };
}

function score(exercise: Exercise, terms: string[]): number {
  const name = exercise.name.toLowerCase();
  let value = 0;
  for (const term of terms) {
    if (name === term) value += 100;
    else if (name.startsWith(term)) value += 60;
    else if (name.split(/\s+/).some(word => word.startsWith(term))) value += 35;
    else value += 10;
  }
  // Popular movements should lead a broad search such as "bench" or "row".
  if (POPULAR_RANK.has(exercise.id)) value += 70;
  return value;
}

/* ── Resolution ──────────────────────────────────────────────────────────── */

export function exerciseById(id: string): Exercise | undefined {
  return EXERCISE_BY_ID.get(id);
}

export function exerciseByName(name: string): Exercise | undefined {
  const target = name.trim().toLowerCase();
  return EXERCISES.find(exercise => exercise.name.toLowerCase() === target)
    ?? EXERCISES.find(exercise => exercise.name.toLowerCase().includes(target));
}

export function exerciseName(id: string): string {
  return exerciseById(id)?.name ?? 'Unknown exercise';
}

export function allMuscleGroupsForDisplay(exercise: Exercise | undefined): string {
  if (!exercise) return '';
  return [...new Set([...exercise.primary, ...exercise.secondary])].slice(0, 5).map(muscleLabel).join(' · ');
}
