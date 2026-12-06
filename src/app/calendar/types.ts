/**
 * Calendar domain model and metric calculations.
 *
 * Everything shown on the page is derived from dated records that live
 * somewhere else in the product:
 *   - time blocks        → calendar_blocks (created here)
 *   - habit check-ins    → habit_check_ins
 *   - completed tasks    → tasks + missions (quest roadmap)
 *   - workouts           → workout_sessions + workout_sets
 *   - reflections        → daily_reflections (private user content)
 *   - XP ledger rows     → xp_ledger when the account has them
 *
 * No number is hand-entered. Metrics are computed from those records with the
 * published XP rules and are labelled as computed in the UI.
 */

import type { Habit, HabitCheckIn, CheckInMap, Vector } from '@/app/habits/types';
import {
  addDays, checkInFor, checkInMap, dateKey as habitDateKey, isComplete, isDue, parseDateKey,
  todayKey as habitTodayKey,
} from '@/app/habits/types';
import type { Plan, Quest, Task } from '@/app/quests/types';
import { taskXp } from '@/app/quests/xp';
import type { WorkoutSession } from '@/app/workout/types';
import { sessionXP, workingSetCount } from '@/app/workout/types';
import { habitXp } from '@/app/habits/types';

/* ════════════════════════════════════════════════════════════════════════
   RECORD TYPES
   ════════════════════════════════════════════════════════════════════════ */

export type BlockCategory = 'focus' | 'workout' | 'nutrition' | 'money' | 'recovery' | 'admin';
export type BlockStatus = 'scheduled' | 'completed' | 'skipped';
export type RecurrenceRule = '' | 'daily' | 'weekdays' | 'weekly';

export const BLOCK_CATEGORIES: BlockCategory[] = [
  'focus', 'workout', 'nutrition', 'money', 'recovery', 'admin',
];

export const CATEGORY_LABELS: Record<BlockCategory, string> = {
  focus: 'Focus / deep work',
  workout: 'Workout',
  nutrition: 'Nutrition',
  money: 'Money / business',
  recovery: 'Recovery',
  admin: 'Admin',
};

/** Vector accent used for a category. Mirrors the reference colour language. */
export const CATEGORY_VECTOR: Record<BlockCategory, Vector | null> = {
  focus: 'mind',
  workout: 'muscle',
  nutrition: 'muscle',
  money: 'money',
  recovery: 'muscle',
  admin: null,
};

export const RECURRENCE_LABELS: Record<RecurrenceRule, string> = {
  '': 'Does not repeat',
  daily: 'Every day',
  weekdays: 'Every weekday',
  weekly: 'Every week',
};

export type PlannerFilter = 'tasks' | 'habits' | 'focus' | 'workouts' | 'nutrition';

export const PLANNER_FILTERS: Array<{ value: PlannerFilter; label: string }> = [
  { value: 'tasks', label: 'Missions & tasks' },
  { value: 'habits', label: 'Habit streaks' },
  { value: 'focus', label: 'Focus / deep work' },
  { value: 'workouts', label: 'Workouts' },
  { value: 'nutrition', label: 'Nutrition' },
];

export function blockMatchesPlannerFilter(block: CalendarBlock, filter: PlannerFilter): boolean {
  switch (filter) {
    case 'tasks':
      return block.linked_entity_type === 'task' || block.linked_entity_type === 'mission';
    case 'habits':
      return block.linked_entity_type === 'habit';
    case 'focus':
      return block.category === 'focus';
    case 'workouts':
      return block.category === 'workout';
    case 'nutrition':
      return block.category === 'nutrition';
    default:
      return true;
  }
}

export interface CalendarBlock {
  id: string;
  user_id: string;
  title: string;
  /** ISO timestamp with timezone. */
  start_time: string;
  /** ISO timestamp with timezone. */
  end_time: string;
  timezone: string;
  linked_entity_type: 'task' | 'habit' | 'mission' | 'workout' | null;
  linked_entity_id: string | null;
  category: BlockCategory;
  status: BlockStatus;
  recurrence_rule: RecurrenceRule;
  created_at: string;
  updated_at: string;
  /** True when the row only exists in this browser (offline fallback). */
  local?: boolean;
}

export interface DailyReflection {
  id: string;
  user_id: string;
  reflection_date: string;
  reflection_text: string | null;
  energy_level: number | null;
  mood_score: number | null;
  created_at: string;
  updated_at: string;
  local?: boolean;
}

export interface FocusSession {
  id: string;
  start_time: string;
  end_time: string | null;
  duration_seconds: number | null;
  category: string | null;
  related_task_id: string | null;
  related_mission_id: string | null;
  interruption_count: number;
  notes: string | null;
}

/** A row from `xp_ledger` (authoritative when the account has any). */
export interface XpLedgerRow {
  id: string;
  vector: Vector;
  source_type: string;
  source_id: string | null;
  amount: number;
  explanation: string | null;
  created_at: string;
}

export interface TaskRef {
  task: Task;
  quest: Quest;
  plan: Plan | null;
}

/** Selectable canonical record in the block dialog. */
export interface LinkOption {
  value: string;
  label: string;
  group: string;
  category: BlockCategory;
  title: string;
}

/** A time block placed on a specific date (recurrence expanded). */
export interface BlockOccurrence extends CalendarBlock {
  /** Stable key: `<block id>@<YYYY-MM-DD>`. */
  key: string;
  date: string;
  base_start_time: string;
  base_end_time: string;
}

export type BlockVisualStatus = 'scheduled' | 'completed' | 'skipped' | 'overdue';

export interface LedgerEntry {
  id: string;
  date: string;
  at: string;
  vector: Vector;
  label: string;
  detail: string | null;
  amount: number;
  source_type: 'task' | 'habit' | 'workout' | 'ledger';
  source_id: string | null;
  href: string | null;
  computed: boolean;
}

export interface CalendarData {
  blocks: CalendarBlock[];
  reflections: DailyReflection[];
  quests: Quest[];
  tasks: TaskRef[];
  habits: Habit[];
  checkIns: HabitCheckIn[];
  sessions: WorkoutSession[];
  focusSessions: FocusSession[];
  ledger: XpLedgerRow[];
  /** `demo` = seeded local store, `cloud` = Supabase, `local` = offline overlay. */
  storage: 'demo' | 'cloud' | 'local';
  /** True when `ledger` came from xp_ledger rather than being derived. */
  ledgerAuthoritative: boolean;
}

/* ════════════════════════════════════════════════════════════════════════
   DATE HELPERS — all keys are local calendar days (YYYY-MM-DD)
   ════════════════════════════════════════════════════════════════════════ */

export function dateKey(date: Date): string {
  return habitDateKey(date);
}

export function todayKey(): string {
  return habitTodayKey();
}

export function addDaysKey(key: string, offset: number): string {
  return addDays(key, offset);
}

export function weekdayIndex(key: string): number {
  // Monday = 0 … Sunday = 6
  return (parseDateKey(key).getDay() + 6) % 7;
}

export function startOfWeek(key: string): string {
  return addDays(key, -weekdayIndex(key));
}

export function endOfWeek(key: string): string {
  return addDays(startOfWeek(key), 6);
}

export function startOfMonth(key: string): string {
  const d = parseDateKey(key);
  return dateKey(new Date(d.getFullYear(), d.getMonth(), 1));
}

export function endOfMonth(key: string): string {
  const d = parseDateKey(key);
  return dateKey(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

export function daysBetween(start: string, end: string): string[] {
  const out: string[] = [];
  let cursor = start;
  let guard = 0;
  while (cursor <= end && guard < 4000) {
    out.push(cursor);
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return out;
}

export function isFutureKey(key: string, today = todayKey()): boolean {
  return key > today;
}

export function formatDateFull(key: string): string {
  return parseDateKey(key).toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
}

export function formatDateShort(key: string): string {
  return parseDateKey(key).toLocaleDateString('en-GB', {
    weekday: 'short', day: '2-digit', month: 'short', year: 'numeric',
  });
}

export function formatDateCompact(key: string): string {
  return parseDateKey(key).toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

export function formatDayMonth(key: string): string {
  return parseDateKey(key).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

export function formatWeekday(key: string): string {
  return parseDateKey(key).toLocaleDateString('en-GB', { weekday: 'short' });
}

export const MONTH_LABELS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
export const WEEKDAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function formatClockTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function formatClockTime12(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true });
}

export function formatTimeRange(startIso: string, endIso: string): string {
  return `${formatClockTime(startIso)} – ${formatClockTime(endIso)}`;
}

export function minutesFromMidnight(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

/** Build a Date on `key` at the local wall-clock time of `reference`. */
export function atDate(referenceIso: string, key: string): Date {
  const ref = new Date(referenceIso);
  const day = parseDateKey(key);
  day.setHours(ref.getHours(), ref.getMinutes(), ref.getSeconds(), 0);
  return day;
}

/** ISO timestamp for a local wall-clock time on a date key. */
export function isoAt(key: string, time: string): string {
  const [h, m] = time.split(':').map(Number);
  const d = parseDateKey(key);
  d.setHours(h || 0, m || 0, 0, 0);
  return d.toISOString();
}

export function formatDurationMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe} min`;
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

export function formatHoursDecimal(minutes: number): string {
  return `${(minutes / 60).toFixed(2)} hrs`;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-GB').format(Math.round(value));
}

export function compactNumber(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1000) return `${(value / 1000).toFixed(1)}K`;
  return formatNumber(value);
}

export function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function utcOffsetLabel(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '−';
  const hours = Math.floor(Math.abs(offset) / 60);
  const minutes = Math.abs(offset) % 60;
  return `UTC${sign}${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/* ════════════════════════════════════════════════════════════════════════
   BLOCKS
   ════════════════════════════════════════════════════════════════════════ */

export function vectorForCategory(category: BlockCategory): Vector | null {
  return CATEGORY_VECTOR[category] ?? null;
}

export function categoryOf(value: string | null | undefined): BlockCategory {
  return BLOCK_CATEGORIES.includes(value as BlockCategory) ? (value as BlockCategory) : 'admin';
}

export function blockMatchesRecurrence(rule: RecurrenceRule, baseDate: string, date: string): boolean {
  if (!rule) return date === baseDate;
  if (date < baseDate) return false;
  if (rule === 'daily') return true;
  if (rule === 'weekdays') return weekdayIndex(date) <= 4;
  return weekdayIndex(date) === weekdayIndex(baseDate);
}

/** Expand recurring blocks into dated occurrences inside a range. */
export function expandBlocks(blocks: CalendarBlock[], from: string, to: string): BlockOccurrence[] {
  const out: BlockOccurrence[] = [];
  for (const block of blocks) {
    const baseDate = dateKey(new Date(block.start_time));
    for (const date of daysBetween(from, to)) {
      if (!blockMatchesRecurrence(block.recurrence_rule, baseDate, date)) continue;
      const start = atDate(block.start_time, date);
      const end = atDate(block.end_time, date);
      out.push({
        ...block,
        key: `${block.id}@${date}`,
        date,
        base_start_time: block.start_time,
        base_end_time: block.end_time,
        start_time: start.toISOString(),
        end_time: end.toISOString(),
      });
    }
  }
  return out.sort((a, b) => a.start_time.localeCompare(b.start_time));
}

export function visualStatus(block: CalendarBlock, now = new Date()): BlockVisualStatus {
  if (block.status === 'completed') return 'completed';
  if (block.status === 'skipped') return 'skipped';
  return new Date(block.end_time).getTime() < now.getTime() ? 'overdue' : 'scheduled';
}

/** Ids of occurrences that overlap. Does not move anything. */
export function findConflicts(occurrences: BlockOccurrence[]): Set<string> {
  const conflicts = new Set<string>();
  for (let i = 0; i < occurrences.length; i += 1) {
    const a = occurrences[i];
    const aStart = new Date(a.start_time).getTime();
    const aEnd = new Date(a.end_time).getTime();
    for (let j = i + 1; j < occurrences.length; j += 1) {
      const b = occurrences[j];
      const bStart = new Date(b.start_time).getTime();
      const bEnd = new Date(b.end_time).getTime();
      if (aStart < bEnd && bStart < aEnd) {
        conflicts.add(a.key);
        conflicts.add(b.key);
      }
    }
  }
  return conflicts;
}

/* ════════════════════════════════════════════════════════════════════════
   FLATTENING
   ════════════════════════════════════════════════════════════════════════ */

export function flattenTasks(quests: Quest[]): TaskRef[] {
  const out: TaskRef[] = [];
  for (const quest of quests) {
    const plans = quest.plans ?? [];
    const seen = new Set<string>();
    for (const plan of plans) {
      for (const task of plan.tasks ?? []) {
        if (seen.has(task.id)) continue;
        seen.add(task.id);
        out.push({ task, quest, plan });
      }
    }
  }
  return out;
}

export function taskDate(ref: TaskRef): string | null {
  if (ref.task.completed_at) return dateKey(new Date(ref.task.completed_at));
  if (ref.task.due_date) return ref.task.due_date.slice(0, 10);
  return null;
}

export function taskCompletedDate(ref: TaskRef): string | null {
  return ref.task.completed_at ? dateKey(new Date(ref.task.completed_at)) : null;
}

/* ════════════════════════════════════════════════════════════════════════
   LEDGER
   ════════════════════════════════════════════════════════════════════════ */

const HREF_BY_SOURCE: Record<string, string> = {
  task: '/quests',
  habit: '/habits',
  workout: '/workout',
};

function ledgerRowsToEntries(rows: XpLedgerRow[]): LedgerEntry[] {
  return rows.map(row => {
    const at = row.created_at;
    return {
      id: row.id,
      date: dateKey(new Date(at)),
      at,
      vector: row.vector,
      label: row.explanation || row.source_type.replace(/_/g, ' '),
      detail: row.source_type.replace(/_/g, ' '),
      amount: row.amount,
      source_type: 'ledger' as const,
      source_id: row.source_id,
      href: HREF_BY_SOURCE[row.source_type] ?? null,
      computed: false,
    };
  });
}

/**
 * XP actually earned from records. Uses xp_ledger when the account has rows;
 * otherwise recomputes with the published rules:
 *   task XP by priority (80/50/25), habit XP (25 non-negotiable / 20 habit),
 *   workout XP (10 per completed working set).
 */
export function buildLedger(data: CalendarData): LedgerEntry[] {
  if (data.ledgerAuthoritative && data.ledger.length > 0) {
    return ledgerRowsToEntries(data.ledger);
  }

  const entries: LedgerEntry[] = [];

  for (const ref of data.tasks) {
    const key = taskCompletedDate(ref);
    if (!key || !ref.task.completed_at) continue;
    const amount = taskXp(ref.task);
    if (amount <= 0) continue;
    entries.push({
      id: `task:${ref.task.id}`,
      date: key,
      at: ref.task.completed_at,
      vector: ref.quest.vector,
      label: ref.task.title,
      detail: ref.quest.title,
      amount,
      source_type: 'task',
      source_id: ref.task.id,
      href: '/quests',
      computed: true,
    });
  }

  const habitById = new Map(data.habits.map(habit => [habit.id, habit]));
  for (const checkIn of data.checkIns) {
    if (checkIn.status !== 'completed') continue;
    const habit = habitById.get(checkIn.habit_id);
    // Enemies are tracked, not rewarded: resisting one never credits XP.
    if (!habit || habit.kind === 'enemy') continue;
    const amount = habitXp(habit);
    if (amount <= 0) continue;
    entries.push({
      id: `habit:${checkIn.habit_id}:${checkIn.scheduled_date}`,
      date: checkIn.scheduled_date,
      at: isoAt(checkIn.scheduled_date, habit.schedule_time || '06:00'),
      vector: habit.vector,
      label: habit.name,
      detail: 'Habit check-in',
      amount,
      source_type: 'habit',
      source_id: habit.id,
      href: '/habits',
      computed: true,
    });
  }

  for (const session of data.sessions) {
    if (session.status !== 'completed') continue;
    const amount = sessionXP(session);
    if (amount <= 0) continue;
    const key = dateKey(new Date(session.start_time));
    entries.push({
      id: `workout:${session.id}`,
      date: key,
      at: session.start_time,
      vector: 'muscle',
      label: session.name,
      detail: `${session.exercises.length} exercises · ${workingSetCount(session)} working sets`,
      amount,
      source_type: 'workout',
      source_id: session.id,
      href: '/workout',
      computed: true,
    });
  }

  return entries.sort((a, b) => a.at.localeCompare(b.at));
}

/* ════════════════════════════════════════════════════════════════════════
   CALENDAR MODEL — one pass over the records for a date range
   ════════════════════════════════════════════════════════════════════════ */

export interface DayActivity {
  count: number;
  xp: number;
  vectors: Set<Vector>;
}

export interface CalendarModel {
  from: string;
  to: string;
  data: CalendarData;
  occurrences: BlockOccurrence[];
  blocksByDate: Map<string, BlockOccurrence[]>;
  tasksByDate: Map<string, TaskRef[]>;
  sessionsByDate: Map<string, WorkoutSession[]>;
  checkInMap: CheckInMap;
  reflectionsByDate: Map<string, DailyReflection>;
  ledger: LedgerEntry[];
  ledgerByDate: Map<string, LedgerEntry[]>;
  activity: Map<string, DayActivity>;
}

function pushMap<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key) ?? [];
  list.push(value);
  map.set(key, list);
}

export function buildModel(data: CalendarData, from: string, to: string): CalendarModel {
  const occurrences = expandBlocks(data.blocks, from, to);
  const blocksByDate = new Map<string, BlockOccurrence[]>();
  for (const occurrence of occurrences) pushMap(blocksByDate, occurrence.date, occurrence);

  const tasksByDate = new Map<string, TaskRef[]>();
  for (const ref of data.tasks) {
    const due = ref.task.due_date?.slice(0, 10) ?? null;
    const completed = taskCompletedDate(ref);
    if (due && due >= from && due <= to) pushMap(tasksByDate, due, ref);
    if (completed && completed !== due && completed >= from && completed <= to) {
      pushMap(tasksByDate, completed, ref);
    }
  }

  const sessionsByDate = new Map<string, WorkoutSession[]>();
  for (const session of data.sessions) {
    const key = dateKey(new Date(session.start_time));
    if (key >= from && key <= to) pushMap(sessionsByDate, key, session);
  }

  const reflectionsByDate = new Map<string, DailyReflection>();
  for (const reflection of data.reflections) {
    const key = reflection.reflection_date.slice(0, 10);
    if (key >= from && key <= to) reflectionsByDate.set(key, reflection);
  }

  const ledger = buildLedger(data).filter(entry => entry.date >= from && entry.date <= to);
  const ledgerByDate = new Map<string, LedgerEntry[]>();
  for (const entry of ledger) pushMap(ledgerByDate, entry.date, entry);

  const activity = new Map<string, DayActivity>();
  const bump = (key: string, vector: Vector | null, xp = 0) => {
    if (key < from || key > to) return;
    const current = activity.get(key) ?? { count: 0, xp: 0, vectors: new Set<Vector>() };
    current.count += 1;
    current.xp += xp;
    if (vector) current.vectors.add(vector);
    activity.set(key, current);
  };

  for (const occurrence of occurrences) bump(occurrence.date, vectorForCategory(occurrence.category));
  for (const checkIn of data.checkIns) {
    if (checkIn.status !== 'completed') continue;
    const habit = data.habits.find(h => h.id === checkIn.habit_id);
    // Enemies are tracked on the Dashboard, not counted as vector activity.
    if (!habit || habit.kind === 'enemy') continue;
    bump(checkIn.scheduled_date.slice(0, 10), habit.vector);
  }
  for (const entry of ledger) {
    if (entry.source_type === 'task' || entry.source_type === 'workout') {
      const current = activity.get(entry.date);
      if (current) {
        current.count += 1;
      } else {
        bump(entry.date, entry.vector);
      }
    }
  }
  for (const reflection of data.reflections) bump(reflection.reflection_date.slice(0, 10), null);

  return {
    from,
    to,
    data,
    occurrences,
    blocksByDate,
    tasksByDate,
    sessionsByDate,
    checkInMap: checkInMap(data.checkIns),
    reflectionsByDate,
    ledger,
    ledgerByDate,
    activity,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   DAY STATS
   ════════════════════════════════════════════════════════════════════════ */

export interface DayStats {
  key: string;
  blocks: BlockOccurrence[];
  dueHabits: Habit[];
  habitHits: Habit[];
  tasks: TaskRef[];
  tasksCompleted: TaskRef[];
  sessions: WorkoutSession[];
  reflection: DailyReflection | null;
  ledger: LedgerEntry[];
  xpTotal: number;
  xpByVector: Record<Vector, number>;
  commitmentsTotal: number;
  commitmentsHit: number;
  logs: number;
  activityCount: number;
  activeVectors: Vector[];
  categoryMinutes: Record<BlockCategory, number>;
  scheduledMinutes: number;
  conflicts: Set<string>;
}

export function emptyCategoryMinutes(): Record<BlockCategory, number> {
  return { focus: 0, workout: 0, nutrition: 0, money: 0, recovery: 0, admin: 0 };
}

export function habitCreatedOnOrBefore(habit: Habit, key: string): boolean {
  if (!habit.created_at) return true;
  return dateKey(new Date(habit.created_at)) <= key;
}

export function dayStats(model: CalendarModel, key: string): DayStats {
  const blocks = [...(model.blocksByDate.get(key) ?? [])];
  const dueHabits = model.data.habits.filter(habit =>
    habit.status === 'active' && habit.kind !== 'enemy'
    && habitCreatedOnOrBefore(habit, key) && isDue(habit, key),
  );
  const habitHits = dueHabits.filter(habit => isComplete(checkInFor(habit.id, key, model.checkInMap)));

  const taskRefs = model.tasksByDate.get(key) ?? [];
  const tasksCompleted = taskRefs.filter(ref => taskCompletedDate(ref) === key);

  const sessions = (model.sessionsByDate.get(key) ?? []).filter(s => s.status === 'completed');
  const reflection = model.reflectionsByDate.get(key) ?? null;
  const ledger = model.ledgerByDate.get(key) ?? [];

  const xpByVector: Record<Vector, number> = { mind: 0, muscle: 0, money: 0 };
  for (const entry of ledger) xpByVector[entry.vector] += entry.amount;
  const xpTotal = xpByVector.mind + xpByVector.muscle + xpByVector.money;

  // Commitments: every due habit, plus blocks that are not a second copy of a
  // linked habit. This keeps the hit rate from double-counting.
  const linkedHabitIds = new Set(
    blocks.filter(b => b.linked_entity_type === 'habit' && b.linked_entity_id).map(b => b.linked_entity_id as string),
  );
  const blockCommitments = blocks.filter(b =>
    !(b.linked_entity_type === 'habit' && b.linked_entity_id && dueHabits.some(h => h.id === b.linked_entity_id)),
  );
  const commitmentsTotal = dueHabits.length + blockCommitments.length;
  const commitmentsHit = habitHits.length + blockCommitments.filter(b => b.status === 'completed').length;

  const categoryMinutes = emptyCategoryMinutes();
  for (const block of blocks) {
    const minutes = Math.max(0, (new Date(block.end_time).getTime() - new Date(block.start_time).getTime()) / 60000);
    categoryMinutes[block.category] += minutes;
  }
  const scheduledMinutes = Object.values(categoryMinutes).reduce((a, b) => a + b, 0);

  const completedBlocks = blocks.filter(b => b.status === 'completed').length;
  const completedTasks = tasksCompleted.length;
  const logs = completedBlocks + habitHits.length + completedTasks + sessions.length + (reflection ? 1 : 0);
  const activity = model.activity.get(key)?.count ?? 0;

  const activeVectors = new Set<Vector>();
  for (const block of blocks) {
    const v = vectorForCategory(block.category);
    if (v) activeVectors.add(v);
  }
  for (const habit of habitHits) activeVectors.add(habit.vector);
  for (const ref of tasksCompleted) activeVectors.add(ref.quest.vector);
  if (sessions.length) activeVectors.add('muscle');

  return {
    key,
    blocks,
    dueHabits,
    habitHits,
    tasks: taskRefs,
    tasksCompleted,
    sessions,
    reflection,
    ledger,
    xpTotal,
    xpByVector,
    commitmentsTotal,
    commitmentsHit,
    logs,
    activityCount: activity,
    activeVectors: (['mind', 'muscle', 'money'] as Vector[]).filter(v => activeVectors.has(v)),
    categoryMinutes,
    scheduledMinutes,
    conflicts: findConflicts(blocks),
  };
}

/* ════════════════════════════════════════════════════════════════════════
   RANGE STATS
   ════════════════════════════════════════════════════════════════════════ */

export interface RangeStats {
  from: string;
  to: string;
  days: string[];
  activeDays: number;
  elapsedDays: number;
  records: number;
  xpTotal: number;
  xpByVector: Record<Vector, number>;
  commitmentsTotal: number;
  commitmentsHit: number;
  workouts: number;
  tasksCompleted: number;
  habitHits: number;
  blocksCompleted: number;
  reflections: number;
  streak: number;
  bestStreak: number;
  byDay: Array<{
    key: string;
    activity: number;
    xp: number;
    commitmentsHit: number;
    commitmentsTotal: number;
    logs: number;
  }>;
}

export function rangeStats(model: CalendarModel, activityThreshold = 1): RangeStats {
  const days = daysBetween(model.from, model.to);
  const today = todayKey();
  const xpByVector: Record<Vector, number> = { mind: 0, muscle: 0, money: 0 };
  for (const entry of model.ledger) xpByVector[entry.vector] += entry.amount;

  const byDay = days.map(key => {
    const stats = dayStats(model, key);
    return {
      key,
      activity: model.activity.get(key)?.count ?? 0,
      xp: stats.xpTotal,
      commitmentsHit: stats.commitmentsHit,
      commitmentsTotal: stats.commitmentsTotal,
      logs: stats.logs,
    };
  });

  const activeKeys = byDay.filter(day => day.activity >= activityThreshold).map(day => day.key);
  const activeSet = new Set(activeKeys);

  // Current streak counts back from the anchor (today when inside range).
  const anchor = today >= model.from && today <= model.to ? today : model.to;
  let streak = 0;
  let cursor = anchor;
  let guard = 0;
  while (activeSet.has(cursor) && guard < 400) {
    streak += 1;
    cursor = addDays(cursor, -1);
    guard += 1;
  }

  let bestStreak = 0;
  let run = 0;
  for (const key of days) {
    if (activeSet.has(key)) {
      run += 1;
      bestStreak = Math.max(bestStreak, run);
    } else {
      run = 0;
    }
  }

  const commitmentsTotal = byDay.reduce((sum, day) => sum + day.commitmentsTotal, 0);
  const commitmentsHit = byDay.reduce((sum, day) => sum + day.commitmentsHit, 0);
  const elapsedDays = days.filter(key => key <= today).length;

  let tasksCompleted = 0;
  let habitHits = 0;
  let blocksCompleted = 0;
  for (const key of days) {
    const stats = dayStats(model, key);
    tasksCompleted += stats.tasksCompleted.length;
    habitHits += stats.habitHits.length;
    blocksCompleted += stats.blocks.filter(b => b.status === 'completed').length;
  }

  return {
    from: model.from,
    to: model.to,
    days,
    activeDays: activeKeys.length,
    elapsedDays,
    records: byDay.reduce((sum, day) => sum + day.activity, 0),
    xpTotal: xpByVector.mind + xpByVector.muscle + xpByVector.money,
    xpByVector,
    commitmentsTotal,
    commitmentsHit,
    workouts: model.data.sessions.filter(session => {
      const key = dateKey(new Date(session.start_time));
      return session.status === 'completed' && key >= model.from && key <= model.to;
    }).length,
    tasksCompleted,
    habitHits,
    blocksCompleted,
    reflections: model.data.reflections.filter(r => r.reflection_date >= model.from && r.reflection_date <= model.to).length,
    streak,
    bestStreak,
    byDay,
  };
}

export function hitRate(stats: { commitmentsHit: number; commitmentsTotal: number }): number | null {
  if (stats.commitmentsTotal <= 0) return null;
  return Math.round((stats.commitmentsHit / stats.commitmentsTotal) * 100);
}

export function gradeFor(rate: number | null): string {
  if (rate == null) return '—';
  if (rate >= 95) return 'A+';
  if (rate >= 90) return 'A';
  if (rate >= 80) return 'B';
  if (rate >= 70) return 'C';
  if (rate >= 60) return 'D';
  return 'E';
}

export function streakLabel(streak: number): string {
  return `${streak} ${streak === 1 ? 'day' : 'days'}`;
}

export function reflectionParts(text: string | null): { win: string; tune: string } {
  if (!text) return { win: '', tune: '' };
  const marker = 'WHAT TO TUNE';
  const index = text.toUpperCase().indexOf(marker);
  if (index === -1) return { win: text, tune: '' };
  const win = text.slice(0, index).replace(/WHAT WENT WELL[^\n]*/i, '').trim();
  const tune = text.slice(index + marker.length).replace(/^\s*[:\-]?\s*/, '').trim();
  return { win, tune };
}

export function composeReflection(win: string, tune: string): string {
  const parts: string[] = [];
  if (win.trim()) parts.push(`WHAT WENT WELL (THE WIN)\n${win.trim()}`);
  if (tune.trim()) parts.push(`WHAT TO TUNE / IMPROVE\n${tune.trim()}`);
  return parts.join('\n\n');
}

export function reflectionTimestamp(reflection: DailyReflection | null): string {
  if (!reflection?.updated_at) return '';
  const d = new Date(reflection.updated_at);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} · ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

/* ════════════════════════════════════════════════════════════════════════
   DAY CHRONOLOGY
   ════════════════════════════════════════════════════════════════════════ */

export interface ChronologyItem {
  id: string;
  at: string;
  timeLabel: string;
  title: string;
  detail: string;
  vector: Vector | null;
  kind: 'block' | 'habit' | 'task' | 'workout' | 'reflection';
  status: 'done' | 'open' | 'late' | 'note';
  href: string | null;
}

export function buildChronology(model: CalendarModel, key: string): ChronologyItem[] {
  const stats = dayStats(model, key);
  const items: ChronologyItem[] = [];
  const now = new Date();

  for (const block of stats.blocks) {
    const status: ChronologyItem['status'] = block.status === 'completed'
      ? 'done'
      : block.status === 'skipped'
        ? 'note'
        : new Date(block.end_time) < now
          ? 'late'
          : 'open';
    items.push({
      id: `block:${block.key}`,
      at: block.start_time,
      timeLabel: `${formatClockTime(block.start_time)} – ${formatClockTime(block.end_time)}`,
      title: block.title,
      detail: CATEGORY_LABELS[block.category],
      vector: vectorForCategory(block.category),
      kind: 'block',
      status,
      href: null,
    });
  }

  for (const habit of stats.habitHits) {
    const checkIn = checkInFor(habit.id, key, model.checkInMap);
    const at = isoAt(key, habit.schedule_time || '06:00');
    items.push({
      id: `habit:${habit.id}`,
      at,
      timeLabel: at,
      title: habit.name,
      detail: checkIn?.note || 'Habit check-in completed',
      vector: habit.vector,
      kind: 'habit',
      status: 'done',
      href: '/habits',
    });
  }

  for (const ref of stats.tasksCompleted) {
    if (!ref.task.completed_at) continue;
    items.push({
      id: `task:${ref.task.id}`,
      at: ref.task.completed_at,
      timeLabel: ref.task.completed_at,
      title: ref.task.title,
      detail: `${ref.quest.title} completed`,
      vector: ref.quest.vector,
      kind: 'task',
      status: 'done',
      href: '/quests',
    });
  }

  for (const session of stats.sessions) {
    items.push({
      id: `workout:${session.id}`,
      at: session.start_time,
      timeLabel: session.start_time,
      title: session.name,
      detail: `${workingSetCount(session)} working sets · ${session.exercises.length} exercises`,
      vector: 'muscle',
      kind: 'workout',
      status: 'done',
      href: '/workout',
    });
  }

  if (stats.reflection) {
    items.push({
      id: `reflection:${key}`,
      at: stats.reflection.updated_at,
      timeLabel: stats.reflection.updated_at,
      title: 'Daily reflection',
      detail: 'Private debrief saved',
      vector: null,
      kind: 'reflection',
      status: 'note',
      href: null,
    });
  }

  return items
    .filter(item => !Number.isNaN(new Date(item.at).getTime()))
    .sort((a, b) => a.at.localeCompare(b.at));
}

/* ════════════════════════════════════════════════════════════════════════
   INTEGRITY CHECKSUM
   ════════════════════════════════════════════════════════════════════════ */

/** Deterministic 32-bit FNV-1a over the day's record ids. Not a signature. */
export function recordChecksum(ids: string[]): string {
  let hash = 0x811c9dc5;
  for (const id of [...ids].sort()) {
    for (let i = 0; i < id.length; i += 1) {
      hash ^= id.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    hash ^= 0x2f;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).toUpperCase().padStart(8, '0');
}
