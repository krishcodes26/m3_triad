'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/providers';
import AppShell from '@/components/layouts/AppShell';
import { useDialogs } from '@/components/ui/DialogProvider';
import { burstConfetti } from '@/components/ui/Confetti';
import { saveCheckIn } from '@/app/habits/data';
import type { Habit, HabitCheckIn, Vector } from '@/app/habits/types';
import {
  checkInFor, completionValue, habitXp, isComplete, targetFor,
} from '@/app/habits/types';
import { setTaskStatus } from '@/app/quests/data';
import { taskXp } from '@/app/quests/xp';
import type { Task } from '@/app/quests/types';
import { detectPRs, sessionXP, sessionTonnage, workingSetCount } from '@/app/workout/types';
import { exerciseName } from '@/lib/workouts/catalog';
import {
  createCalendarBlock, deleteCalendarBlock, loadCalendarData, saveCalendarReflection,
  syncLocalCalendar, updateCalendarBlock,
} from './data';
import type { BlockInput } from './data';
import {
  addDaysKey, buildChronology, buildModel, compactNumber, composeReflection, dateKey, dayStats,
  daysBetween, endOfWeek, formatClockTime, formatDateFull, formatDateShort, formatDayMonth,
  formatNumber, formatTimeRange, gradeFor, hitRate, isFutureKey, rangeStats,
  recordChecksum, reflectionParts, reflectionTimestamp, startOfWeek, streakLabel,
  todayKey, vectorForCategory, visualStatus,
  type BlockCategory, type BlockOccurrence, type CalendarBlock, type CalendarData,
  type LinkOption, type PlannerFilter,
} from './types';
import { buildIcs, downloadText } from './report';
import BlockModal, { type BlockModalDraft } from './components/BlockModal';
import ReportModal from './components/ReportModal';
import Heatmap from './components/Heatmap';
import Planner from './components/Planner';
import {
  IconAlert, IconBolt, IconCalendar, IconCheckCircle, IconChevron, IconClock, IconCopy,
  IconDownload, IconDumbbell, IconExternal, IconFlame, IconInfo, IconList, IconLock,
  IconReport, IconShield, IconTarget,
} from './components/Icons';
import type { ReportType } from './report';
import styles from './calendar.module.css';

/* ════════════════════════════════════════════════════════════════════════
   PAGE
   ════════════════════════════════════════════════════════════════════════ */

interface ModalState {
  mode: 'create' | 'edit';
  block: CalendarBlock | null;
  editingId: string | null;
  draft: BlockModalDraft;
}

interface ReflectionDraft {
  win: string;
  tune: string;
  energy: number | null;
  mood: number | null;
}

const VECTORS: Vector[] = ['mind', 'muscle', 'money'];
const VECTOR_LABELS: Record<Vector, string> = { mind: 'Mind', muscle: 'Muscle', money: 'Money' };
const PLANNER_CATEGORY_FILTERS: PlannerFilter[] = ['tasks', 'habits', 'focus', 'workouts', 'nutrition'];

function upsertCheckIn(list: HabitCheckIn[], row: HabitCheckIn): HabitCheckIn[] {
  const index = list.findIndex(item => item.habit_id === row.habit_id && item.scheduled_date === row.scheduled_date);
  if (index === -1) return [...list, row];
  const next = [...list];
  next[index] = { ...next[index], ...row };
  return next;
}

function inputTime(iso: string): string {
  return formatClockTime(iso);
}

function roundUpHalfHour(date: Date): string {
  const minutes = date.getHours() * 60 + date.getMinutes();
  const rounded = Math.min(22 * 60, Math.max(6 * 60, Math.ceil(minutes / 30) * 30));
  return `${String(Math.floor(rounded / 60)).padStart(2, '0')}:${String(rounded % 60).padStart(2, '0')}`;
}

function addMinutesToTime(time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number);
  const total = Math.min(23 * 60 + 59, h * 60 + m + minutes);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function dayShift(key: string, delta: number): string {
  return addDaysKey(key, delta);
}

function vectorOfBlock(block: { category: BlockCategory }): Vector | null {
  return vectorForCategory(block.category);
}

function vectorClass(vector: Vector | null): string {
  if (vector === 'mind') return styles.vecMindText;
  if (vector === 'muscle') return styles.vecMuscleText;
  if (vector === 'money') return styles.vecMoneyText;
  return styles.vecNeutralText;
}

function intensityLabel(count: number): string {
  if (count >= 7) return 'Peak intensity';
  if (count >= 4) return 'Steady output';
  if (count > 0) return 'Light activity';
  return 'No records';
}

function statusChipClass(status: Task['status']): string {
  switch (status) {
    case 'completed': return styles.taskDone;
    case 'blocked': return styles.taskBlocked;
    case 'in_progress': return styles.taskProgress;
    case 'skipped': return styles.taskSkipped;
    default: return styles.taskOpen;
  }
}

function taskStatusText(status: Task['status']): string {
  switch (status) {
    case 'completed': return 'Completed';
    case 'blocked': return 'Blocked';
    case 'in_progress': return 'In progress';
    case 'skipped': return 'Skipped';
    default: return 'To do';
  }
}

export default function CalendarPage() {
  const router = useRouter();
  const { session, loading: authLoading, isDemo } = useAuth();
  const { confirm, alert } = useDialogs();

  const [data, setData] = useState<CalendarData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'warning'; message: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [offline, setOffline] = useState(false);

  const today = todayKey();
  const [selectedDate, setSelectedDate] = useState(today);
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [vectorFilter, setVectorFilter] = useState<'all' | Vector>('all');
  const [categoryFilter, setCategoryFilter] = useState<Set<PlannerFilter>>(new Set());
  const [rangeOpen, setRangeOpen] = useState(false);
  const [rangeValue, setRangeValue] = useState(today);

  const [now, setNow] = useState(() => new Date());

  const [modal, setModal] = useState<ModalState | null>(null);
  const [savingBlock, setSavingBlock] = useState(false);
  const [blockError, setBlockError] = useState('');

  const [report, setReport] = useState<{ open: boolean; type: ReportType }>({ open: false, type: 'day' });

  const [reflection, setReflection] = useState<ReflectionDraft>({ win: '', tune: '', energy: null, mood: null });
  const [reflectionDirty, setReflectionDirty] = useState(false);
  const [reflectionSaving, setReflectionSaving] = useState(false);

  const load = useCallback(async (options?: { silent?: boolean }) => {
    if (!session?.user.id) return;
    if (!options?.silent) setLoading(true);
    setError('');
    try {
      const snapshot = await loadCalendarData(session.user.id);
      setData(snapshot);
    } catch (loadError) {
      console.error('Calendar load:', loadError);
      setError('Could not load your calendar records. Check your connection and try again.');
    } finally {
      if (!options?.silent) setLoading(false);
    }
  }, [session?.user.id]);

  useEffect(() => {
    if (!authLoading && !session) router.push('/auth/login');
  }, [authLoading, session, router]);

  useEffect(() => {
    if (session) void load();
  }, [session, load]);

  useEffect(() => {
    const update = () => setOffline(typeof navigator !== 'undefined' && navigator.onLine === false);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  /* ── Model ─────────────────────────────────────────────────────────────── */

  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const model = useMemo(() => (data ? buildModel(data, yearStart, yearEnd) : null), [data, yearStart, yearEnd]);
  const stats = useMemo(() => (model ? dayStats(model, selectedDate) : null), [model, selectedDate]);
  const yearStats = useMemo(() => (model ? rangeStats(model) : null), [model]);

  const localRows = data
    ? data.blocks.filter(block => block.local).length + data.reflections.filter(item => item.local).length
    : 0;

  const rate = yearStats ? hitRate(yearStats) : null;
  const activePct = yearStats && yearStats.elapsedDays > 0
    ? Math.round((yearStats.activeDays / yearStats.elapsedDays) * 100)
    : 0;

  /* ── Reflection draft ──────────────────────────────────────────────────── */

  const reflectionRow = stats?.reflection ?? null;

  useEffect(() => {
    const parts = reflectionParts(reflectionRow?.reflection_text ?? null);
    setReflection({
      win: parts.win,
      tune: parts.tune,
      energy: reflectionRow?.energy_level ?? null,
      mood: reflectionRow?.mood_score ?? null,
    });
    setReflectionDirty(false);
  }, [selectedDate, reflectionRow?.id, reflectionRow?.updated_at]);

  /* ── Link labels and XP ────────────────────────────────────────────────── */

  const linkedLabel = useCallback((block: BlockOccurrence): string | null => {
    if (!data || !block.linked_entity_type || !block.linked_entity_id) return null;
    if (block.linked_entity_type === 'habit') {
      return data.habits.find(habit => habit.id === block.linked_entity_id)?.name ?? null;
    }
    if (block.linked_entity_type === 'task') {
      const ref = data.tasks.find(item => item.task.id === block.linked_entity_id);
      return ref ? `${ref.quest.title} · ${ref.task.title}` : null;
    }
    if (block.linked_entity_type === 'mission') {
      return data.quests.find(quest => quest.id === block.linked_entity_id)?.title ?? null;
    }
    if (block.linked_entity_type === 'workout') {
      return data.sessions.find(item => item.id === block.linked_entity_id)?.name ?? null;
    }
    return null;
  }, [data]);

  const linkedXp = useCallback((block: BlockOccurrence): number | null => {
    if (!data || !block.linked_entity_id) return null;
    if (block.linked_entity_type === 'habit') {
      const habit = data.habits.find(item => item.id === block.linked_entity_id);
      return habit ? habitXp(habit) : null;
    }
    if (block.linked_entity_type === 'task') {
      const ref = data.tasks.find(item => item.task.id === block.linked_entity_id);
      return ref ? taskXp(ref.task) : null;
    }
    if (block.linked_entity_type === 'workout') {
      const sessionRow = data.sessions.find(item => item.id === block.linked_entity_id);
      return sessionRow ? sessionXP(sessionRow) : null;
    }
    return null;
  }, [data]);

  const workoutPrs = useMemo(() => {
    const map = new Map<string, number>();
    if (!data) return map;
    const completed = data.sessions.filter(item => item.status === 'completed');
    for (const item of completed) {
      map.set(item.id, detectPRs(item, data.sessions).length);
    }
    return map;
  }, [data]);

  const linkOptions = useMemo<LinkOption[]>(() => {
    if (!data || !stats) return [];
    const options: LinkOption[] = [];

    const seenTasks = new Set<string>();
    for (const ref of stats.tasks) {
      if (seenTasks.has(ref.task.id)) continue;
      seenTasks.add(ref.task.id);
      options.push({
        value: `task|${ref.task.id}`,
        label: `${ref.task.title} — ${ref.quest.title}`,
        group: 'Tasks due or completed this day',
        category: ref.quest.vector === 'mind' ? 'focus' : ref.quest.vector === 'money' ? 'money' : 'workout',
        title: ref.task.title,
      });
    }

    for (const habit of stats.dueHabits) {
      options.push({
        value: `habit|${habit.id}`,
        label: habit.name,
        group: 'Habits scheduled this day',
        category: habit.vector === 'mind' ? 'focus' : habit.vector === 'money' ? 'money' : 'workout',
        title: habit.name,
      });
    }

    for (const workout of stats.sessions) {
      options.push({
        value: `workout|${workout.id}`,
        label: workout.name,
        group: 'Workouts completed this day',
        category: 'workout',
        title: workout.name,
      });
    }

    for (const quest of data.quests.filter(item => item.status === 'active')) {
      options.push({
        value: `mission|${quest.id}`,
        label: quest.title,
        group: 'Active missions',
        category: quest.vector === 'mind' ? 'focus' : quest.vector === 'money' ? 'money' : 'workout',
        title: quest.title,
      });
    }

    return options;
  }, [data, stats]);

  /* ── Derived day collections ───────────────────────────────────────────── */

  const chronology = useMemo(() => (model ? buildChronology(model, selectedDate) : []), [model, selectedDate]);

  const ledger = stats?.ledger ?? [];
  const ledgerNet = ledger.reduce((sum, entry) => sum + entry.amount, 0);

  const checksum = useMemo(() => {
    if (!stats) return '—';
    const ids: string[] = [];
    for (const block of stats.blocks) ids.push(block.key);
    for (const entry of stats.ledger) ids.push(entry.id);
    for (const ref of stats.tasksCompleted) ids.push(`task:${ref.task.id}`);
    for (const item of stats.sessions) ids.push(`workout:${item.id}`);
    if (stats.reflection) ids.push(`reflection:${stats.reflection.id}`);
    return recordChecksum(ids);
  }, [stats]);

  const filteredTasks = (stats?.tasks ?? []).filter(ref =>
    vectorFilter === 'all' || ref.quest.vector === vectorFilter,
  );

  const filteredHabits = (stats?.dueHabits ?? []).filter(habit =>
    vectorFilter === 'all' || habit.vector === vectorFilter,
  );

  const filteredLedger = ledger.filter(entry => vectorFilter === 'all' || entry.vector === vectorFilter);

  const isFuture = selectedDate > today;

  /* ── Handlers ──────────────────────────────────────────────────────────── */

  function showToast(type: 'success' | 'error' | 'warning', message: string) {
    setToast({ type, message });
  }

  function selectDate(key: string) {
    if (!key) return;
    setSelectedDate(key);
    setYear(Number(key.slice(0, 4)));
    setRangeValue(key);
  }

  function changeYear(nextYear: number) {
    if (nextYear < 2000 || nextYear > Number(today.slice(0, 4)) + 1) return;
    setYear(nextYear);
    const key = nextYear === Number(today.slice(0, 4)) ? today : `${nextYear}-01-01`;
    setSelectedDate(key);
    setRangeValue(key);
  }

  function toggleCategoryFilter(value: PlannerFilter) {
    setCategoryFilter(prev => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  }

  function openCreate() {
    if (!stats) return;
    const defaultCategory: BlockCategory = vectorFilter === 'mind'
      ? 'focus'
      : vectorFilter === 'money'
        ? 'money'
        : vectorFilter === 'muscle'
          ? 'workout'
          : 'focus';
    let start = '09:00';
    if (selectedDate === today) start = roundUpHalfHour(now);
    const end = addMinutesToTime(start, 60);
    setBlockError('');
    setModal({
      mode: 'create',
      block: null,
      editingId: null,
      draft: {
        title: '',
        date: selectedDate,
        start,
        end,
        category: defaultCategory,
        status: 'scheduled',
        linkValue: '',
        recurrence: '',
      },
    });
  }

  function openEdit(occurrence: BlockOccurrence) {
    if (!data) return;
    const base = data.blocks.find(item => item.id === occurrence.id) ?? occurrence;
    setBlockError('');
    setModal({
      mode: 'edit',
      block: base,
      editingId: base.id,
      draft: {
        title: base.title,
        date: occurrence.date,
        start: inputTime(occurrence.start_time),
        end: inputTime(occurrence.end_time),
        category: base.category,
        status: base.status,
        linkValue: base.linked_entity_type && base.linked_entity_id
          ? `${base.linked_entity_type}|${base.linked_entity_id}`
          : '',
        recurrence: base.recurrence_rule,
      },
    });
  }

  async function handleSaveBlock(input: BlockInput) {
    if (!data || !session?.user.id) return;
    if (!modal) return;

    const overlapTargets = stats?.blocks.filter(block => {
      if (modal.editingId && block.id === modal.editingId) return false;
      const start = new Date(input.start_time).getTime();
      const end = new Date(input.end_time).getTime();
      const otherStart = new Date(block.start_time).getTime();
      const otherEnd = new Date(block.end_time).getTime();
      return start < otherEnd && otherStart < end;
    }) ?? [];

    if (overlapTargets.length > 0) {
      const proceed = await confirm({
        title: 'Time conflict',
        eyebrow: 'Nothing will move',
        message: (
          <>
            This block overlaps {overlapTargets.length} {overlapTargets.length === 1 ? 'block' : 'blocks'}:{' '}
            {overlapTargets.map(block => `${block.title} (${formatTimeRange(block.start_time, block.end_time)})`).join(', ')}.
            {' '}Saving keeps both blocks at their current times.
          </>
        ),
        confirmLabel: 'Save anyway',
      });
      if (!proceed) return;
    }

    setSavingBlock(true);
    setBlockError('');
    const result = modal.mode === 'edit' && modal.editingId
      ? await updateCalendarBlock(session.user.id, modal.editingId, input)
      : await createCalendarBlock(session.user.id, input);
    setSavingBlock(false);

    if (!result.block) {
      setBlockError('Could not save that block. Check your connection and try again.');
      return;
    }

    const saved = result.block;
    setData(prev => {
      if (!prev) return prev;
      const exists = prev.blocks.some(block => block.id === saved.id);
      return {
        ...prev,
        blocks: exists
          ? prev.blocks.map(block => (block.id === saved.id ? saved : block))
          : [...prev.blocks, saved],
        storage: result.local ? 'local' : prev.storage,
      };
    });
    setModal(null);
    showToast(
      result.local ? 'warning' : 'success',
      result.message ?? (modal.mode === 'edit' ? 'Time block updated.' : 'Time block scheduled.'),
    );
  }

  async function handleDeleteBlock() {
    if (!modal?.editingId || !session?.user.id) return;
    const target = data?.blocks.find(block => block.id === modal.editingId);
    const proceed = await confirm({
      title: 'Delete time block?',
      message: (
        <>
          “{target?.title ?? 'This block'}” will be removed from the calendar. Linked tasks, habits and workouts
          are not affected.
        </>
      ),
      confirmLabel: 'Delete block',
      tone: 'danger',
    });
    if (!proceed) return;

    setSavingBlock(true);
    const ok = await deleteCalendarBlock(session.user.id, modal.editingId);
    setSavingBlock(false);
    if (!ok) {
      setBlockError('Could not delete that block. Try again.');
      return;
    }
    const removedId = modal.editingId;
    setData(prev => (prev ? { ...prev, blocks: prev.blocks.filter(block => block.id !== removedId) } : prev));
    setModal(null);
    showToast('success', 'Time block deleted.');
  }

  async function toggleBlockStatus(occurrence: BlockOccurrence) {
    if (!data || !session?.user.id) return;
    if (isFutureKey(selectedDate, today)) {
      showToast('warning', 'Completion unlocks once the date arrives.');
      return;
    }
    const base = data.blocks.find(block => block.id === occurrence.id);
    if (!base) return;

    const nextStatus = occurrence.status === 'completed' ? 'scheduled' : 'completed';
    const input: BlockInput = {
      title: base.title,
      start_time: base.start_time,
      end_time: base.end_time,
      category: base.category,
      status: nextStatus,
      linked_entity_type: base.linked_entity_type,
      linked_entity_id: base.linked_entity_id,
      recurrence_rule: base.recurrence_rule,
    };

    setBusy(occurrence.key);
    const result = await updateCalendarBlock(session.user.id, base.id, input);
    setBusy(null);

    if (!result.block) {
      showToast('error', 'Could not update that block.');
      return;
    }
    setData(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        blocks: prev.blocks.map(block => (block.id === base.id ? result.block as CalendarBlock : block)),
        storage: result.local ? 'local' : prev.storage,
      };
    });
    if (nextStatus === 'completed') {
      burstConfetti('small');
      showToast(result.local ? 'warning' : 'success', result.message ?? 'Block marked complete.');
    }
  }

  async function toggleHabit(habit: Habit) {
    if (!session?.user.id) return;
    if (isFuture) {
      showToast('warning', 'Habit check-ins are disabled for future dates.');
      return;
    }
    const existing = stats ? checkInFor(habit.id, selectedDate, model?.checkInMap ?? new Map()) : null;
    const done = isComplete(existing);
    const value = done ? 0 : targetFor(habit);
    setBusy(`habit:${habit.id}`);
    const saved = await saveCheckIn(
      session.user.id,
      habit.id,
      selectedDate,
      done ? 'pending' : 'completed',
      value,
      existing?.note ?? null,
    );
    setBusy(null);
    if (!saved) {
      showToast('error', 'Could not save that check-in. Try again.');
      return;
    }
    setData(prev => (prev ? { ...prev, checkIns: upsertCheckIn(prev.checkIns, saved) } : prev));
    if (!done) {
      burstConfetti('small');
      showToast('success', `${habit.name} checked in · +${habitXp(habit)} XP`);
    }
  }

  async function toggleTask(ref: { task: Task }) {
    if (isFuture) {
      showToast('warning', 'Tasks cannot be completed before their day.');
      return;
    }
    const next = ref.task.status === 'completed' ? 'not_started' : 'completed';
    setBusy(`task:${ref.task.id}`);
    const ok = await setTaskStatus(ref.task.id, next, ref.task.status);
    setBusy(null);
    if (!ok) {
      showToast('error', 'Could not update that task.');
      return;
    }
    await load({ silent: true });
    showToast('success', next === 'completed' ? 'Task completed and logged.' : 'Task reopened.');
  }

  async function saveReflection() {
    if (!session?.user.id || !data) return;
    if (isFuture) {
      showToast('warning', 'Reflections open when the day starts.');
      return;
    }
    if (reflection.win.length > 4000 || reflection.tune.length > 4000) {
      showToast('error', 'Keep each reflection field under 4,000 characters.');
      return;
    }
    const text = composeReflection(reflection.win, reflection.tune) || null;
    setReflectionSaving(true);
    const result = await saveCalendarReflection(
      session.user.id,
      selectedDate,
      text,
      reflection.energy,
      reflection.mood,
    );
    setReflectionSaving(false);
    if (!result.reflection) {
      showToast('error', 'Could not save that reflection. Try again.');
      return;
    }
    const saved = result.reflection;
    setData(prev => {
      if (!prev) return prev;
      const exists = prev.reflections.some(item => item.reflection_date === saved.reflection_date);
      return {
        ...prev,
        reflections: exists
          ? prev.reflections.map(item => (item.reflection_date === saved.reflection_date ? saved : item))
          : [...prev.reflections, saved],
        storage: result.local ? 'local' : prev.storage,
      };
    });
    setReflectionDirty(false);
    showToast(
      result.local ? 'warning' : 'success',
      result.local ? 'Reflection saved on this device — it will sync when the connection returns.' : 'Reflection saved privately.',
    );
  }

  async function retrySync() {
    if (!session?.user.id) return;
    setSyncing(true);
    try {
      const result = await syncLocalCalendar(session.user.id);
      await load({ silent: true });
      if (result.failed > 0) {
        showToast('warning', `${result.failed} ${result.failed === 1 ? 'record is' : 'records are'} still on this device. We will keep retrying.`);
      } else if (result.synced > 0) {
        showToast('success', `Synced ${result.synced} ${result.synced === 1 ? 'record' : 'records'}.`);
      } else {
        showToast('success', 'Everything is synced.');
      }
    } catch {
      showToast('error', 'Sync could not complete. Your records are safe on this device.');
    } finally {
      setSyncing(false);
    }
  }

  function exportIcs() {
    if (!data) return;
    const from = startOfWeek(selectedDate);
    const to = endOfWeek(selectedDate);
    const weekModel = buildModel(data, from, to);
    const { content, filename } = buildIcs(weekModel, `m3-triad-${from}-week.ics`);
    downloadText(filename, content, 'text/calendar;charset=utf-8');
    showToast('success', 'Week exported as an .ics file.');
  }

  async function copyChecksum() {
    try {
      await navigator.clipboard.writeText(`#${checksum}`);
      showToast('success', 'Record checksum copied.');
    } catch {
      showToast('error', 'Could not copy the checksum.');
    }
  }

  async function explainMetrics() {
    await alert({
      eyebrow: 'Metric definitions',
      title: 'How these numbers are built',
      message: (
        <div className={styles.definitionCopy}>
          <p><strong>Activity</strong> counts dated records: time blocks, completed habit check-ins, completed tasks, completed workouts and reflections. A day with any record is an active day.</p>
          <p><strong>Consistency</strong> is active days ÷ elapsed days in the selected year. The streak counts consecutive active days ending on the selected anchor.</p>
          <p><strong>Total output</strong> is the number of dated records in the year, not a count of unique sessions.</p>
          <p><strong>Commitments</strong> are due habits plus time blocks that are not a second copy of a linked habit. A hit means the check-in or block is completed.</p>
          <p><strong>XP</strong> uses the published rules: tasks 80/50/25 by priority, habits 25 (non-negotiable) or 20, workouts 10 per completed working set. When an account has <code>xp_ledger</code> rows, those rows are shown instead of recomputed values.</p>
          <p>No values are typed by hand. Habit schedules use their current configuration; historical schedule edits are not reconstructed.</p>
        </div>
      ),
      confirmLabel: 'Got it',
    });
  }

  /* ── Render guard ──────────────────────────────────────────────────────── */

  if (authLoading) return null;
  if (!session) return null;

  const currentYear = Number(today.slice(0, 4));
  const canGoNextYear = year < currentYear + 1;

  const header = (
    <header className={styles.pageHeader}>
      <div className={styles.headerCopy}>
        <span className={styles.eyebrow}>
          <span className={styles.eyebrowDot} aria-hidden="true" />
          SYS.ARCHIVE // {year}
          <span className={styles.eyebrowSep}>·</span>
          {data?.ledgerAuthoritative ? 'XP ledger verified' : 'Computed from dated records'}
        </span>
        <h1 className={styles.pageTitle}>Calendar &amp; activity matrix</h1>
        <p className={styles.pageSubtitle}>
          Your year of effort, one day at a time. A verified view of consistency across{' '}
          <strong className={styles.mindInk}>Mind</strong>, <strong className={styles.muscleInk}>Muscle</strong> and{' '}
          <strong className={styles.moneyInk}>Money</strong>.
        </p>
      </div>
      <div className={styles.headerActions}>
        <div className={styles.yearNav} role="group" aria-label="Change calendar year">
          <button
            type="button"
            className={styles.yearBtn}
            onClick={() => changeYear(year - 1)}
            aria-label="Previous year"
          >
            <IconChevron dir="left" />
          </button>
          <span className={styles.yearValue}>{year}</span>
          <button
            type="button"
            className={styles.yearBtn}
            onClick={() => changeYear(year + 1)}
            aria-label="Next year"
            disabled={!canGoNextYear}
          >
            <IconChevron />
          </button>
        </div>
        <button
          type="button"
          className="btn-primary"
          onClick={() => selectDate(today)}
          title="Jump to today"
        >
          <IconTarget /> Today ({formatDayMonth(today)})
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            setRangeValue(selectedDate);
            setRangeOpen(value => !value);
          }}
          aria-expanded={rangeOpen}
        >
          <IconCalendar /> Range
        </button>
        <button type="button" className="btn-secondary" onClick={() => setReport({ open: true, type: 'day' })}>
          <IconReport /> Reports
        </button>
      </div>
    </header>
  );

  if (loading && !data) {
    return (
      <AppShell>
        <div className={styles.page}>
          {header}
          <div className={styles.skeletonGrid} aria-label="Loading calendar">
            {[1, 2, 3, 4].map(index => <span key={index} className={styles.skeletonCard} />)}
          </div>
          <span className={styles.skeletonPanel} />
          <span className={styles.skeletonPlanner} />
        </div>
      </AppShell>
    );
  }

  if (!data) {
    return (
      <AppShell>
        <div className={styles.page}>
          {header}
          <div className={styles.errorState} role="alert">
            <IconAlert />
            <div>
              <h2>Calendar unavailable</h2>
              <p>{error || 'Could not load your calendar records.'}</p>
            </div>
            <button type="button" className="btn-secondary" onClick={() => void load()}>Retry</button>
          </div>
        </div>
      </AppShell>
    );
  }

  const yearLabel = `${yearStart} – ${yearEnd}`;
  const xpDisplay = yearStats ? (yearStats.xpTotal >= 10000 ? compactNumber(yearStats.xpTotal) : formatNumber(yearStats.xpTotal)) : '0';
  const recordsDisplay = yearStats ? formatNumber(yearStats.records) : '0';
  const avgPerDay = yearStats && yearStats.activeDays > 0
    ? Math.round((yearStats.records / yearStats.activeDays) * 10) / 10
    : 0;
  const matrixWeeks = Math.ceil(
    daysBetween(startOfWeek(yearStart), endOfWeek(yearEnd)).length / 7,
  );
  const selectedIsToday = selectedDate === today;

  return (
    <AppShell>
      <div className={styles.page}>
        {header}

        {rangeOpen && (
          <div className={styles.rangePanel} role="region" aria-label="Jump to a date">
            <label className={styles.rangeField}>
              <span>Jump to date</span>
              <input
                type="date"
                value={rangeValue}
                onChange={event => setRangeValue(event.target.value)}
                min="2000-01-01"
              />
            </label>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                if (rangeValue) {
                  selectDate(rangeValue);
                  setRangeOpen(false);
                }
              }}
            >
              Go
            </button>
            <button type="button" className="btn-secondary" onClick={() => setRangeOpen(false)}>Close</button>
            <span className={styles.rangeHint}>The selected day drives every panel below.</span>
          </div>
        )}

        {error && (
          <div className={styles.errorState} role="alert">
            <IconAlert />
            <div>
              <h2>Some records could not refresh</h2>
              <p>{error}</p>
            </div>
            <button type="button" className="btn-secondary" onClick={() => void load()}>Retry</button>
          </div>
        )}

        {(offline || localRows > 0) && (
          <div className={styles.offlineNotice} role="status">
            <IconInfo />
            <span>
              {offline ? 'Offline — ' : ''}
              {localRows > 0
                ? `${localRows} ${localRows === 1 ? 'record is' : 'records are'} saved on this device and will sync when the connection returns.`
                : 'New blocks and reflections will be kept on this device until the connection returns.'}
            </span>
            {localRows > 0 && (
              <button type="button" className="btn-secondary" onClick={() => void retrySync()} disabled={syncing}>
                {syncing ? 'Syncing…' : 'Retry sync'}
              </button>
            )}
          </div>
        )}

        {/* ── Filters ──────────────────────────────────────────────────────── */}
        <div className={styles.filterBar}>
          <div className={styles.filterGroup} role="group" aria-label="Filter by vector">
            <button
              type="button"
              className={`${styles.filterTab} ${vectorFilter === 'all' ? styles.filterTabActive : ''}`}
              onClick={() => setVectorFilter('all')}
              aria-pressed={vectorFilter === 'all'}
            >
              <IconList /> All activity
            </button>
            {VECTORS.map(vector => {
              const count = stats?.blocks.filter(block => vectorOfBlock(block) === vector).length ?? 0;
              return (
                <button
                  key={vector}
                  type="button"
                  className={`${styles.filterTab} ${styles[`filter_${vector}`]} ${vectorFilter === vector ? styles.filterTabActive : ''}`}
                  onClick={() => setVectorFilter(vector)}
                  aria-pressed={vectorFilter === vector}
                >
                  <span className={`${styles.dot} ${styles[`dot_${vector}`]}`} aria-hidden="true" />
                  {VECTOR_LABELS[vector]}
                  <span className={styles.filterCount}>{count}</span>
                </button>
              );
            })}
          </div>

          <span className={styles.filterLabel}>Filter:</span>
          <div className={styles.chipGroup} role="group" aria-label="Filter planner by record type">
            {PLANNER_CATEGORY_FILTERS.map(value => {
              const active = categoryFilter.has(value);
              const label = value === 'tasks'
                ? 'Missions & tasks'
                : value === 'habits'
                  ? 'Habit streaks'
                  : value === 'focus'
                    ? 'Focus / deep work'
                    : value === 'workouts'
                      ? 'Workouts'
                      : 'Nutrition';
              return (
                <button
                  key={value}
                  type="button"
                  className={`${styles.filterChip} ${active ? styles.filterChipActive : ''}`}
                  onClick={() => toggleCategoryFilter(value)}
                  aria-pressed={active}
                >
                  {label}
                </button>
              );
            })}
            {categoryFilter.size > 0 && (
              <button type="button" className={styles.clearChip} onClick={() => setCategoryFilter(new Set())}>
                Clear
              </button>
            )}
          </div>
          <span className={styles.filterMeta}>
            {stats?.blocks.length ?? 0} blocks · {formatDayMonth(selectedDate)}
          </span>
        </div>

        {/* ── KPI row ──────────────────────────────────────────────────────── */}
        <section className={styles.kpis} aria-label="Year summary">
          <article className={`${styles.kpi} ${styles.kpiCadence}`}>
            <div className={styles.kpiTop}>
              <span className={styles.kpiLabel}>Consistency / cadence</span>
              <span className={`${styles.kpiIcon} ${styles.kpiIconPink}`}><IconFlame /></span>
            </div>
            <div className={styles.kpiValueRow}>
              <span className={styles.kpiValue}>{yearStats?.elapsedDays ?? 0}</span>
            </div>
            <div className={styles.kpiSub}>
              <strong>{yearStats?.activeDays ?? 0}</strong> active days of {yearStats?.elapsedDays ?? 0} elapsed
            </div>
            <div className={styles.kpiTrack}>
              <span className={styles.kpiFillGreen} style={{ width: `${Math.min(100, activePct)}%` }} />
            </div>
            <div className={styles.kpiFoot}>
              <span>Current streak: <strong>{streakLabel(yearStats?.streak ?? 0)}</strong></span>
              <span>Best: {streakLabel(yearStats?.bestStreak ?? 0)}</span>
            </div>
            <span className={styles.kpiRange}>{yearLabel}</span>
          </article>

          <article className={styles.kpi}>
            <div className={styles.kpiTop}>
              <span className={styles.kpiLabel}>Total output</span>
              <span className={`${styles.kpiIcon} ${styles.kpiIconPurple}`}><IconTarget /></span>
            </div>
            <div className={styles.kpiValueRow}>
              <span className={styles.kpiValue}>{recordsDisplay}</span>
              <span className={styles.kpiUnit}>logs</span>
            </div>
            <div className={styles.kpiSub}>
              Avg <strong>{avgPerDay}</strong> logs / active day across all streams
            </div>
            <div className={styles.kpiFootRow}>
              <span className={styles.kpiAccent}>◈ {yearStats?.workouts ?? 0} workouts</span>
              <span>{yearStats?.tasksCompleted ?? 0} tasks</span>
              <span>{yearStats?.habitHits ?? 0} check-ins</span>
            </div>
            <span className={styles.kpiRange}>{yearLabel}</span>
          </article>

          <article className={styles.kpi}>
            <div className={styles.kpiTop}>
              <span className={styles.kpiLabel}>Accumulated exp</span>
              <span className={`${styles.kpiIcon} ${styles.kpiIconGreen}`}><IconBolt /></span>
            </div>
            <div className={styles.kpiValueRow}>
              <span className={styles.kpiValue}>+{xpDisplay}</span>
              <span className={styles.kpiUnit}>XP</span>
            </div>
            <div className={styles.kpiXpRow}>
              <span className={styles.mindInk}>+{formatNumber(yearStats?.xpByVector.mind ?? 0)} Mind</span>
              <span className={styles.muscleInk}>+{formatNumber(yearStats?.xpByVector.muscle ?? 0)} Muscle</span>
              <span className={styles.moneyInk}>+{formatNumber(yearStats?.xpByVector.money ?? 0)} Money</span>
            </div>
            <div className={styles.xpBar} aria-hidden="true">
              {(yearStats?.xpTotal ?? 0) > 0 && (
                <>
                  <span className={styles.xpBarMind} style={{ width: `${((yearStats?.xpByVector.mind ?? 0) / (yearStats?.xpTotal ?? 1)) * 100}%` }} />
                  <span className={styles.xpBarMuscle} style={{ width: `${((yearStats?.xpByVector.muscle ?? 0) / (yearStats?.xpTotal ?? 1)) * 100}%` }} />
                  <span className={styles.xpBarMoney} style={{ width: `${((yearStats?.xpByVector.money ?? 0) / (yearStats?.xpTotal ?? 1)) * 100}%` }} />
                </>
              )}
            </div>
            <div className={styles.kpiFoot}>
              <span>{data.ledgerAuthoritative ? 'From xp_ledger rows' : 'Computed from completed records'}</span>
              <span>{formatNumber(yearStats?.xpTotal ?? 0)} XP exact</span>
            </div>
          </article>

          <article className={styles.kpi}>
            <div className={styles.kpiTop}>
              <span className={styles.kpiLabel}>Commitment hit rate</span>
              <span className={`${styles.kpiIcon} ${styles.kpiIconNeutral}`}><IconShield /></span>
            </div>
            <div className={styles.kpiValueRow}>
              <span className={styles.kpiValue}>{rate == null ? '—' : `${rate}%`}</span>
              {rate != null && <span className={styles.kpiPercentMark}>%</span>}
            </div>
            <div className={styles.kpiSub}>
              <strong>{formatNumber(yearStats?.commitmentsHit ?? 0)}</strong> / {formatNumber(yearStats?.commitmentsTotal ?? 0)} habits &amp; blocks completed
            </div>
            <div className={styles.kpiFoot}>
              <span>Tier: <strong>{rate == null ? 'No data' : rate >= 90 ? 'Master habitual' : rate >= 75 ? 'Consistent' : rate >= 50 ? 'Building' : 'Reset'}</strong></span>
              <span className={styles.gradeTag}>{gradeFor(rate)} grade</span>
            </div>
            <span className={styles.kpiRange}>Completed ÷ scheduled · {yearLabel}</span>
          </article>
        </section>

        {/* ── Annual matrix ────────────────────────────────────────────────── */}
        <section className={`${styles.panel} ${styles.matrix}`} aria-labelledby="matrix-heading">
          <header className={styles.panelHeader}>
            <div className={styles.panelTitleWrap}>
              <span className={`${styles.panelIcon} ${styles.panelIconGreenSquare}`} aria-hidden="true">
                <span className={styles.greenSquare} />
              </span>
              <h2 id="matrix-heading" className={styles.panelTitle}>{year} annual activity matrix</h2>
              <span className={styles.metaTag}>{matrixWeeks} weeks tracked</span>
            </div>
            <div className={styles.matrixSelected}>
              <span className={styles.matrixSelectedDot} aria-hidden="true" />
              <span>Selected: <strong>{formatDateShort(selectedDate).toUpperCase()}</strong></span>
              {selectedIsToday && <span className={styles.todayTag}>Today</span>}
              <span className={styles.matrixXp}>· +{formatNumber(stats?.xpTotal ?? 0)} XP</span>
            </div>
          </header>

          <div className={styles.matrixBody}>
            <Heatmap
              year={year}
              activity={model?.activity ?? new Map()}
              selectedDate={selectedDate}
              xpOnSelected={stats?.xpTotal ?? 0}
              onSelect={selectDate}
            />
          </div>

          <footer className={styles.matrixFooter}>
            <div className={styles.matrixFootLeft}>
              <span className={styles.matrixFootStat}>
                <strong>{yearStats?.activeDays ?? 0}</strong> / {yearStats?.elapsedDays ?? 0} active days ({activePct}%)
              </span>
              <button type="button" className={styles.linkBtn} onClick={() => void explainMetrics()}>
                <IconInfo /> Metric definitions
              </button>
              <span className={styles.matrixFootNote}>Unlogged days have no dated records.</span>
            </div>
            <span className={styles.matrixFootRange}>Range: {yearLabel}</span>
          </footer>
        </section>

        {/* ── Planner ──────────────────────────────────────────────────────── */}
        {stats && model && (
          <Planner
            date={selectedDate}
            today={today}
            stats={stats}
            checkIns={model.checkInMap}
            now={now}
            vectorFilter={vectorFilter}
            categoryFilter={categoryFilter}
            onSelectDate={selectDate}
            onToday={() => selectDate(today)}
            onCreate={openCreate}
            onEdit={openEdit}
            onToggleBlock={block => void toggleBlockStatus(block)}
            onToggleHabit={habit => void toggleHabit(habit)}
            onExportIcs={exportIcs}
            onWeekReport={() => setReport({ open: true, type: 'week' })}
            linkedLabel={linkedLabel}
            blockXp={linkedXp}
            workoutPrs={workoutPrs}
            busy={busy}
          />
        )}

        {/* ── Lower grid ───────────────────────────────────────────────────── */}
        {stats && model && (
          <div className={styles.lowerGrid}>
            <div className={styles.mainCol}>

              {/* Day record */}
              <section className={`${styles.panel} ${styles.dayRecord}`} aria-labelledby="day-record-heading">
                <header className={styles.dayRecordHeader}>
                  <div className={styles.dayRecordTitleWrap}>
                    <div className={styles.dayBadges}>
                      <span className={styles.dayBadge}>{selectedIsToday ? "Today's record" : 'Day record'}</span>
                      <span className={`${styles.intensityBadge} ${styles[`intensity_${stats.activityCount >= 7 ? 'peak' : stats.activityCount >= 4 ? 'steady' : stats.activityCount > 0 ? 'light' : 'none'}`]}`}>
                        {intensityLabel(stats.activityCount)}
                      </span>
                      <span className={styles.streamBadge}>
                        {stats.activeVectors.length}/3 streams active
                      </span>
                      {stats.conflicts.size > 0 && (
                        <span className={styles.conflictBadge}><IconAlert /> {stats.conflicts.size} overlapping blocks</span>
                      )}
                    </div>
                    <h2 id="day-record-heading" className={styles.dayTitle}>{formatDateFull(selectedDate)}</h2>
                    <p className={styles.daySub}>
                      {isFuture
                        ? 'Planning view — completion and reports open when the day starts.'
                        : stats.logs > 0
                          ? `${stats.logs} qualifying ${stats.logs === 1 ? 'log' : 'logs'} across ${stats.activeVectors.length || 1} ${stats.activeVectors.length === 1 ? 'stream' : 'streams'}.`
                          : 'No records on this day yet. Schedule a block or log a check-in.'}
                    </p>
                  </div>
                  <div className={styles.dayRecordTools}>
                    <div className={styles.dayNav} role="group" aria-label="Change day">
                      <button type="button" className={styles.iconBtn} onClick={() => selectDate(dayShift(selectedDate, -1))} aria-label="Previous day">
                        <IconChevron dir="left" />
                      </button>
                      <span className={styles.dayNavLabel}>{formatDayMonth(selectedDate)}</span>
                      <button type="button" className={styles.iconBtn} onClick={() => selectDate(dayShift(selectedDate, 1))} aria-label="Next day">
                        <IconChevron />
                      </button>
                    </div>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      onClick={() => setReport({ open: true, type: 'day' })}
                      aria-label="Download this day's report"
                      title={isFuture ? 'Reports open when the day starts' : 'Download this day’s report'}
                      disabled={isFuture}
                    >
                      <IconDownload />
                    </button>
                  </div>
                </header>

                <div className={styles.dayKpis}>
                  <div className={styles.dayKpi}>
                    <span className={styles.dayKpiLabel}>Total XP earned</span>
                    <div className={styles.dayKpiValue}>
                      <span className={`${styles.dayKpiBig}`}>+{formatNumber(stats.xpTotal)}</span>
                      <span className={styles.dayKpiUnit}>XP</span>
                    </div>
                    <div className={styles.dayKpiBreak}>
                      <span className={styles.mindInk}>+{stats.xpByVector.mind} Mind</span>
                      <span className={styles.muscleInk}>+{stats.xpByVector.muscle} Muscle</span>
                      <span className={styles.moneyInk}>+{stats.xpByVector.money} Money</span>
                    </div>
                  </div>
                  <div className={styles.dayKpi}>
                    <span className={styles.dayKpiLabel}>Commitments hit</span>
                    <div className={styles.dayKpiValue}>
                      <span className={styles.dayKpiBig}>{stats.commitmentsHit}</span>
                      <span className={styles.dayKpiDivider}>/</span>
                      <span className={styles.dayKpiBigMuted}>{stats.commitmentsTotal}</span>
                    </div>
                    <div className={styles.dayKpiBreak}>
                      <span>{stats.commitmentsTotal > 0 ? `${Math.round((stats.commitmentsHit / stats.commitmentsTotal) * 100)}% completion` : 'Nothing scheduled'}</span>
                    </div>
                  </div>
                  <div className={styles.dayKpi}>
                    <span className={styles.dayKpiLabel}>Qualifying logs</span>
                    <div className={styles.dayKpiValue}>
                      <span className={styles.dayKpiBig}>{stats.logs}</span>
                      <span className={styles.dayKpiUnit}>acts</span>
                    </div>
                    <div className={styles.dayKpiBreak}>
                      <span>{intensityLabel(stats.activityCount)} · {stats.activityCount} raw records</span>
                    </div>
                  </div>
                </div>

                {stats.blocks.filter(block => visualStatus(block, now) === 'overdue').length > 0 && !isFuture && (
                  <div className={styles.overdueNotice}>
                    <IconAlert />
                    <span>
                      {stats.blocks.filter(block => visualStatus(block, now) === 'overdue').length} scheduled
                      {' '}block{stats.blocks.filter(block => visualStatus(block, now) === 'overdue').length === 1 ? '' : 's'} passed without a log.
                      {' '}Nothing was moved automatically.
                    </span>
                  </div>
                )}
              </section>

              {/* Commitments */}
              <section className={`${styles.panel} ${styles.commitmentsPanel}`} aria-labelledby="commitments-heading">
                <header className={`${styles.panelHeader} ${styles.panelHeaderTinted}`}>
                  <div className={styles.panelTitleWrap}>
                    <span className={`${styles.panelIcon} ${styles.panelIconGreen}`}><IconCheckCircle /></span>
                    <h2 id="commitments-heading" className={styles.panelTitle}>Daily commitments &amp; habit execution</h2>
                  </div>
                  <span className={filteredHabits.length > 0 && filteredHabits.every(habit => isComplete(checkInFor(habit.id, selectedDate, model.checkInMap))) ? styles.doneChip : styles.countChip}>
                    {filteredHabits.filter(habit => isComplete(checkInFor(habit.id, selectedDate, model.checkInMap))).length} of {filteredHabits.length} complete
                  </span>
                </header>

                {filteredHabits.length === 0 ? (
                  <div className={styles.inlineEmpty}>
                    <IconCheckCircle />
                    <div>
                      <strong>No habit commitments on this date.</strong>
                      <p>Habits scheduled for this weekday will appear here. Manage the schedule in Habits.</p>
                      <Link href="/habits" className={styles.inlineLink}>Open habits <IconExternal /></Link>
                    </div>
                  </div>
                ) : (
                  <ul className={styles.commitmentGrid}>
                    {filteredHabits.map(habit => {
                      const checkIn = checkInFor(habit.id, selectedDate, model.checkInMap);
                      const done = isComplete(checkIn);
                      const value = completionValue(habit, checkIn);
                      const target = targetFor(habit);
                      const missed = !done && selectedDate < today;
                      return (
                        <li key={habit.id} className={`${styles.commitmentRow} ${done ? styles.commitmentDone : ''} ${missed ? styles.commitmentMissed : ''}`}>
                          <button
                            type="button"
                            className={`${styles.commitCheck} ${done ? styles.commitCheckDone : ''}`}
                            onClick={() => void toggleHabit(habit)}
                            disabled={isFuture || busy === `habit:${habit.id}`}
                            aria-pressed={done}
                            aria-label={`${done ? 'Uncheck' : 'Check in'} ${habit.name} for ${formatDateShort(selectedDate)}`}
                          >
                            {busy === `habit:${habit.id}` ? '…' : done ? '✓' : ''}
                          </button>
                          <div className={styles.commitBody}>
                            <div className={styles.commitTop}>
                              <span className={`${styles.vectorDot} ${styles[`dot_${habit.vector}`]}`} aria-hidden="true" />
                              <strong className={styles.commitName}>{habit.name}</strong>
                              {missed && <span className={styles.missedTag}>Missed</span>}
                              {isFuture && <span className={styles.planningTag}>Planned</span>}
                            </div>
                            <span className={styles.commitDetail}>
                              {habit.completion_rule === 'binary'
                                ? done ? 'Completed · binary goal' : 'Open · binary goal'
                                : `${Math.round(value * 10) / 10}${habit.target_unit ? ` ${habit.target_unit}` : ''} of ${Math.round(target * 10) / 10}${habit.target_unit ? ` ${habit.target_unit}` : ''}`}
                              {checkIn?.note ? ` · “${checkIn.note}”` : ''}
                            </span>
                          </div>
                          <span className={`${styles.commitXp} ${vectorClass(habit.vector)}`}>
                            {done ? `+${habitXp(habit)}` : `${habitXp(habit)}`} XP
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <footer className={styles.panelFootTiny}>
                  <span><IconInfo /> Completed check-ins are stored against {formatDateShort(selectedDate)}.</span>
                  <Link href="/habits" className={styles.inlineLink}>Habits <IconExternal /></Link>
                </footer>
              </section>

              {/* Tasks */}
              <section className={`${styles.panel} ${styles.tasksPanel}`} aria-labelledby="tasks-heading">
                <header className={`${styles.panelHeader} ${styles.panelHeaderTinted}`}>
                  <div className={styles.panelTitleWrap}>
                    <span className={`${styles.panelIcon} ${styles.panelIconPurple}`}><IconTarget /></span>
                    <h2 id="tasks-heading" className={styles.panelTitle}>Tasks &amp; project missions</h2>
                  </div>
                  <span className={styles.auditMeta}>{formatDayMonth(selectedDate).toUpperCase()} audit · {filteredTasks.length}</span>
                </header>

                {filteredTasks.length === 0 ? (
                  <div className={styles.inlineEmpty}>
                    <IconTarget />
                    <div>
                      <strong>No mission work due or completed on this day.</strong>
                      <p>Tasks scheduled for this date and tasks completed on it are listed here.</p>
                      <Link href="/quests" className={styles.inlineLink}>Open quests <IconExternal /></Link>
                    </div>
                  </div>
                ) : (
                  <ul className={styles.taskList}>
                    {filteredTasks.map(ref => {
                      const completedHere = ref.task.completed_at
                        ? dateKey(new Date(ref.task.completed_at)) === selectedDate
                        : false;
                      const isBusy = busy === `task:${ref.task.id}`;
                      return (
                        <li key={`${ref.task.id}-${selectedDate}`} className={`${styles.taskRow} ${styles[`accent_${ref.quest.vector}`]}`}>
                          <div className={styles.taskBody}>
                            <div className={styles.taskTags}>
                              <span className={`${styles.miniTag} ${styles[`tag_${ref.quest.vector}`]}`}>
                                {VECTOR_LABELS[ref.quest.vector].toUpperCase()} // {ref.plan && !ref.plan.is_unassigned ? ref.plan.title.toUpperCase() : 'QUEST'}
                              </span>
                              <span className={styles.taskMission}>Mission: {ref.quest.title}</span>
                              {ref.task.overdue && ref.task.status !== 'completed' && (
                                <span className={styles.overdueTag}>Overdue</span>
                              )}
                              {completedHere && <span className={styles.completedHereTag}>Completed this day</span>}
                            </div>
                            <div className={styles.taskTitleRow}>
                              <h3 className={styles.taskTitle}>{ref.task.title}</h3>
                              <span className={`${styles.taskStatus} ${statusChipClass(ref.task.status)}`}>{taskStatusText(ref.task.status)}</span>
                              {ref.task.status === 'completed' && (
                                <span className={`${styles.taskXp} ${vectorClass(ref.quest.vector)}`}>+{taskXp(ref.task)} XP</span>
                              )}
                            </div>
                            {ref.task.description && <p className={styles.taskDesc}>{ref.task.description}</p>}
                          </div>
                          <div className={styles.taskActions}>
                            <button
                              type="button"
                              className={ref.task.status === 'completed' ? styles.taskActionSecondary : styles.taskActionPrimary}
                              onClick={() => void toggleTask(ref)}
                              disabled={isFuture || isBusy}
                              title={isFuture ? 'Tasks open when the day starts' : undefined}
                            >
                              {isBusy ? 'Saving…' : ref.task.status === 'completed' ? 'Reopen' : 'Complete'}
                            </button>
                            <Link href="/quests" className={styles.taskLink} aria-label={`Open ${ref.task.title} in quests`}>
                              <IconExternal />
                            </Link>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <footer className={styles.panelFootTiny}>
                  <span><IconInfo /> Task status and XP come from the quest roadmap; this panel references them.</span>
                  <span>{stats.tasksCompleted.length} completed on this day</span>
                </footer>
              </section>

              {/* Workout */}
              <section className={`${styles.panel} ${styles.workoutPanel}`} aria-labelledby="workout-heading">
                <header className={`${styles.panelHeader} ${styles.panelHeaderMuscle}`}>
                  <div className={styles.panelTitleWrap}>
                    <span className={`${styles.panelIcon} ${styles.panelIconRed}`}><IconDumbbell /></span>
                    <h2 id="workout-heading" className={styles.panelTitle}>
                      Muscle vector: {stats.sessions[0]?.name ?? 'training details'}
                    </h2>
                  </div>
                  {stats.sessions.some(item => (workoutPrs.get(item.id) ?? 0) > 0) && (
                    <span className={styles.prHeaderTag}>
                      {stats.sessions.reduce((sum, item) => sum + (workoutPrs.get(item.id) ?? 0), 0)} PR logged
                    </span>
                  )}
                </header>

                {stats.sessions.length === 0 ? (
                  <div className={styles.inlineEmpty}>
                    <IconDumbbell />
                    <div>
                      <strong>No workout recorded on this day.</strong>
                      <p>Completed workout sessions appear here with volume, sets and any new personal records.</p>
                      <Link href="/workout" className={styles.inlineLink}>Open workout log <IconExternal /></Link>
                    </div>
                  </div>
                ) : (
                  stats.sessions.map(session => {
                    const prs = detectPRs(session, data.sessions);
                    const prIds = new Set(prs.map(pr => pr.exercise_id));
                    const rpes = session.exercises
                      .flatMap(exercise => exercise.sets)
                      .map(set => set.rpe)
                      .filter((value): value is number => value != null);
                    const avgRpe = rpes.length ? Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 10) / 10 : null;
                    return (
                      <div key={session.id} className={styles.workoutBody}>
                        <div className={styles.workoutStats}>
                          <div>
                            <span>Session duration</span>
                            <strong>{session.duration_seconds ? `${Math.round(session.duration_seconds / 60)} mins` : '—'}</strong>
                          </div>
                          <div>
                            <span>Total volume</span>
                            <strong>{formatNumber(sessionTonnage(session))} kg</strong>
                          </div>
                          <div>
                            <span>Working sets</span>
                            <strong>{workingSetCount(session)} sets</strong>
                          </div>
                          <div>
                            <span>Avg intensity</span>
                            <strong>{avgRpe != null ? `RPE ${avgRpe}` : '—'}</strong>
                          </div>
                        </div>
                        <ol className={styles.exerciseList}>
                          {session.exercises.map((exercise, index) => {
                            const doneSets = exercise.sets.filter(set => set.completed && set.set_type !== 'warmup');
                            const isPr = prIds.has(exercise.exercise_id);
                            const summary = doneSets
                              .map(set => `${set.load == null ? 'BW' : `${Math.round(set.load * 10) / 10} ${set.unit}`} × ${set.reps ?? '—'}`)
                              .join(', ');
                            return (
                              <li key={exercise.id} className={styles.exerciseRow}>
                                <span className={styles.exerciseIndex}>{index + 1}.</span>
                                <span className={styles.exerciseName}>{exerciseName(exercise.exercise_id)}</span>
                                <span className={`${styles.exerciseSets} ${isPr ? styles.exercisePr : ''}`}>
                                  {summary || 'No completed sets'}{isPr ? ' (new PR)' : ''}
                                </span>
                              </li>
                            );
                          })}
                        </ol>
                        {session.notes && <p className={styles.workoutNote}>{session.notes}</p>}
                        <div className={styles.workoutFoot}>
                          <span><IconClock /> {formatTimeRange(session.start_time, session.end_time ?? session.start_time)}</span>
                          <span>{sessionXP(session)} XP · 10 per completed working set</span>
                          <Link href="/workout" className={styles.inlineLink}>Open session <IconExternal /></Link>
                        </div>
                      </div>
                    );
                  })
                )}
              </section>

              {/* Reflection */}
              <section className={`${styles.panel} ${styles.reflectionPanel}`} aria-labelledby="reflection-heading">
                <header className={`${styles.panelHeader} ${styles.panelHeaderTinted}`}>
                  <div className={styles.panelTitleWrap}>
                    <span className={`${styles.panelIcon} ${styles.panelIconNeutral}`}><IconLock /></span>
                    <h2 id="reflection-heading" className={styles.panelTitle}>Daily reflection &amp; debrief</h2>
                    <span className={styles.privateTag}><IconLock /> Private</span>
                  </div>
                  <span className={styles.reflectionStamp}>
                    {isFuture
                      ? 'Opens on the day'
                      : reflectionRow
                        ? `${reflectionTimestamp(reflectionRow)} logged`
                        : 'Not written yet'}
                  </span>
                </header>

                <div className={styles.reflectionBody}>
                  {isFuture ? (
                    <div className={styles.inlineEmpty}>
                      <IconLock />
                      <div>
                        <strong>Reflection is private and date-bound.</strong>
                        <p>You can write this debrief once {formatDateFull(selectedDate)} begins.</p>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className={styles.reflectionGrid}>
                        <label className={styles.reflectionField}>
                          <span className={styles.reflectionLabel}>What went well (the win)</span>
                          <textarea
                            value={reflection.win}
                            onChange={event => {
                              setReflection(prev => ({ ...prev, win: event.target.value }));
                              setReflectionDirty(true);
                            }}
                            placeholder="One honest win from today."
                            rows={5}
                            maxLength={4000}
                          />
                        </label>
                        <label className={styles.reflectionField}>
                          <span className={`${styles.reflectionLabel} ${styles.reflectionLabelTune}`}>What to tune / improve</span>
                          <textarea
                            value={reflection.tune}
                            onChange={event => {
                              setReflection(prev => ({ ...prev, tune: event.target.value }));
                              setReflectionDirty(true);
                            }}
                            placeholder="One adjustment for tomorrow."
                            rows={5}
                            maxLength={4000}
                          />
                        </label>
                      </div>
                      <div className={styles.reflectionFooter}>
                        <div className={styles.reflectionScales}>
                          <label>
                            <span>Energy</span>
                            <select
                              value={reflection.energy ?? ''}
                              onChange={event => {
                                setReflection(prev => ({ ...prev, energy: event.target.value ? Number(event.target.value) : null }));
                                setReflectionDirty(true);
                              }}
                            >
                              <option value="">—</option>
                              {[1, 2, 3, 4, 5].map(value => <option key={value} value={value}>{value} / 5</option>)}
                            </select>
                          </label>
                          <label>
                            <span>Mood</span>
                            <select
                              value={reflection.mood ?? ''}
                              onChange={event => {
                                setReflection(prev => ({ ...prev, mood: event.target.value ? Number(event.target.value) : null }));
                                setReflectionDirty(true);
                              }}
                            >
                              <option value="">—</option>
                              {[1, 2, 3, 4, 5].map(value => <option key={value} value={value}>{value} / 5</option>)}
                            </select>
                          </label>
                          {reflectionDirty && <span className={styles.unsavedTag}>Unsaved changes</span>}
                        </div>
                        <button
                          type="button"
                          className="btn-primary"
                          onClick={() => void saveReflection()}
                          disabled={reflectionSaving || !reflectionDirty}
                        >
                          {reflectionSaving ? 'Saving…' : 'Save reflection'}
                        </button>
                      </div>
                      <p className={styles.reflectionPrivacy}>
                        <IconLock /> Private user content. It is only included in a report when you explicitly include it.
                      </p>
                    </>
                  )}
                </div>
              </section>
            </div>

            {/* ── Rail ──────────────────────────────────────────────────────── */}
            <aside className={styles.rail} aria-label="Day chronology, XP ledger and record integrity">

              <section className={styles.railCard} aria-labelledby="chronology-heading">
                <header className={styles.railHeader}>
                  <div className={styles.panelTitleWrap}>
                    <span className={styles.railIcon}><IconClock /></span>
                    <h2 id="chronology-heading" className={styles.railTitle}>Day chronology</h2>
                  </div>
                  <span className={styles.railMeta}>24h timeline</span>
                </header>

                {chronology.length === 0 ? (
                  <div className={styles.railEmpty}>
                    <p>No dated activity for this day yet.</p>
                  </div>
                ) : (
                  <ol className={styles.chronologyList}>
                    {chronology.map(item => (
                      <li key={item.id} className={styles.chronologyItem}>
                        <span className={`${styles.chronologyDot} ${styles[`chrono_${item.kind}`]} ${styles[`chronoStatus_${item.status}`]}`} aria-hidden="true" />
                        <div className={styles.chronologyBody}>
                          <span className={styles.chronologyTime}>
                            {item.kind === 'block' ? item.timeLabel : formatClockTime(item.at)}
                          </span>
                          <strong className={styles.chronologyTitle}>{item.title}</strong>
                          <span className={styles.chronologyDetail}>
                            {item.status === 'late' ? 'No log recorded · ' : ''}
                            {item.detail}
                          </span>
                          {item.href && (
                            <Link href={item.href} className={styles.chronologyLink}>
                              Source <IconExternal />
                            </Link>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              <section className={styles.railCard} aria-labelledby="ledger-heading">
                <header className={styles.railHeader}>
                  <div className={styles.panelTitleWrap}>
                    <span className={`${styles.railIcon} ${styles.railIconGreen}`}><IconBolt /></span>
                    <h2 id="ledger-heading" className={styles.railTitle}>XP ledger ({formatDayMonth(selectedDate)})</h2>
                  </div>
                  <span className={`${styles.ledgerNet} ${ledgerNet > 0 ? styles.ledgerNetPositive : ''}`}>
                    {ledgerNet > 0 ? '+' : ''}{ledgerNet} net
                  </span>
                </header>

                {filteredLedger.length === 0 ? (
                  <div className={styles.railEmpty}>
                    <p>No XP recorded on this day.</p>
                    <span>XP is only earned from completed records.</span>
                  </div>
                ) : (
                  <ul className={styles.ledgerList}>
                    {[...filteredLedger].sort((a, b) => b.at.localeCompare(a.at)).map(entry => (
                      <li key={entry.id} className={styles.ledgerRow}>
                        <div className={styles.ledgerCopy}>
                          <span className={styles.ledgerLabel}>{entry.label}</span>
                          {entry.detail && <span className={styles.ledgerDetail}>{entry.detail}</span>}
                        </div>
                        <span className={`${styles.ledgerAmount} ${vectorClass(entry.vector)}`}>
                          +{entry.amount} {entry.vector.toUpperCase()}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <footer className={styles.railFoot}>
                  <span>{data.ledgerAuthoritative ? 'Source: xp_ledger' : 'Computed from completed records'}</span>
                  <span>{filteredLedger.length} entries</span>
                </footer>
              </section>

              <section className={styles.railCard} aria-labelledby="integrity-heading">
                <header className={styles.railHeader}>
                  <div className={styles.panelTitleWrap}>
                    <span className={`${styles.railIcon} ${styles.railIconGreen}`}><IconShield /></span>
                    <h2 id="integrity-heading" className={styles.railTitle}>Record integrity</h2>
                  </div>
                </header>
                <div className={styles.integrityBody}>
                  <p>
                    Days without entries are marked as <strong>Unlogged</strong>. Records are dated and append-only;
                    this checksum covers the records shown for the selected day.
                  </p>
                  <div className={styles.integrityRow}>
                    <span className={styles.fieldLabel}>Day</span>
                    <span className={styles.integrityValue}>{stats.activityCount > 0 ? `${stats.activityCount} records` : 'Unlogged'}</span>
                  </div>
                  <div className={styles.integrityRow}>
                    <span className={styles.fieldLabel}>Sync hash</span>
                    <span className={`${styles.integrityValue} ${styles.mono}`}>#{checksum}</span>
                    <button type="button" className={styles.hashCopy} onClick={() => void copyChecksum()} aria-label="Copy record checksum">
                      <IconCopy />
                    </button>
                  </div>
                  <div className={styles.integrityRow}>
                    <span className={styles.fieldLabel}>Storage</span>
                    <span className={styles.integrityValue}>
                      {data.storage === 'demo' ? 'Demo · this browser' : data.storage === 'local' ? 'Cloud + device overlay' : 'Supabase · synced'}
                    </span>
                  </div>
                  <p className={styles.integrityNote}>
                    A checksum is not a signature. It only shows that the visible records changed.
                  </p>
                </div>
              </section>

              <section className={styles.railCard} aria-labelledby="sources-heading">
                <header className={styles.railHeader}>
                  <div className={styles.panelTitleWrap}>
                    <span className={`${styles.railIcon} ${styles.railIconNeutral}`}><IconInfo /></span>
                    <h2 id="sources-heading" className={styles.railTitle}>Sources &amp; privacy</h2>
                  </div>
                  {isDemo && <span className={styles.demoTag}>Demo</span>}
                </header>
                <div className={styles.sourcesBody}>
                  <ul className={styles.sourceList}>
                    <li>
                      <Link href="/habits">Habit check-ins</Link>
                      <span>{data.checkIns.length} records</span>
                    </li>
                    <li>
                      <Link href="/quests">Tasks &amp; missions</Link>
                      <span>{data.tasks.length} tasks</span>
                    </li>
                    <li>
                      <Link href="/workout">Workout sessions</Link>
                      <span>{data.sessions.length} sessions</span>
                    </li>
                    <li>
                      <span>Calendar blocks</span>
                      <span>{data.blocks.length} blocks</span>
                    </li>
                    <li>
                      <span>Daily reflections</span>
                      <span>{data.reflections.length} entries</span>
                    </li>
                  </ul>
                  <p className={styles.sourcesNote}>
                    Reflection text is private user content. Reports are generated on this device and never uploaded.
                  </p>
                  <button type="button" className={styles.linkBtn} onClick={() => void explainMetrics()}>
                    <IconInfo /> Read metric definitions
                  </button>
                </div>
              </section>
            </aside>
          </div>
        )}
      </div>

      {toast && (
        <div
          className={`${styles.toast} ${toast.type === 'error' ? styles.toastError : toast.type === 'warning' ? styles.toastWarning : styles.toastSuccess}`}
          role="status"
        >
          {toast.type === 'success' ? <IconCheckCircle /> : <IconInfo />}
          {toast.message}
        </div>
      )}

      {modal && (
        <BlockModal
          key={`${modal.mode}-${modal.editingId ?? 'new'}-${modal.draft.date}-${modal.draft.start}`}
          mode={modal.mode}
          draft={modal.draft}
          today={today}
          linkOptions={linkOptions}
          occurrencesOnDate={stats?.blocks ?? []}
          editingId={modal.editingId}
          saving={savingBlock}
          formError={blockError}
          onClose={() => {
            setModal(null);
            setBlockError('');
          }}
          onSave={input => void handleSaveBlock(input)}
          onDelete={() => void handleDeleteBlock()}
        />
      )}

      {report.open && (
        <ReportModal
          data={data}
          initialType={report.type}
          date={selectedDate}
          onClose={() => setReport(prev => ({ ...prev, open: false }))}
          onDone={message => showToast('success', message)}
        />
      )}
    </AppShell>
  );
}
