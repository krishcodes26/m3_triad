/**
 * Dashboard aggregation model.
 *
 * The dashboard is a read-only launchpad. Everything here is derived from the
 * same authoritative records the feature screens use — habits + check-ins,
 * quest tasks + plans, workout sessions, focus sessions, meals and the XP
 * ledger. Nothing is hand-entered and no metric is invented: a value is shown
 * only when a source record exists, otherwise it reads as "not logged".
 */

import type { CharacterData, CharacterView } from '@/lib/character/types';
import type { LedgerEntry } from '@/app/calendar/types';
import type { Habit, Vector } from '@/app/habits/types';
import {
  addDays, checkInFor, checkInMap, completionValue, dateKey as habitDateKey, dueDates, formatTime,
  habitStats, habitXp, isComplete, isDue, scheduleLabel, targetFor, todayKey,
} from '@/app/habits/types';
import { taskXp } from '@/app/quests/xp';
import type { Plan, Quest, Task } from '@/app/quests/types';
import { isTaskOverdue, daysLeft as questDaysLeft } from '@/app/quests/types';
import { sessionTonnage, workingSetCount } from '@/app/workout/types';

/* ════════════════════════════════════════════════════════════════════════
   SHARED TYPES
   ════════════════════════════════════════════════════════════════════════ */

export type CommitmentKind = 'habit' | 'task';
export type CommitmentState = 'done' | 'open' | 'scheduled' | 'overdue' | 'blocked';

export interface Commitment {
  key: string;
  kind: CommitmentKind;
  refId: string;
  title: string;
  meta: string;
  vector: Vector;
  xp: number;
  state: CommitmentState;
  done: boolean;
  /** true while the record is still open (not completed / skipped). */
  actionable: boolean;
  /** current numeric progress toward the target, when the source has one. */
  value: number | null;
  target: number | null;
  unit: string | null;
}

export interface PriorityItem {
  taskId: string;
  questId: string;
  title: string;
  vector: Vector;
  priority: number;
  questTitle: string;
  dueLabel: string | null;
  xp: number;
  overdue: boolean;
}

export type MissionStageState = 'completed' | 'active' | 'upcoming' | 'locked';

export interface MissionStage {
  id: string;
  index: number;
  title: string;
  state: MissionStageState;
  progress: number;
  tasksDone: number;
  tasksTotal: number;
  dueLabel: string | null;
}

export interface MissionNextAction {
  taskId: string;
  title: string;
  dueLabel: string | null;
  xp: number;
}

export interface MissionSummary {
  id: string;
  title: string;
  vector: Vector;
  goal: string | null;
  deadlineLabel: string | null;
  daysLeft: number | null;
  atRisk: boolean;
  progress: number;
  stages: MissionStage[];
  nextAction: MissionNextAction | null;
}

export interface MomentumDay {
  date: string;
  label: string;
  mind: boolean;
  muscle: boolean;
  money: boolean;
  isToday: boolean;
}

export interface Momentum {
  days: MomentumDay[];
  currentStreak: number;
  bestStreak: number;
  successDays: number;
  consistency: number | null;
  windowDays: number;
}

export interface SnapshotTile {
  label: string;
  value: string;
  unit: string | null;
  hasData: boolean;
}

export interface VectorSnapshot {
  vector: Vector;
  title: string;
  tiles: SnapshotTile[];
  note: string | null;
}

export interface DeadlineItem {
  id: string;
  title: string;
  context: string;
  vector: Vector;
  dateLabel: string;
  daysLeft: number;
  atRisk: boolean;
  href: string;
}

export interface FocusSummary {
  loggedMinutes: number;
  targetMinutes: number | null;
  sessionsToday: number;
  protocolMinutes: number;
  timerMinutes: number;
  hasSource: boolean;
}

export interface ChallengeSummary {
  currentStreak: number;
  targetStreak: number;
  remaining: number;
  bestStreak: number;
  /** 0–100 progress toward the target streak. */
  progress: number;
}

export type EnemyTodayState = 'resisted' | 'gave' | 'pending';

export interface EnemyTrack {
  id: string;
  name: string;
  vector: Vector;
  trigger: string | null;
  counter: string | null;
  today: EnemyTodayState;
  resistStreak: number;
  bestStreak: number;
  daysWon: number;
  daysLost: number;
}

export interface DashboardModel {
  today: string;
  todayLabel: string;
  greeting: string;
  displayName: string;

  // Hero
  characterLevel: number;
  rankCode: string;
  rankName: string;
  lifetimeXp: number;
  tierXp: number;
  tierRequired: number;
  tierProgress: number;
  xpToNextLevel: number;
  harmonyScore: number;
  overallProgress: number;

  // Today
  commitments: Commitment[];
  commitmentsDone: number;
  commitmentsTotal: number;
  commitmentsXp: number;
  remainingLabel: string;

  priorities: PriorityItem[];
  mission: MissionSummary | null;
  focus: FocusSummary;
  challenge: ChallengeSummary;
  momentum: Momentum;
  enemies: EnemyTrack[];
  snapshots: VectorSnapshot[];
  ledger: LedgerEntry[];
  todayXp: number;
  deadlines: DeadlineItem[];
}

/* ════════════════════════════════════════════════════════════════════════
   HELPERS
   ════════════════════════════════════════════════════════════════════════ */

function localDateKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return habitDateKey(date);
}

function formatDay(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
}

function formatDayShort(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function weekdayLetter(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'narrow' }).toUpperCase();
}

function formatLongDate(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long',
  });
}

function formatNumber(value: number, precision = 0): string {
  return new Intl.NumberFormat('en-GB', {
    maximumFractionDigits: precision,
    minimumFractionDigits: 0,
  }).format(value);
}

function greetingFor(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function unitIs(unit: string | null, ...values: string[]): boolean {
  const normalised = (unit ?? '').trim().toLowerCase();
  return values.some(value => normalised === value);
}

function minutesFromHabit(habit: Habit, amount: number): number {
  return unitIs(habit.target_unit, 'h', 'hr', 'hrs', 'hour', 'hours') ? amount * 60 : amount;
}

function isDurationHabit(habit: Habit): boolean {
  return unitIs(habit.target_unit, 'min', 'mins', 'minute', 'minutes', 'h', 'hr', 'hrs', 'hour', 'hours');
}

function isPageHabit(habit: Habit): boolean {
  return unitIs(habit.target_unit, 'page', 'pages');
}

function isHydrationHabit(habit: Habit): boolean {
  return unitIs(habit.target_unit, 'ml', 'millilitre', 'millilitres', 'milliliter', 'milliliters', 'l', 'litre', 'litres', 'liter', 'liters');
}

function hydrationMl(habit: Habit, amount: number): number {
  return unitIs(habit.target_unit, 'l', 'litre', 'litres', 'liter', 'liters') ? amount * 1000 : amount;
}

function dueLabelFor(dueDate: string | null): string | null {
  if (!dueDate) return null;
  const key = dueDate.slice(0, 10);
  const left = questDaysLeft(dueDate);
  if (left == null) return formatDayShort(key);
  if (left === 0) return `Due today · ${formatDayShort(key)}`;
  if (left === 1) return `Due tomorrow · ${formatDayShort(key)}`;
  if (left < 0) return `${Math.abs(left)}d overdue · ${formatDayShort(key)}`;
  return `Due ${formatDayShort(key)}`;
}

function createdOnOrBefore(habit: Habit, key: string): boolean {
  const created = habit.created_at ? localDateKey(habit.created_at) : '';
  return !created || created <= key;
}

function targetMinutesFor(habit: Habit): number {
  const value = targetFor(habit);
  return isDurationHabit(habit) ? Math.round(minutesFromHabit(habit, value)) : 0;
}

/* ════════════════════════════════════════════════════════════════════════
   TODAY'S COMMITMENTS
   ════════════════════════════════════════════════════════════════════════ */

function habitCommitments(data: CharacterData, today: string): Commitment[] {
  const map = checkInMap(data.base.checkIns);
  const dueHabits = data.base.habits.filter(habit =>
    habit.status === 'active' && habit.kind !== 'enemy'
    && createdOnOrBefore(habit, today) && isDue(habit, today),
  );

  return dueHabits.map(habit => {
    const checkIn = checkInFor(habit.id, today, map);
    const done = isComplete(checkIn);
    const target = habit.target_value ?? null;
    const value = checkIn ? completionValue(habit, checkIn) : 0;
    const parts = [scheduleLabel(habit)];
    const time = formatTime(habit.schedule_time);
    if (time) parts.push(time);
    if (target && habit.target_unit) parts.push(`Target ${target} ${habit.target_unit}`);

    return {
      key: `habit:${habit.id}`,
      kind: 'habit' as const,
      refId: habit.id,
      title: habit.name,
      meta: parts.join(' • '),
      vector: habit.vector,
      xp: habitXp(habit),
      state: done ? 'done' : 'open',
      done,
      actionable: true,
      value: done ? null : (value > 0 ? value : null),
      target: done ? null : target,
      unit: done ? null : habit.target_unit,
    };
  });
}

function taskCommitments(data: CharacterData, today: string): Commitment[] {
  return data.base.tasks
    .filter(ref => {
      const due = ref.task.due_date?.slice(0, 10) ?? null;
      const completed = ref.task.completed_at ? localDateKey(ref.task.completed_at) : null;
      return due === today || completed === today;
    })
    .map(ref => {
      const done = ref.task.status === 'completed';
      const skipped = ref.task.status === 'skipped';
      const overdue = isTaskOverdue(ref.task.due_date, ref.task.status);
      const state: CommitmentState = done
        ? 'done'
        : skipped
          ? 'blocked'
          : overdue
            ? 'overdue'
            : 'open';
      const planLabel = ref.plan && !ref.plan.is_unassigned ? ref.plan.title : ref.quest.title;
      return {
        key: `task:${ref.task.id}`,
        kind: 'task' as const,
        refId: ref.task.id,
        title: ref.task.title,
        meta: `${planLabel} • Priority ${ref.task.priority}`,
        vector: ref.quest.vector,
        xp: taskXp(ref.task),
        state,
        done,
        actionable: !done && !skipped,
        value: null,
        target: null,
        unit: null,
      };
    });
}

function buildCommitments(data: CharacterData, today: string): Commitment[] {
  const all = [...habitCommitments(data, today), ...taskCommitments(data, today)];
  const order: Record<CommitmentState, number> = { overdue: 0, open: 1, scheduled: 2, blocked: 3, done: 4 };
  return all.sort((a, b) => {
    if (order[a.state] !== order[b.state]) return order[a.state] - order[b.state];
    return a.title.localeCompare(b.title);
  });
}

/* ════════════════════════════════════════════════════════════════════════
   PRIORITIES
   ════════════════════════════════════════════════════════════════════════ */

function buildPriorities(data: CharacterData, limit = 3): PriorityItem[] {
  return data.base.tasks
    .filter(ref => ref.task.status !== 'completed' && ref.task.status !== 'skipped')
    .map(ref => ({
      taskId: ref.task.id,
      questId: ref.quest.id,
      title: ref.task.title,
      vector: ref.quest.vector,
      priority: ref.task.priority,
      questTitle: ref.quest.title,
      dueLabel: dueLabelFor(ref.task.due_date),
      xp: taskXp(ref.task),
      overdue: isTaskOverdue(ref.task.due_date, ref.task.status),
    }))
    .sort((a, b) => {
      if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
      if (a.priority !== b.priority) return a.priority - b.priority;
      return (a.dueLabel ?? '~').localeCompare(b.dueLabel ?? '~');
    })
    .slice(0, limit);
}

/* ════════════════════════════════════════════════════════════════════════
   ACTIVE MISSION
   ════════════════════════════════════════════════════════════════════════ */

function pickActiveQuest(quests: Quest[]): Quest | null {
  const active = quests.filter(quest => quest.status === 'active');
  if (active.length === 0) return null;
  return [...active].sort((a, b) => {
    const aInProgress = (a.stats?.inProgressTasks ?? 0) > 0 ? 0 : 1;
    const bInProgress = (b.stats?.inProgressTasks ?? 0) > 0 ? 0 : 1;
    if (aInProgress !== bInProgress) return aInProgress - bInProgress;
    const aDue = a.deadline ?? '9999-12-31';
    const bDue = b.deadline ?? '9999-12-31';
    return aDue.localeCompare(bDue);
  })[0];
}

function stageState(plan: Plan, ordered: Plan[]): MissionStageState {
  const done = plan.status === 'completed'
    || ((plan.tasks?.length ?? 0) > 0 && (plan.tasks ?? []).every(task => task.status === 'completed'));
  if (done) return 'completed';
  if (plan.locked) return 'locked';
  if (plan.is_active) return 'active';
  const index = ordered.findIndex(item => item.id === plan.id);
  const previous = index > 0 ? ordered[index - 1] : null;
  if (previous && previous.status !== 'completed') return 'upcoming';
  return 'upcoming';
}

function firstOpenTask(quest: Quest): { task: Task; plan: Plan | null } | null {
  const plans = (quest.plans ?? []).filter(plan => !plan.is_unassigned).sort((a, b) => a.ordering - b.ordering);
  for (const plan of plans) {
    const task = (plan.tasks ?? [])
      .filter(item => item.status !== 'completed' && item.status !== 'skipped')
      .sort((a, b) => a.priority - b.priority)[0];
    if (task) return { task, plan };
  }
  const orphan = (quest.plans ?? [])
    .filter(plan => plan.is_unassigned)
    .flatMap(plan => plan.tasks ?? [])
    .filter(item => item.status !== 'completed' && item.status !== 'skipped')
    .sort((a, b) => a.priority - b.priority)[0];
  return orphan ? { task: orphan, plan: null } : null;
}

function buildMission(quests: Quest[]): MissionSummary | null {
  const quest = pickActiveQuest(quests);
  if (!quest) return null;

  const ordered = (quest.plans ?? [])
    .filter(plan => !plan.is_unassigned)
    .sort((a, b) => a.ordering - b.ordering);

  const stages: MissionStage[] = ordered.map((plan, index) => {
    const tasks = plan.tasks ?? [];
    const tasksDone = tasks.filter(task => task.status === 'completed').length;
    const progress = tasks.length > 0
      ? Math.round((tasksDone / tasks.length) * 100)
      : (plan.status === 'completed' ? 100 : 0);
    return {
      id: plan.id,
      index: index + 1,
      title: plan.title,
      state: stageState(plan, ordered),
      progress,
      tasksDone,
      tasksTotal: tasks.length,
      dueLabel: plan.due_date ? formatDayShort(plan.due_date.slice(0, 10)) : null,
    };
  });

  const next = firstOpenTask(quest);
  const deadlineKey = quest.deadline?.slice(0, 10) ?? null;

  return {
    id: quest.id,
    title: quest.title,
    vector: quest.vector,
    goal: quest.goal,
    deadlineLabel: deadlineKey ? formatDay(deadlineKey) : null,
    daysLeft: questDaysLeft(quest.deadline),
    atRisk: Boolean(quest.stats && quest.stats.overdueTasks > 0) || (questDaysLeft(quest.deadline) ?? 1) < 0,
    progress: quest.progress ?? 0,
    stages,
    nextAction: next
      ? {
          taskId: next.task.id,
          title: next.task.title,
          dueLabel: dueLabelFor(next.task.due_date),
          xp: taskXp(next.task),
        }
      : null,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   FOCUS
   ════════════════════════════════════════════════════════════════════════ */

function buildFocus(data: CharacterData, view: CharacterView, today: string): FocusSummary {
  const sessionsToday = data.base.focusSessions.filter(session => localDateKey(session.start_time) === today);
  const sessionMinutes = sessionsToday.reduce((total, session) => total + (session.duration_seconds ?? 0) / 60, 0);

  const map = checkInMap(data.base.checkIns);
  const durationHabits = data.base.habits.filter(habit =>
    habit.vector === 'mind' && isDurationHabit(habit) && habit.status === 'active',
  );
  const protocolMinutes = durationHabits
    .filter(habit => isComplete(checkInFor(habit.id, today, map)))
    .reduce((total, habit) => {
      const checkIn = checkInFor(habit.id, today, map)!;
      return total + minutesFromHabit(habit, completionValue(habit, checkIn));
    }, 0);

  const dueDurationHabits = durationHabits.filter(habit => isDue(habit, today) && createdOnOrBefore(habit, today));
  const targetSum = dueDurationHabits.reduce((total, habit) => total + targetMinutesFor(habit), 0);

  // The timer preset follows the closest configured duration target, else 25m.
  const firstTarget = dueDurationHabits.map(targetMinutesFor).find(value => value > 0);
  const timerMinutes = firstTarget && firstTarget <= 60 ? firstTarget : 25;

  return {
    loggedMinutes: Math.round(sessionMinutes + protocolMinutes),
    targetMinutes: targetSum > 0 ? targetSum : null,
    sessionsToday: sessionsToday.length,
    protocolMinutes: Math.round(protocolMinutes),
    timerMinutes,
    hasSource: data.base.focusSessions.length > 0 || durationHabits.length > 0,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   CHALLENGE (cross-vector streak sprint)
   ════════════════════════════════════════════════════════════════════════ */

function buildChallenge(view: CharacterView, target = 7): ChallengeSummary {
  const current = view.currentCrossVectorStreak;
  return {
    currentStreak: current,
    targetStreak: target,
    remaining: Math.max(0, target - current),
    bestStreak: view.bestCrossVectorStreak,
    progress: Math.min(100, Math.round((current / target) * 100)),
  };
}

/* ════════════════════════════════════════════════════════════════════════
   MOMENTUM (7-day punch card + 30-day consistency)
   ════════════════════════════════════════════════════════════════════════ */

function buildMomentum(view: CharacterView, today: string): Momentum {
  const window = view.consistency.slice(-7);
  const days: MomentumDay[] = window.map(day => ({
    date: day.date,
    label: weekdayLetter(day.date),
    mind: day.mind,
    muscle: day.muscle,
    money: day.money,
    isToday: day.date === today,
  }));

  const activeDays = view.consistency.filter(day => day.mind || day.muscle || day.money).length;
  const elapsed = view.consistency.filter(day => day.date <= today).length;

  return {
    days,
    currentStreak: view.currentCrossVectorStreak,
    bestStreak: view.bestCrossVectorStreak,
    successDays: activeDays,
    consistency: elapsed > 0 ? Math.round((activeDays / elapsed) * 100) : null,
    windowDays: view.consistency.length,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ENEMIES (counter-habit tracking)
   ════════════════════════════════════════════════════════════════════════ */

function buildEnemies(data: CharacterData, today: string): EnemyTrack[] {
  const map = checkInMap(data.base.checkIns);

  return data.base.habits
    .filter(habit => habit.kind === 'enemy' && habit.status === 'active')
    .map(habit => {
      const stats = habitStats(habit, data.base.checkIns, today);
      const checkIn = checkInFor(habit.id, today, map);
      const todayState: EnemyTodayState = checkIn?.status === 'completed'
        ? 'resisted'
        : checkIn?.status === 'skipped'
          ? 'gave'
          : 'pending';

      // Won = due days logged as resisted. Lost = due days with no resist log.
      const dueKeys = dueDates(habit, addDays(today, -365), addDays(today, -1));
      const daysWon = dueKeys.filter(key => isComplete(checkInFor(habit.id, key, map))).length;
      const daysLost = dueKeys.length - daysWon;

      return {
        id: habit.id,
        name: habit.name,
        vector: habit.vector,
        trigger: habit.enemy_trigger ?? null,
        counter: habit.enemy_counter ?? null,
        today: todayState,
        resistStreak: stats.currentStreak,
        bestStreak: stats.bestStreak,
        daysWon,
        daysLost,
      };
    })
    .sort((a, b) => b.resistStreak - a.resistStreak || a.name.localeCompare(b.name));
}

/* ════════════════════════════════════════════════════════════════════════
   DAILY SNAPSHOTS
   ════════════════════════════════════════════════════════════════════════ */

function buildSnapshots(data: CharacterData, today: string): VectorSnapshot[] {
  const map = checkInMap(data.base.checkIns);
  const completedToday = (vector: Vector) => data.base.checkIns.filter(checkIn =>
    checkIn.status === 'completed'
    && checkIn.scheduled_date === today
    && data.base.habits.some(habit => habit.id === checkIn.habit_id && habit.vector === vector),
  );

  // ── Muscle: fuel & recovery ─────────────────────────────────────────────
  const mealsToday = data.meals.filter(meal => meal.entry_date.slice(0, 10) === today);
  const caloriesToday = mealsToday.reduce((total, meal) => total + (meal.calories ?? 0), 0);
  const proteinToday = mealsToday.reduce((total, meal) => total + (meal.protein_g ?? 0), 0);
  const sessionsToday = data.base.sessions.filter(session =>
    session.status === 'completed' && localDateKey(session.start_time) === today,
  );
  const setsToday = sessionsToday.reduce((total, session) => total + workingSetCount(session), 0);
  const tonnageToday = sessionsToday.reduce((total, session) => total + sessionTonnage(session), 0);
  const hydrationToday = data.base.habits
    .filter(habit => habit.vector === 'muscle' && isHydrationHabit(habit))
    .reduce((total, habit) => {
      const checkIn = checkInFor(habit.id, today, map);
      if (!isComplete(checkIn)) return total;
      return total + hydrationMl(habit, completionValue(habit, checkIn!));
    }, 0);

  const muscleTiles: SnapshotTile[] = [
    {
      label: 'Calories',
      value: mealsToday.length > 0 ? formatNumber(caloriesToday) : '—',
      unit: mealsToday.length > 0 ? 'kcal' : null,
      hasData: mealsToday.length > 0,
    },
    {
      label: 'Protein',
      value: mealsToday.length > 0 ? formatNumber(proteinToday) : '—',
      unit: mealsToday.length > 0 ? 'g' : null,
      hasData: mealsToday.length > 0,
    },
    {
      label: 'Working sets',
      value: sessionsToday.length > 0 ? formatNumber(setsToday) : '—',
      unit: sessionsToday.length > 0 ? 'sets' : null,
      hasData: sessionsToday.length > 0,
    },
    {
      label: 'Hydration',
      value: hydrationToday > 0 ? formatNumber(hydrationToday) : '—',
      unit: hydrationToday > 0 ? 'ml' : null,
      hasData: hydrationToday > 0,
    },
  ];

  // ── Mind: focus & learning ──────────────────────────────────────────────
  const mindCompleted = completedToday('mind');
  const pagesToday = mindCompleted.reduce((total, checkIn) => {
    const habit = data.base.habits.find(candidate => candidate.id === checkIn.habit_id)!;
    return isPageHabit(habit) ? total + completionValue(habit, checkIn) : total;
  }, 0);
  const durationMinutesToday = mindCompleted.reduce((total, checkIn) => {
    const habit = data.base.habits.find(candidate => candidate.id === checkIn.habit_id)!;
    return isDurationHabit(habit) ? total + minutesFromHabit(habit, completionValue(habit, checkIn)) : total;
  }, 0);
  const focusSessionsToday = data.base.focusSessions.filter(session => localDateKey(session.start_time) === today);
  const focusMinutesToday = focusSessionsToday.reduce((total, session) => total + (session.duration_seconds ?? 0) / 60, 0);
  const deepWorkToday = Math.round(durationMinutesToday + focusMinutesToday);

  const mindTiles: SnapshotTile[] = [
    {
      label: 'Pages read',
      value: pagesToday > 0 ? formatNumber(pagesToday) : '—',
      unit: pagesToday > 0 ? 'pages' : null,
      hasData: pagesToday > 0,
    },
    {
      label: 'Deep work',
      value: deepWorkToday > 0 ? formatNumber(deepWorkToday) : '—',
      unit: deepWorkToday > 0 ? 'min' : null,
      hasData: deepWorkToday > 0,
    },
    {
      label: 'Protocols done',
      value: mindCompleted.length > 0 ? formatNumber(mindCompleted.length) : '—',
      unit: mindCompleted.length > 0 ? 'done' : null,
      hasData: mindCompleted.length > 0,
    },
    {
      label: 'Focus sessions',
      value: focusSessionsToday.length > 0 ? formatNumber(focusSessionsToday.length) : '—',
      unit: focusSessionsToday.length > 0 ? 'sessions' : null,
      hasData: focusSessionsToday.length > 0,
    },
  ];

  // ── Money: career & capital ─────────────────────────────────────────────
  const moneyCompleted = completedToday('money');
  const moneyTasksToday = data.base.tasks.filter(ref =>
    ref.quest.vector === 'money'
    && ref.task.completed_at
    && localDateKey(ref.task.completed_at) === today,
  );
  const moneyQuest = data.base.quests.find(quest => quest.vector === 'money' && quest.status === 'active') ?? null;
  const moneyTiles: SnapshotTile[] = [
    {
      label: 'Protocols done',
      value: moneyCompleted.length > 0 ? formatNumber(moneyCompleted.length) : '—',
      unit: moneyCompleted.length > 0 ? 'done' : null,
      hasData: moneyCompleted.length > 0,
    },
    {
      label: 'Tasks cleared',
      value: moneyTasksToday.length > 0 ? formatNumber(moneyTasksToday.length) : '—',
      unit: moneyTasksToday.length > 0 ? 'tasks' : null,
      hasData: moneyTasksToday.length > 0,
    },
  ];

  const note = (tiles: SnapshotTile[], fallback: string | null): string | null =>
    tiles.some(tile => tile.hasData) ? null : fallback;

  return [
    {
      vector: 'muscle',
      title: 'Muscle · fuel & recovery',
      tiles: muscleTiles,
      note: note(muscleTiles, 'No fuel, hydration or training logged today.'),
    },
    {
      vector: 'mind',
      title: 'Mind · focus & learning',
      tiles: mindTiles,
      note: note(mindTiles, 'No reading, focus or deep-work logged today.'),
    },
    {
      vector: 'money',
      title: 'Money · career & capital',
      tiles: [
        ...moneyTiles,
        {
          label: 'Active goal',
          value: moneyQuest ? moneyQuest.title : '—',
          unit: null,
          hasData: Boolean(moneyQuest),
        },
      ],
      note: note(moneyTiles, moneyQuest ? null : 'No money activity logged today.'),
    },
  ];
}

/* ════════════════════════════════════════════════════════════════════════
   DEADLINES
   ════════════════════════════════════════════════════════════════════════ */

function buildDeadlines(data: CharacterData, limit = 5): DeadlineItem[] {
  const items: DeadlineItem[] = [];

  for (const quest of data.base.quests) {
    if (quest.status !== 'active' || !quest.deadline) continue;
    const left = questDaysLeft(quest.deadline);
    if (left == null) continue;
    items.push({
      id: `quest:${quest.id}`,
      title: quest.title,
      context: 'Quest deadline',
      vector: quest.vector,
      dateLabel: formatDay(quest.deadline.slice(0, 10)),
      daysLeft: left,
      atRisk: left < 0 || Boolean(quest.stats && quest.stats.overdueTasks > 0),
      href: '/quests',
    });
  }

  for (const ref of data.base.tasks) {
    if (ref.task.status === 'completed' || ref.task.status === 'skipped' || !ref.task.due_date) continue;
    const left = questDaysLeft(ref.task.due_date);
    if (left == null || left < 0 || left > 21) continue;
    items.push({
      id: `task:${ref.task.id}`,
      title: ref.task.title,
      context: ref.quest.title,
      vector: ref.quest.vector,
      dateLabel: formatDay(ref.task.due_date.slice(0, 10)),
      daysLeft: left,
      atRisk: isTaskOverdue(ref.task.due_date, ref.task.status),
      href: '/quests',
    });
  }

  return items
    .sort((a, b) => a.daysLeft - b.daysLeft)
    .slice(0, limit);
}

/* ════════════════════════════════════════════════════════════════════════
   MAIN BUILDER
   ════════════════════════════════════════════════════════════════════════ */

export function buildDashboard(
  data: CharacterData,
  view: CharacterView,
  displayName: string,
  today = todayKey(),
): DashboardModel {
  const commitments = buildCommitments(data, today);
  const commitmentsDone = commitments.filter(item => item.done).length;
  const commitmentsXp = commitments.filter(item => item.done).reduce((total, item) => total + item.xp, 0);
  const remaining = commitments.filter(item => item.actionable).length;

  const xpToNextLevel = Math.max(0, view.snapshot.characterTierRequired - view.snapshot.characterTierXp);
  const focus = buildFocus(data, view, today);

  return {
    today,
    todayLabel: formatLongDate(today),
    greeting: greetingFor(new Date().getHours()),
    displayName,

    characterLevel: view.snapshot.characterLevel,
    rankCode: view.snapshot.currentRank.code,
    rankName: view.snapshot.currentRank.name,
    lifetimeXp: view.lifetimeXp,
    tierXp: view.snapshot.characterTierXp,
    tierRequired: view.snapshot.characterTierRequired,
    tierProgress: view.snapshot.characterTierProgress,
    xpToNextLevel,
    harmonyScore: view.snapshot.harmonyScore,
    overallProgress: view.snapshot.characterTierProgress,

    commitments,
    commitmentsDone,
    commitmentsTotal: commitments.length,
    commitmentsXp,
    remainingLabel: remaining === 0
      ? 'All of today’s commitments are done'
      : `${remaining} ${remaining === 1 ? 'commitment' : 'commitments'} remaining today`,

    priorities: buildPriorities(data),
    mission: buildMission(data.base.quests),
    focus,
    challenge: buildChallenge(view),
    momentum: buildMomentum(view, today),
    enemies: buildEnemies(data, today),
    snapshots: buildSnapshots(data, today),
    ledger: view.ledger.slice(0, 6),
    todayXp: view.todayXp,
    deadlines: buildDeadlines(data),
  };
}
