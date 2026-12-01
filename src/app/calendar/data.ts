/**
 * Calendar data layer.
 *
 * Reads the canonical records the calendar presents (blocks, check-ins, tasks,
 * workouts, reflections, XP ledger rows) and writes only two things: time
 * blocks and the private daily reflection. Everything else is referenced, not
 * duplicated.
 *
 * Demo mode reads the seeded local stores. Live mode reads Supabase; writes
 * that the server rejects are kept in a clearly-labelled browser overlay until
 * the next successful sync.
 */

import { supabase } from '@/lib/supabase';
import { isDemoMode } from '@/lib/demo';
import * as demo from '@/lib/demo/calendar';
import * as local from '@/lib/calendar/local';
import { getQuests } from '@/app/quests/data';
import { getHabits } from '@/app/habits/data';
import { getWorkoutSnapshot } from '@/app/workout/data';
import type { Vector } from '@/app/habits/types';
import type {
  BlockCategory, BlockStatus, CalendarBlock, CalendarData, DailyReflection, FocusSession,
  RecurrenceRule, XpLedgerRow,
} from './types';
import { flattenTasks } from './types';

export type BlockInput = demo.BlockInput;

export interface CalendarSyncResult {
  synced: number;
  failed: number;
  remaining: number;
}

const BLOCK_CATEGORIES: BlockCategory[] = ['focus', 'workout', 'nutrition', 'money', 'recovery', 'admin'];
const BLOCK_STATUSES: BlockStatus[] = ['scheduled', 'completed', 'skipped'];
const RECURRENCE: RecurrenceRule[] = ['', 'daily', 'weekdays', 'weekly'];
const LINK_TYPES: Array<CalendarBlock['linked_entity_type']> = ['task', 'habit', 'mission', 'workout'];

function nowIso() {
  return new Date().toISOString();
}

/* ════════════════════════════════════════════════════════════════════════
   ROW MAPPING
   ════════════════════════════════════════════════════════════════════════ */

function rowToBlock(row: Record<string, unknown>): CalendarBlock {
  const category = BLOCK_CATEGORIES.includes(row.category as BlockCategory)
    ? (row.category as BlockCategory)
    : 'admin';
  const status = BLOCK_STATUSES.includes(row.status as BlockStatus)
    ? (row.status as BlockStatus)
    : 'scheduled';
  const recurrence = typeof row.recurrence_rule === 'string' && RECURRENCE.includes(row.recurrence_rule as RecurrenceRule)
    ? (row.recurrence_rule as RecurrenceRule)
    : '';
  const linkType = LINK_TYPES.includes(row.linked_entity_type as CalendarBlock['linked_entity_type'])
    ? (row.linked_entity_type as CalendarBlock['linked_entity_type'])
    : null;

  return {
    id: String(row.id),
    user_id: String(row.user_id ?? ''),
    title: String(row.title ?? 'Untitled block'),
    start_time: String(row.start_time ?? ''),
    end_time: String(row.end_time ?? ''),
    timezone: String(row.timezone ?? 'UTC'),
    linked_entity_type: linkType,
    linked_entity_id: row.linked_entity_id ? String(row.linked_entity_id) : null,
    category,
    status,
    recurrence_rule: recurrence,
    created_at: String(row.created_at ?? ''),
    updated_at: String(row.updated_at ?? ''),
    local: false,
  };
}

function rowToReflection(row: Record<string, unknown>): DailyReflection {
  return {
    id: String(row.id),
    user_id: String(row.user_id ?? ''),
    reflection_date: String(row.reflection_date ?? '').slice(0, 10),
    reflection_text: row.reflection_text == null ? null : String(row.reflection_text),
    energy_level: row.energy_level == null ? null : Number(row.energy_level),
    mood_score: row.mood_score == null ? null : Number(row.mood_score),
    created_at: String(row.created_at ?? ''),
    updated_at: String(row.updated_at ?? ''),
    local: false,
  };
}

function rowToFocusSession(row: Record<string, unknown>): FocusSession {
  return {
    id: String(row.id),
    start_time: String(row.start_time ?? ''),
    end_time: row.end_time ? String(row.end_time) : null,
    duration_seconds: row.duration_seconds == null ? null : Number(row.duration_seconds),
    category: row.category ? String(row.category) : null,
    related_task_id: row.related_task_id ? String(row.related_task_id) : null,
    related_mission_id: row.related_mission_id ? String(row.related_mission_id) : null,
    interruption_count: row.interruption_count == null ? 0 : Number(row.interruption_count),
    notes: row.notes ? String(row.notes) : null,
  };
}

function rowToLedger(row: Record<string, unknown>): XpLedgerRow {
  const vector: Vector = row.vector === 'mind' || row.vector === 'muscle' || row.vector === 'money'
    ? row.vector
    : 'mind';
  return {
    id: String(row.id),
    vector,
    source_type: String(row.source_type ?? 'other'),
    source_id: row.source_id ? String(row.source_id) : null,
    amount: row.amount == null ? 0 : Number(row.amount),
    explanation: row.explanation ? String(row.explanation) : null,
    created_at: String(row.created_at ?? ''),
  };
}

function blockToRow(userId: string, input: BlockInput) {
  return {
    user_id: userId,
    title: input.title.trim(),
    start_time: input.start_time,
    end_time: input.end_time,
    timezone: typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC',
    linked_entity_type: input.linked_entity_type,
    linked_entity_id: input.linked_entity_id,
    category: input.category,
    status: input.status,
    recurrence_rule: input.recurrence_rule || null,
    updated_at: nowIso(),
  };
}

/* ════════════════════════════════════════════════════════════════════════
   LOAD
   ════════════════════════════════════════════════════════════════════════ */

function mergeBlocks(cloud: CalendarBlock[], overlay: CalendarBlock[]): CalendarBlock[] {
  const map = new Map(cloud.map(block => [block.id, block]));
  for (const block of overlay) map.set(block.id, block);
  return [...map.values()].sort((a, b) => a.start_time.localeCompare(b.start_time));
}

function mergeReflections(cloud: DailyReflection[], overlay: DailyReflection[]): DailyReflection[] {
  const map = new Map(cloud.map(reflection => [reflection.reflection_date, reflection]));
  for (const reflection of overlay) map.set(reflection.reflection_date, reflection);
  return [...map.values()];
}

export async function loadCalendarData(userId: string): Promise<CalendarData> {
  if (isDemoMode()) {
    const [calendar, quests, habits, workouts] = await Promise.all([
      demo.getCalendarSnapshot(userId),
      getQuests(userId),
      getHabits(userId),
      getWorkoutSnapshot(userId),
    ]);
    return {
      blocks: calendar.blocks,
      reflections: calendar.reflections,
      quests,
      tasks: flattenTasks(quests),
      habits: habits.habits,
      checkIns: habits.checkIns,
      sessions: workouts.sessions,
      focusSessions: [],
      ledger: [],
      storage: 'demo',
      ledgerAuthoritative: false,
    };
  }

  // Reconnect first: anything written while offline is copied up before read.
  try {
    await syncLocalCalendar(userId);
  } catch (error) {
    console.error('loadCalendarData local → cloud sync:', error);
  }

  const [blocksResult, reflectionsResult, focusResult, ledgerResult, questsResult, habitsResult, workoutsResult] =
    await Promise.allSettled([
      supabase.from('calendar_blocks').select('*').eq('user_id', userId).order('start_time', { ascending: true }),
      supabase.from('daily_reflections').select('*').eq('user_id', userId),
      supabase.from('focus_sessions').select('*').eq('user_id', userId).order('start_time', { ascending: false }).limit(2000),
      supabase.from('xp_ledger').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(5000),
      getQuests(userId),
      getHabits(userId),
      getWorkoutSnapshot(userId),
    ]);

  const failures: string[] = [];

  let cloudBlocks: CalendarBlock[] = [];
  if (blocksResult.status === 'fulfilled' && !blocksResult.value.error) {
    cloudBlocks = (blocksResult.value.data ?? []).map(row => rowToBlock(row as Record<string, unknown>));
  } else {
    failures.push('blocks');
  }

  let cloudReflections: DailyReflection[] = [];
  if (reflectionsResult.status === 'fulfilled' && !reflectionsResult.value.error) {
    cloudReflections = (reflectionsResult.value.data ?? []).map(row => rowToReflection(row as Record<string, unknown>));
  } else {
    failures.push('reflections');
  }

  let focusSessions: FocusSession[] = [];
  if (focusResult.status === 'fulfilled' && !focusResult.value.error) {
    focusSessions = (focusResult.value.data ?? []).map(row => rowToFocusSession(row as Record<string, unknown>));
  }

  let ledger: XpLedgerRow[] = [];
  let ledgerAuthoritative = false;
  if (ledgerResult.status === 'fulfilled' && !ledgerResult.value.error) {
    ledger = (ledgerResult.value.data ?? []).map(row => rowToLedger(row as Record<string, unknown>));
    ledgerAuthoritative = ledger.length > 0;
  }

  const quests = questsResult.status === 'fulfilled' ? questsResult.value : [];
  if (questsResult.status === 'rejected') failures.push('quests');
  const habits = habitsResult.status === 'fulfilled' ? habitsResult.value : { habits: [], checkIns: [] };
  if (habitsResult.status === 'rejected') failures.push('habits');
  const sessions = workoutsResult.status === 'fulfilled' ? workoutsResult.value.sessions : [];
  if (workoutsResult.status === 'rejected') failures.push('workouts');

  // The page can still be useful with only some sources; it cannot be useful
  // with none of them.
  if (failures.length >= 5) {
    throw new Error(`Calendar sources unavailable: ${failures.join(', ')}`);
  }

  const overlay = local.getLocalCalendar(userId);
  const blocks = mergeBlocks(cloudBlocks, overlay.blocks);
  const reflections = mergeReflections(cloudReflections, overlay.reflections);

  return {
    blocks,
    reflections,
    quests,
    tasks: flattenTasks(quests),
    habits: habits.habits,
    checkIns: habits.checkIns,
    sessions,
    focusSessions,
    ledger,
    storage: overlay.blocks.length || overlay.reflections.length ? 'local' : 'cloud',
    ledgerAuthoritative,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   BLOCK WRITES
   ════════════════════════════════════════════════════════════════════════ */

export interface BlockWriteResult {
  block: CalendarBlock | null;
  local: boolean;
  message?: string;
}

export async function createCalendarBlock(userId: string, input: BlockInput): Promise<BlockWriteResult> {
  if (isDemoMode()) {
    const block = await demo.createBlock(userId, input);
    return { block, local: false };
  }

  const { data, error } = await supabase
    .from('calendar_blocks')
    .insert(blockToRow(userId, input))
    .select('*')
    .single();

  if (error || !data) {
    if (error) console.error('createCalendarBlock (saving on device):', error);
    const block = local.createLocalBlock(userId, {
      ...input,
      timezone: typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC',
    });
    return {
      block,
      local: true,
      message: 'Saved on this device — it will sync when the connection returns.',
    };
  }

  return { block: rowToBlock(data as Record<string, unknown>), local: false };
}

export async function updateCalendarBlock(
  userId: string,
  blockId: string,
  input: BlockInput,
): Promise<BlockWriteResult> {
  if (isDemoMode()) {
    const block = await demo.updateBlock(blockId, input);
    return { block, local: false };
  }

  if (local.isLocalCalendarId(blockId)) {
    const block = local.updateLocalBlock(userId, blockId, {
      ...input,
      timezone: typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC',
    });
    return { block, local: true };
  }

  const { data, error } = await supabase
    .from('calendar_blocks')
    .update(blockToRow(userId, input))
    .eq('id', blockId)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error || !data) {
    if (error) console.error('updateCalendarBlock (saving on device):', error);
    const existing = local.getLocalCalendar(userId).blocks.find(block => block.id === blockId);
    const fallback: CalendarBlock = {
      id: blockId,
      user_id: userId,
      title: input.title.trim(),
      start_time: input.start_time,
      end_time: input.end_time,
      timezone: typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC',
      linked_entity_type: input.linked_entity_type,
      linked_entity_id: input.linked_entity_id,
      category: input.category,
      status: input.status,
      recurrence_rule: input.recurrence_rule,
      created_at: existing?.created_at ?? nowIso(),
      updated_at: nowIso(),
      local: true,
    };
    local.upsertLocalBlock(userId, fallback);
    return {
      block: fallback,
      local: true,
      message: 'Saved on this device — it will sync when the connection returns.',
    };
  }

  return { block: rowToBlock(data as Record<string, unknown>), local: false };
}

export async function deleteCalendarBlock(userId: string, blockId: string): Promise<boolean> {
  if (isDemoMode()) return demo.deleteBlock(blockId);

  if (local.isLocalCalendarId(blockId)) return local.deleteLocalBlock(userId, blockId);

  local.deleteLocalBlock(userId, blockId);
  const { error } = await supabase
    .from('calendar_blocks')
    .delete()
    .eq('id', blockId)
    .eq('user_id', userId);

  if (error) {
    console.error('deleteCalendarBlock:', error);
    return false;
  }
  return true;
}

/* ════════════════════════════════════════════════════════════════════════
   REFLECTION WRITES
   ════════════════════════════════════════════════════════════════════════ */

export async function saveCalendarReflection(
  userId: string,
  date: string,
  text: string | null,
  energy: number | null,
  mood: number | null,
): Promise<{ reflection: DailyReflection | null; local: boolean }> {
  if (isDemoMode()) {
    return { reflection: await demo.saveReflection(userId, date, text, energy, mood), local: false };
  }

  const row = {
    user_id: userId,
    reflection_date: date,
    reflection_text: text,
    energy_level: energy,
    mood_score: mood,
    updated_at: nowIso(),
  };

  const { data, error } = await supabase
    .from('daily_reflections')
    .upsert(row, { onConflict: 'user_id,reflection_date' })
    .select('*')
    .single();

  if (error || !data) {
    if (error) console.error('saveCalendarReflection (saving on device):', error);
    return { reflection: local.saveLocalReflection(userId, date, text, energy, mood), local: true };
  }

  return { reflection: rowToReflection(data as Record<string, unknown>), local: false };
}

/* ════════════════════════════════════════════════════════════════════════
   LOCAL → CLOUD RECONCILIATION
   ════════════════════════════════════════════════════════════════════════ */

const syncInFlight = new Map<string, Promise<CalendarSyncResult>>();

export function syncLocalCalendar(userId: string): Promise<CalendarSyncResult> {
  const running = syncInFlight.get(userId);
  if (running) return running;

  const task = (async (): Promise<CalendarSyncResult> => {
    if (isDemoMode()) return { synced: 0, failed: 0, remaining: 0 };

    const snapshot = local.getLocalCalendar(userId);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return {
        synced: 0,
        failed: 0,
        remaining: snapshot.blocks.length + snapshot.reflections.length,
      };
    }

    let synced = 0;
    let failed = 0;

    for (const block of snapshot.blocks) {
      const input: BlockInput = {
        title: block.title,
        start_time: block.start_time,
        end_time: block.end_time,
        category: block.category,
        status: block.status,
        linked_entity_type: block.linked_entity_type,
        linked_entity_id: block.linked_entity_id,
        recurrence_rule: block.recurrence_rule,
      };

      if (local.isLocalCalendarId(block.id)) {
        const { error } = await supabase.from('calendar_blocks').insert(blockToRow(userId, input));
        if (error) {
          console.error('syncLocalCalendar insert:', error);
          failed += 1;
          continue;
        }
      } else {
        const { error } = await supabase
          .from('calendar_blocks')
          .update(blockToRow(userId, input))
          .eq('id', block.id)
          .eq('user_id', userId);
        if (error) {
          console.error('syncLocalCalendar update:', error);
          failed += 1;
          continue;
        }
      }

      local.removeLocalBlock(userId, block.id);
      synced += 1;
    }

    for (const reflection of snapshot.reflections) {
      const { error } = await supabase
        .from('daily_reflections')
        .upsert({
          user_id: userId,
          reflection_date: reflection.reflection_date,
          reflection_text: reflection.reflection_text,
          energy_level: reflection.energy_level,
          mood_score: reflection.mood_score,
          updated_at: nowIso(),
        }, { onConflict: 'user_id,reflection_date' });

      if (error) {
        console.error('syncLocalCalendar reflection:', error);
        failed += 1;
        continue;
      }

      local.removeLocalReflection(userId, reflection.reflection_date);
      synced += 1;
    }

    const remaining = local.getLocalCalendar(userId);
    return {
      synced,
      failed,
      remaining: remaining.blocks.length + remaining.reflections.length,
    };
  })().finally(() => {
    syncInFlight.delete(userId);
  });

  syncInFlight.set(userId, task);
  return task;
}
