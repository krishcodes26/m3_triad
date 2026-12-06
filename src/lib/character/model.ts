/**
 * Pure Character sheet + telemetry calculations.
 *
 * Everything in this module is deterministic and derived from records. It does
 * not mutate data, award XP, or invent metrics that have no source.
 */

import type { CalendarData, LedgerEntry } from '@/app/calendar/types';
import { buildLedger, daysBetween } from '@/app/calendar/types';
import {
  addDays, dateKey as habitDateKey, isDue, parseDateKey, todayKey,
  type Habit, type HabitCheckIn, type Vector,
} from '@/app/habits/types';
import {
  detectPRs, sessionTonnage, workingSetCount, type WorkoutSession,
} from '@/app/workout/types';
import {
  calculateProgressionSnapshot, calculateRankProgress, type CharacterProgressSnapshot,
} from '@/lib/progression/calculator';
import {
  BADGES, CHARACTER_LEVEL_THRESHOLDS, VECTOR_LEVEL_THRESHOLDS, calculateLevel,
} from '@/lib/progression/config';
import type {
  BadgeView, CharacterData, CharacterView, ConsistencyDay, DateRange, Distribution,
  Milestone, ProgressionSource, ProtocolAdherence, RangeKey, TelemetryMetric,
  TrendBucket, UnlockedAchievement, VectorTelemetry,
} from './types';

/* ════════════════════════════════════════════════════════════════════════
   FORMATTING / DATE HELPERS
   ════════════════════════════════════════════════════════════════════════ */

function isDateKey(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return habitDateKey(parseDateKey(value)) === value;
}

export function formatDay(key: string): string {
  return parseDateKey(key).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
}

function formatDayShort(key: string): string {
  return parseDateKey(key).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function localDateKey(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return habitDateKey(date);
}

function round(value: number, precision = 0): number {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

/* ════════════════════════════════════════════════════════════════════════
   DATE RANGES
   ════════════════════════════════════════════════════════════════════════ */

const PRESET_LABELS: Record<Exclude<RangeKey, 'custom'>, string> = {
  this_week: 'This week',
  last_week: 'Last week',
  last_30: 'Last 30 days',
  this_month: 'This month',
  last_90: 'Last 90 days',
};

export function buildDateRange(
  key: RangeKey,
  customFrom?: string | null,
  customTo?: string | null,
  today = todayKey(),
): DateRange {
  let from: string;
  let to = today;

  switch (key) {
    case 'last_week': {
      const dow = parseDateKey(today).getDay();
      const thisMonday = addDays(today, -((dow + 6) % 7));
      to = addDays(thisMonday, -1);
      from = addDays(to, -6);
      break;
    }
    case 'this_week': {
      const dow = parseDateKey(today).getDay();
      from = addDays(today, -((dow + 6) % 7));
      break;
    }
    case 'this_month': {
      const date = parseDateKey(today);
      from = habitDateKey(new Date(date.getFullYear(), date.getMonth(), 1));
      break;
    }
    case 'last_90':
      from = addDays(today, -89);
      break;
    case 'last_30':
      from = addDays(today, -29);
      break;
    case 'custom':
    default: {
      const fallbackFrom = addDays(today, -29);
      from = isDateKey(customFrom) ? customFrom : fallbackFrom;
      to = isDateKey(customTo) ? customTo : today;
      if (from > to) [from, to] = [to, from];
      break;
    }
  }

  const days = daysBetween(from, to).length;
  const label = key === 'custom' ? 'Custom range' : PRESET_LABELS[key];

  return {
    key,
    from,
    to,
    label,
    detail: `${formatDay(from)} – ${formatDay(to)} · ${days} ${days === 1 ? 'day' : 'days'}`,
    days,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   LEDGER / PROGRESSION
   ════════════════════════════════════════════════════════════════════════ */

function totalsFromEntries(entries: LedgerEntry[]): { mind: number; muscle: number; money: number } {
  const totals = { mind: 0, muscle: 0, money: 0 };
  for (const entry of entries) totals[entry.vector] += entry.amount;
  return {
    mind: Math.max(0, totals.mind),
    muscle: Math.max(0, totals.muscle),
    money: Math.max(0, totals.money),
  };
}

function resolveProgression(
  entries: LedgerEntry[],
  cache: CharacterData['cacheVectorXp'],
  authoritative: boolean,
): { totals: { mind: number; muscle: number; money: number }; source: ProgressionSource } {
  const ledgerTotals = totalsFromEntries(entries);
  const ledgerTotal = ledgerTotals.mind + ledgerTotals.muscle + ledgerTotals.money;
  const cacheTotals = cache ?? { mind: 0, muscle: 0, money: 0 };
  const cacheTotal = cacheTotals.mind + cacheTotals.muscle + cacheTotals.money;

  if (authoritative && entries.length > 0) {
    return {
      totals: ledgerTotals,
      source: {
        key: 'ledger',
        label: 'Immutable XP ledger',
        detail: 'Lifetime totals are summed directly from xp_ledger rows.',
      },
    };
  }

  if (cacheTotal > 0) {
    return {
      totals: cacheTotals,
      source: {
        key: 'cache',
        label: 'Cached vector totals',
        detail: 'No ledger rows were available, so cached vector_progress totals are shown.',
      },
    };
  }

  if (entries.length > 0 && ledgerTotal > 0) {
    return {
      totals: ledgerTotals,
      source: {
        key: 'computed',
        label: 'Recomputed from completed records',
        detail: 'XP is derived from completed protocols, workouts and quest tasks using the published rules.',
      },
    };
  }

  return {
    totals: { mind: 0, muscle: 0, money: 0 },
    source: {
      key: 'empty',
      label: 'No XP records yet',
      detail: 'Complete a protocol, workout or quest task to create the first progression event.',
    },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   PROTOCOL ADHERENCE
   ════════════════════════════════════════════════════════════════════════ */

function checkInKey(habitId: string, date: string): string {
  return `${habitId}|${date}`;
}

function adherenceFor(
  habits: Habit[],
  checkIns: HabitCheckIn[],
  vector: Vector | 'all',
  from: string,
  to: string,
  today: string,
): ProtocolAdherence {
  const relevant = habits.filter(habit =>
    habit.status === 'active' && habit.kind !== 'enemy' && (vector === 'all' || habit.vector === vector),
  );
  const checkInsByKey = new Map(checkIns.map(checkIn => [
    checkInKey(checkIn.habit_id, checkIn.scheduled_date),
    checkIn,
  ]));

  let completed = 0;
  let due = 0;

  for (const date of daysBetween(from, to)) {
    if (date > today) continue;
    for (const habit of relevant) {
      if (!isDue(habit, date)) continue;
      const created = localDateKey(habit.created_at);
      if (created && created > date) continue;

      const checkIn = checkInsByKey.get(checkInKey(habit.id, date));
      // Do not count a still-pending today as a miss.
      if (date === today && checkIn?.status !== 'completed') continue;

      due += 1;
      if (checkIn?.status === 'completed') completed += 1;
    }
  }

  return {
    completed,
    due,
    rate: due > 0 ? Math.round((completed / due) * 100) : null,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   BUCKETS / CONSISTENCY
   ════════════════════════════════════════════════════════════════════════ */

function buildTrend(entries: LedgerEntry[], range: DateRange): TrendBucket[] {
  const bucketSize = range.days <= 14 ? 1 : range.days <= 42 ? 7 : range.days <= 182 ? 14 : 30;
  const buckets: TrendBucket[] = [];
  const dates = daysBetween(range.from, range.to);

  for (let index = 0; index < dates.length; index += bucketSize) {
    const from = dates[index];
    const to = dates[Math.min(index + bucketSize - 1, dates.length - 1)];
    const bucket: TrendBucket = {
      key: from,
      label: bucketSize === 1 ? formatDayShort(from) : `${formatDayShort(from)}–${formatDayShort(to)}`,
      from,
      to,
      mind: 0,
      muscle: 0,
      money: 0,
      total: 0,
    };

    for (const entry of entries) {
      if (entry.date < from || entry.date > to) continue;
      bucket[entry.vector] += entry.amount;
    }

    bucket.mind = Math.max(0, bucket.mind);
    bucket.muscle = Math.max(0, bucket.muscle);
    bucket.money = Math.max(0, bucket.money);
    bucket.total = bucket.mind + bucket.muscle + bucket.money;
    buckets.push(bucket);
  }

  return buckets;
}

function buildConsistency(entries: LedgerEntry[], range: DateRange): ConsistencyDay[] {
  const byDate = new Map<string, Set<Vector>>();
  for (const entry of entries) {
    const set = byDate.get(entry.date) ?? new Set<Vector>();
    set.add(entry.vector);
    byDate.set(entry.date, set);
  }

  return daysBetween(range.from, range.to).map(date => {
    const set = byDate.get(date);
    return {
      date,
      mind: set?.has('mind') ?? false,
      muscle: set?.has('muscle') ?? false,
      money: set?.has('money') ?? false,
    };
  });
}

function qualifyingDates(entries: LedgerEntry[]): Set<string> {
  const byDate = new Map<string, Set<Vector>>();
  for (const entry of entries) {
    const set = byDate.get(entry.date) ?? new Set<Vector>();
    set.add(entry.vector);
    byDate.set(entry.date, set);
  }
  const result = new Set<string>();
  for (const [date, vectors] of byDate) {
    if (vectors.size === 3) result.add(date);
  }
  return result;
}

function habitQualifyingDates(habits: Habit[], checkIns: HabitCheckIn[]): Set<string> {
  const vectorByHabit = new Map(
    habits.filter(habit => habit.kind !== 'enemy').map(habit => [habit.id, habit.vector]),
  );
  const byDate = new Map<string, Set<Vector>>();
  for (const checkIn of checkIns) {
    if (checkIn.status !== 'completed') continue;
    const vector = vectorByHabit.get(checkIn.habit_id);
    if (!vector) continue;
    const set = byDate.get(checkIn.scheduled_date) ?? new Set<Vector>();
    set.add(vector);
    byDate.set(checkIn.scheduled_date, set);
  }
  const result = new Set<string>();
  for (const [date, vectors] of byDate) {
    if (vectors.size === 3) result.add(date);
  }
  return result;
}

function bestStreak(dates: Set<string>): number {
  const sorted = [...dates].sort();
  let best = 0;
  let current = 0;
  let previous: string | null = null;
  for (const date of sorted) {
    if (previous && addDays(previous, 1) === date) current += 1;
    else current = 1;
    best = Math.max(best, current);
    previous = date;
  }
  return best;
}

function currentStreak(dates: Set<string>, today: string): number {
  let cursor = dates.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (dates.has(cursor) && streak < 3660) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

/* ════════════════════════════════════════════════════════════════════════
   TELEMETRY METRICS
   ════════════════════════════════════════════════════════════════════════ */

function inRange(date: string, range: DateRange): boolean {
  return date >= range.from && date <= range.to;
}

function unitIs(unit: string | null, ...values: string[]): boolean {
  const normalised = (unit ?? '').trim().toLowerCase();
  return values.some(value => normalised === value);
}

function completionAmount(habit: Habit, checkIn: HabitCheckIn): number {
  return checkIn.completion_value ?? habit.target_value ?? 1;
}

function mindMetrics(
  data: CharacterData['base'],
  range: DateRange,
  periodLedger: LedgerEntry[],
): TelemetryMetric[] {
  const mindHabits = data.habits.filter(habit => habit.vector === 'mind');
  const completed = data.checkIns.filter(checkIn => checkIn.status === 'completed');
  const completedMind = completed.filter(checkIn => mindHabits.some(habit => habit.id === checkIn.habit_id));

  const durationHabits = mindHabits.filter(habit => unitIs(habit.target_unit, 'min', 'mins', 'minute', 'minutes', 'h', 'hr', 'hrs', 'hour', 'hours'));
  const pageHabits = mindHabits.filter(habit => unitIs(habit.target_unit, 'page', 'pages'));

  const focusInRange = data.focusSessions.filter(session => inRange(localDateKey(session.start_time), range));
  const focusMinutes = sum(focusInRange.map(session => (session.duration_seconds ?? 0) / 60));

  const durationMinutes = sum(completedMind
    .filter(checkIn => durationHabits.some(habit => habit.id === checkIn.habit_id))
    .filter(checkIn => inRange(checkIn.scheduled_date, range))
    .map(checkIn => {
      const habit = durationHabits.find(candidate => candidate.id === checkIn.habit_id)!;
      const amount = completionAmount(habit, checkIn);
      return unitIs(habit.target_unit, 'h', 'hr', 'hrs', 'hour', 'hours') ? amount * 60 : amount;
    }));

  const pages = sum(completedMind
    .filter(checkIn => pageHabits.some(habit => habit.id === checkIn.habit_id))
    .filter(checkIn => inRange(checkIn.scheduled_date, range))
    .map(checkIn => {
      const habit = pageHabits.find(candidate => candidate.id === checkIn.habit_id)!;
      return completionAmount(habit, checkIn);
    }));

  const mindXp = periodLedger.filter(entry => entry.vector === 'mind').length > 0
    ? sum(periodLedger.filter(entry => entry.vector === 'mind').map(entry => entry.amount))
    : 0;

  return [
    {
      key: 'mind-focus',
      label: 'Focus sessions',
      value: data.focusSessions.length > 0 ? focusInRange.length : null,
      unit: 'sessions',
      source: 'focus_sessions',
      definition: 'Completed focus-session records whose start date falls inside the selected range.',
    },
    {
      key: 'mind-focus-minutes',
      label: 'Focus time',
      value: data.focusSessions.length > 0 ? round(focusMinutes) : null,
      unit: 'min',
      source: 'focus_sessions',
      definition: 'Sum of recorded focus-session durations inside the selected range.',
    },
    {
      key: 'mind-deep-work',
      label: 'Deep-work protocol',
      value: durationHabits.length > 0 ? round(durationMinutes) : null,
      unit: 'min',
      source: 'habit_check_ins',
      definition: 'Logged minutes on completed Mind protocols with a duration target. Separate from focus-session timers.',
    },
    {
      key: 'mind-reading',
      label: 'Reading',
      value: pageHabits.length > 0 ? round(pages) : null,
      unit: 'pages',
      source: 'habit_check_ins',
      definition: 'Pages logged on completed Mind protocols with a pages target.',
    },
    {
      key: 'mind-xp',
      label: 'Mind XP',
      value: mindXp,
      unit: 'XP',
      source: 'xp ledger',
      definition: 'XP credited to Mind by ledger entries created inside the selected range.',
    },
  ];
}

function muscleMetrics(
  data: CharacterData['base'],
  range: DateRange,
  periodLedger: LedgerEntry[],
  meals: CharacterData['meals'],
): TelemetryMetric[] {
  const completedSessions = data.sessions.filter(session => session.status === 'completed');
  const sessionsInRange = completedSessions.filter(session => inRange(localDateKey(session.start_time), range));
  const workingSets = sum(sessionsInRange.map(session => workingSetCount(session)));
  const tonnage = sum(sessionsInRange.map(session => sessionTonnage(session)));
  const prCount = sum(sessionsInRange.map(session => detectPRs(session, completedSessions).length));

  const muscleHabits = data.habits.filter(habit => habit.vector === 'muscle');
  const hydrationHabits = muscleHabits.filter(habit => unitIs(habit.target_unit, 'ml', 'millilitre', 'millilitres', 'milliliter', 'milliliters', 'l', 'litre', 'litres', 'liter', 'liters'));
  const hydration = sum(data.checkIns
    .filter(checkIn => checkIn.status === 'completed')
    .filter(checkIn => hydrationHabits.some(habit => habit.id === checkIn.habit_id))
    .filter(checkIn => inRange(checkIn.scheduled_date, range))
    .map(checkIn => {
      const habit = hydrationHabits.find(candidate => candidate.id === checkIn.habit_id)!;
      const amount = completionAmount(habit, checkIn);
      return unitIs(habit.target_unit, 'l', 'litre', 'litres', 'liter', 'liters') ? amount * 1000 : amount;
    }));

  const mealsInRange = meals.filter(meal => inRange(meal.entry_date.slice(0, 10), range));
  const protein = meals.length > 0
    ? sum(mealsInRange.map(meal => meal.protein_g ?? 0))
    : null;

  const muscleXp = sum(periodLedger.filter(entry => entry.vector === 'muscle').map(entry => entry.amount));

  return [
    {
      key: 'muscle-sessions',
      label: 'Workouts',
      value: data.sessions.length > 0 ? sessionsInRange.length : null,
      unit: 'sessions',
      source: 'workout_sessions',
      definition: 'Completed workout sessions started inside the selected range.',
    },
    {
      key: 'muscle-sets',
      label: 'Working sets',
      value: data.sessions.length > 0 ? workingSets : null,
      unit: 'sets',
      source: 'workout_sets',
      definition: 'Completed working sets (warm-ups excluded) across sessions in the selected range.',
    },
    {
      key: 'muscle-tonnage',
      label: 'Tonnage',
      value: data.sessions.length > 0 ? round(tonnage, 1) : null,
      unit: 'kg',
      source: 'workout_sets',
      definition: 'Σ load × reps over completed working sets in the selected range.',
      precision: 1,
    },
    {
      key: 'muscle-prs',
      label: 'PRs detected',
      value: data.sessions.length > 0 ? prCount : null,
      unit: 'records',
      source: 'workout history',
      definition: 'Sets that beat the best prior recorded e1RM or load for the same exercise. Display only; the server confirms PR awards.',
    },
    {
      key: 'muscle-hydration',
      label: 'Hydration',
      value: hydrationHabits.length > 0 ? round(hydration) : null,
      unit: 'ml',
      source: 'habit_check_ins',
      definition: 'Logged millilitres on completed Muscle hydration protocols in the selected range.',
    },
    {
      key: 'muscle-protein',
      label: 'Protein',
      value: protein != null ? round(protein) : null,
      unit: 'g',
      source: 'meal_entries',
      definition: 'Protein recorded in meal entries for the selected range. No nutrition integration is assumed.',
    },
    {
      key: 'muscle-xp',
      label: 'Muscle XP',
      value: muscleXp,
      unit: 'XP',
      source: 'xp ledger',
      definition: 'XP credited to Muscle by ledger entries created inside the selected range.',
    },
  ];
}

function moneyMetrics(
  data: CharacterData['base'],
  range: DateRange,
  periodLedger: LedgerEntry[],
): TelemetryMetric[] {
  const moneyHabits = data.habits.filter(habit => habit.vector === 'money');
  const moneyCheckIns = data.checkIns
    .filter(checkIn => checkIn.status === 'completed')
    .filter(checkIn => moneyHabits.some(habit => habit.id === checkIn.habit_id))
    .filter(checkIn => inRange(checkIn.scheduled_date, range));

  const moneyTasks = data.tasks.filter(ref => ref.quest.vector === 'money');
  const moneyTasksCompleted = moneyTasks.filter(ref => {
    const completed = ref.task.completed_at ? localDateKey(ref.task.completed_at) : '';
    return completed && inRange(completed, range);
  });

  const milestoneEntries = periodLedger.filter(entry =>
    /milestone|revenue|client|invoice/i.test(entry.detail ?? '') || /milestone|revenue|client|invoice/i.test(entry.label ?? ''),
  );

  const moneyXp = sum(periodLedger.filter(entry => entry.vector === 'money').map(entry => entry.amount));

  return [
    {
      key: 'money-actions',
      label: 'Money protocols',
      value: moneyHabits.length > 0 ? moneyCheckIns.length : null,
      unit: 'completions',
      source: 'habit_check_ins',
      definition: 'Completed Money protocols inside the selected range.',
    },
    {
      key: 'money-tasks',
      label: 'Quest tasks',
      value: moneyTasks.length > 0 ? moneyTasksCompleted.length : null,
      unit: 'tasks',
      source: 'tasks + missions',
      definition: 'Tasks belonging to Money-vector quests completed inside the selected range.',
    },
    {
      key: 'money-milestones',
      label: 'Verified milestones',
      value: data.ledgerAuthoritative ? milestoneEntries.length : null,
      unit: 'milestones',
      source: 'xp_ledger',
      definition: 'Ledger entries describing a verified client, milestone or revenue event. Not shown when no ledger exists.',
    },
    {
      key: 'money-xp',
      label: 'Money XP',
      value: moneyXp,
      unit: 'XP',
      source: 'xp ledger',
      definition: 'XP credited to Money by ledger entries created inside the selected range.',
    },
  ];
}

/* ════════════════════════════════════════════════════════════════════════
   BADGES / MILESTONES
   ════════════════════════════════════════════════════════════════════════ */

function bestBenchKg(sessions: WorkoutSession[]): number | null {
  let best = 0;
  for (const session of sessions) {
    if (session.status !== 'completed') continue;
    for (const row of session.exercises) {
      if (!/bench/i.test(row.exercise_id)) continue;
      for (const set of row.sets) {
        if (!set.completed || set.set_type === 'warmup' || set.load == null) continue;
        const kg = set.unit === 'lb' ? set.load * 0.45359237 : set.load;
        best = Math.max(best, kg);
      }
    }
  }
  return best > 0 ? best : null;
}

function allTimeDeepWorkMinutes(data: CharacterData['base']): number | null {
  const focusSessions = data.focusSessions.length;
  const mindDurationHabits = data.habits.filter(habit =>
    habit.vector === 'mind' && unitIs(habit.target_unit, 'min', 'mins', 'minute', 'minutes', 'h', 'hr', 'hrs', 'hour', 'hours'),
  );
  if (focusSessions === 0 && mindDurationHabits.length === 0) return null;

  const focusMinutes = sum(data.focusSessions.map(session => (session.duration_seconds ?? 0) / 60));
  const protocolMinutes = sum(data.checkIns
    .filter(checkIn => checkIn.status === 'completed')
    .filter(checkIn => mindDurationHabits.some(habit => habit.id === checkIn.habit_id))
    .map(checkIn => {
      const habit = mindDurationHabits.find(candidate => candidate.id === checkIn.habit_id)!;
      const amount = completionAmount(habit, checkIn);
      return unitIs(habit.target_unit, 'h', 'hr', 'hrs', 'hour', 'hours') ? amount * 60 : amount;
    }));

  return focusMinutes + protocolMinutes;
}

function buildBadges(
  data: CharacterData,
  bestHabitCrossStreak: number,
): BadgeView[] {
  const completedSessions = data.base.sessions.filter(session => session.status === 'completed');
  const unlocks = new Map<string, UnlockedAchievement>(
    data.unlocks.map(unlock => [unlock.name.trim().toLowerCase(), unlock]),
  );

  const deepWorkMinutes = allTimeDeepWorkMinutes(data.base);
  const benchKg = bestBenchKg(completedSessions);
  const rpeSets = completedSessions.flatMap(session => session.exercises.flatMap(row => row.sets));
  const hasRpe = rpeSets.some(set => set.completed && set.rpe != null);
  const highIntensitySessions = completedSessions.filter(session =>
    session.exercises.some(row => row.sets.some(set => set.completed && set.rpe != null && set.rpe >= 8)),
  ).length;

  const values: Record<string, { current: number | null; target: number | null; unit: string; source: string }> = {
    deep_work_monk: {
      current: deepWorkMinutes == null ? null : round(deepWorkMinutes / 60, 1),
      target: 100,
      unit: 'hours',
      source: 'focus_sessions + completed Mind duration protocols',
    },
    century_press: {
      current: benchKg == null ? null : round(benchKg, 1),
      target: 100,
      unit: 'kg',
      source: 'workout_sets · bench press load',
    },
    first_rev_sprint: {
      current: null,
      target: 1,
      unit: 'verified milestone',
      source: 'verified revenue records',
    },
    consistent_striker: {
      current: bestHabitCrossStreak,
      target: 14,
      unit: 'consecutive days',
      source: 'completed habit_check_ins across Mind, Muscle and Money',
    },
    iron_pillar: {
      current: hasRpe ? highIntensitySessions : null,
      target: 100,
      unit: 'sessions',
      source: 'workout_sets · sessions with a working set at RPE 8+',
    },
    grand_architect: {
      current: null,
      target: 3,
      unit: 'shipped architectures',
      source: 'verified mission completions',
    },
  };

  return Object.values(BADGES).map(definition => {
    const unlock = unlocks.get(definition.name.trim().toLowerCase());
    const progress = values[definition.code] ?? {
      current: null,
      target: null,
      unit: '',
      source: 'no source record',
    };
    let state: BadgeView['state'] = 'locked';
    if (unlock) state = 'unlocked';
    else if (progress.current == null) state = 'untracked';
    else if (progress.target != null && progress.current >= progress.target) state = 'eligible';

    return {
      code: definition.code,
      name: definition.name,
      description: definition.description,
      vector: definition.vector,
      tier: definition.tier,
      rewardXp: definition.rewardXp,
      rewardVector: definition.rewardVector,
      state,
      current: progress.current,
      target: progress.target,
      unit: progress.unit,
      source: progress.source,
      unlockedAt: unlock?.unlocked_at ?? null,
      evidence: unlock?.evidence_reference ?? null,
    };
  });
}

function buildMilestones(entries: LedgerEntry[]): Milestone[] {
  const milestones: Milestone[] = [];
  const totals: Record<Vector, number> = { mind: 0, muscle: 0, money: 0 };
  let previousCharacter = 1;
  const previousVector: Record<Vector, number> = { mind: 1, muscle: 1, money: 1 };

  for (const entry of entries) {
    if (entry.amount <= 0) continue;
    totals[entry.vector] += entry.amount;
    const lifetime = totals.mind + totals.muscle + totals.money;

    const nextCharacter = calculateLevel(lifetime, CHARACTER_LEVEL_THRESHOLDS);
    if (nextCharacter > previousCharacter) {
      for (let level = previousCharacter + 1; level <= nextCharacter; level += 1) {
        milestones.push({
          id: `character:${entry.id}:${level}`,
          at: entry.at,
          date: entry.date,
          kind: 'character',
          title: `Character Level ${level}`,
          detail: `Lifetime XP crossed ${CHARACTER_LEVEL_THRESHOLDS[level].toLocaleString('en-GB')} XP.`,
        });
      }
      previousCharacter = nextCharacter;
    }

    const nextVectorLevel = calculateLevel(totals[entry.vector], VECTOR_LEVEL_THRESHOLDS);
    if (nextVectorLevel > previousVector[entry.vector]) {
      for (let level = previousVector[entry.vector] + 1; level <= nextVectorLevel; level += 1) {
        milestones.push({
          id: `${entry.vector}:${entry.id}:${level}`,
          at: entry.at,
          date: entry.date,
          kind: 'vector',
          title: `${entry.vector[0].toUpperCase()}${entry.vector.slice(1)} Level ${level}`,
          detail: `Vector XP crossed ${VECTOR_LEVEL_THRESHOLDS[level].toLocaleString('en-GB')} XP.`,
        });
      }
      previousVector[entry.vector] = nextVectorLevel;
    }
  }

  return milestones.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10);
}

/* ════════════════════════════════════════════════════════════════════════
   MAIN BUILDER
   ════════════════════════════════════════════════════════════════════════ */

export function buildCharacterView(
  data: CharacterData,
  range: DateRange,
  today = todayKey(),
): CharacterView {
  const allEntries = buildLedger(data.base);
  const periodLedger = allEntries.filter(entry => inRange(entry.date, range));

  const { totals, source } = resolveProgression(allEntries, data.cacheVectorXp, data.base.ledgerAuthoritative);
  const snapshot: CharacterProgressSnapshot = calculateProgressionSnapshot(
    totals.mind,
    totals.muscle,
    totals.money,
  );

  const rankProgress = calculateRankProgress(
    snapshot.characterLevel,
    snapshot.lifetimeXp,
    snapshot.vectorLevels.mind.level,
    snapshot.vectorLevels.muscle.level,
    snapshot.vectorLevels.money.level,
    snapshot.harmonyScore,
  );

  const todayXp = sum(allEntries.filter(entry => entry.date === today).map(entry => entry.amount));

  const periodTotals = totalsFromEntries(periodLedger);
  const distributionTotal = periodTotals.mind + periodTotals.muscle + periodTotals.money;
  const distribution: Distribution = {
    ...periodTotals,
    total: distributionTotal,
    mindPct: distributionTotal > 0 ? Math.round((periodTotals.mind / distributionTotal) * 100) : 0,
    musclePct: distributionTotal > 0 ? Math.round((periodTotals.muscle / distributionTotal) * 100) : 0,
    moneyPct: distributionTotal > 0 ? Math.round((periodTotals.money / distributionTotal) * 100) : 0,
  };

  const consistency = buildConsistency(periodLedger, range);
  const allQualifying = qualifyingDates(allEntries);
  const bestCrossStreak = bestStreak(allQualifying);
  const currentCrossStreak = currentStreak(allQualifying, today);
  const bestHabitCrossStreak = bestStreak(habitQualifyingDates(data.base.habits, data.base.checkIns));

  const ledgerCumulativeXp: Record<string, number> = {};
  let runningTotal = 0;
  for (const entry of allEntries) {
    runningTotal = Math.max(0, runningTotal + entry.amount);
    ledgerCumulativeXp[entry.id] = runningTotal;
  }

  const activeDays = new Set(periodLedger.map(entry => entry.date)).size;
  const crossVectorDays = consistency.filter(day => day.mind && day.muscle && day.money).length;

  const adherence = adherenceFor(data.base.habits, data.base.checkIns, 'all', range.from, range.to, today);

  const mindMetricList = mindMetrics(data.base, range, periodLedger);
  const muscleMetricsList = muscleMetrics(data.base, range, periodLedger, data.meals);
  const moneyMetricsList = moneyMetrics(data.base, range, periodLedger);

  const recentFor = (vector: Vector): LedgerEntry | null => {
    for (let index = allEntries.length - 1; index >= 0; index -= 1) {
      if (allEntries[index].vector === vector) return allEntries[index];
    }
    return null;
  };

  const vectors: VectorTelemetry[] = (['mind', 'muscle', 'money'] as Vector[]).map(vector => {
    const label = vector[0].toUpperCase() + vector.slice(1);
    const level = snapshot.vectorLevels[vector];
    const vectorAdherence = adherenceFor(data.base.habits, data.base.checkIns, vector, range.from, range.to, today);
    const periodVectorEntries = periodLedger.filter(entry => entry.vector === vector);
    const metrics = vector === 'mind'
      ? mindMetricList
      : vector === 'muscle'
        ? muscleMetricsList
        : moneyMetricsList;

    return {
      vector,
      label,
      purpose: vector === 'mind'
        ? 'Intellect & cognition'
        : vector === 'muscle'
          ? 'Hypertrophy & vitality'
          : 'Capital & sovereignty',
      periodXp: Math.max(0, sum(periodVectorEntries.map(entry => entry.amount))),
      lifetimeXp: totals[vector],
      todayXp: sum(allEntries.filter(entry => entry.vector === vector && entry.date === today).map(entry => entry.amount)),
      level: level.level,
      tierXp: level.tierXp,
      tierRequired: level.tierRequired,
      tierProgress: level.progress,
      activeDays: new Set(periodVectorEntries.map(entry => entry.date)).size,
      adherence: vectorAdherence,
      metrics,
      recent: recentFor(vector),
    };
  });

  return {
    profile: data.profile,
    range,
    snapshot,
    rankProgress,
    source,
    dataMode: data.base.storage,
    ledgerAuthoritative: data.base.ledgerAuthoritative,
    lifetimeXp: snapshot.lifetimeXp,
    periodXp: distributionTotal,
    todayXp,
    activeDays,
    daysInRange: range.days,
    crossVectorDays,
    currentCrossVectorStreak: currentCrossStreak,
    bestCrossVectorStreak: bestCrossStreak,
    questTasksCompleted: data.base.tasks.filter(ref => ref.task.status === 'completed').length,
    adherence,
    distribution,
    trend: buildTrend(periodLedger, range),
    consistency,
    vectors,
    milestones: buildMilestones(allEntries),
    badges: buildBadges(data, bestHabitCrossStreak),
    ledger: [...allEntries].sort((a, b) => b.at.localeCompare(a.at)),
    periodLedger: [...periodLedger].sort((a, b) => b.at.localeCompare(a.at)),
    ledgerCumulativeXp,
    hasAnyRecords:
      data.base.habits.length > 0 ||
      data.base.sessions.length > 0 ||
      data.base.tasks.length > 0 ||
      data.base.focusSessions.length > 0 ||
      data.meals.length > 0 ||
      allEntries.length > 0,
  };
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('') || 'M3';
}
