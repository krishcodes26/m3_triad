/**
 * Local fallback store for calendar blocks and reflections.
 *
 * Live writes go to Supabase first. If the hosted project rejects the write
 * (offline, RLS, expired session) the row is kept here under the signed-in
 * user's id so planning still works. Local rows are prefixed `local-`, merged
 * into the snapshot on load and explicitly labelled in the UI. A successful
 * retry copies them to the cloud and removes the local copy.
 */

import type { BlockCategory, BlockStatus, CalendarBlock, DailyReflection, RecurrenceRule } from '@/app/calendar/types';

export interface LocalCalendarDb {
  blocks: CalendarBlock[];
  reflections: DailyReflection[];
  /** local block id → cloud uuid after a partial sync, so retries never duplicate. */
  mappings?: Record<string, string>;
}

const PREFIX = 'local-';

export function isLocalCalendarId(id: string): boolean {
  return id.startsWith(PREFIX);
}

function storageKey(userId: string): string {
  return `m3triad:local-calendar:${userId}`;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function load(userId: string): LocalCalendarDb {
  if (!isBrowser()) return { blocks: [], reflections: [], mappings: {} };
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return { blocks: [], reflections: [], mappings: {} };
    const parsed = JSON.parse(raw) as LocalCalendarDb;
    if (Array.isArray(parsed?.blocks) && Array.isArray(parsed?.reflections)) {
      return {
        blocks: parsed.blocks,
        reflections: parsed.reflections,
        mappings: parsed.mappings && typeof parsed.mappings === 'object' ? parsed.mappings : {},
      };
    }
  } catch {
    /* corrupt/blocked storage */
  }
  return { blocks: [], reflections: [], mappings: {} };
}

function persist(userId: string, db: LocalCalendarDb): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(db));
  } catch {
    /* storage blocked */
  }
}

function newLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${PREFIX}${crypto.randomUUID()}`;
  }
  return `${PREFIX}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export interface LocalBlockInput {
  title: string;
  start_time: string;
  end_time: string;
  timezone: string;
  category: BlockCategory;
  status: BlockStatus;
  linked_entity_type: CalendarBlock['linked_entity_type'];
  linked_entity_id: string | null;
  recurrence_rule: RecurrenceRule;
}

export function getLocalCalendar(userId: string): LocalCalendarDb {
  return load(userId);
}

export function createLocalBlock(userId: string, input: LocalBlockInput): CalendarBlock {
  const db = load(userId);
  const now = new Date().toISOString();
  const block: CalendarBlock = {
    id: newLocalId(),
    user_id: userId,
    title: input.title.trim(),
    start_time: input.start_time,
    end_time: input.end_time,
    timezone: input.timezone,
    linked_entity_type: input.linked_entity_type,
    linked_entity_id: input.linked_entity_id,
    category: input.category,
    status: input.status,
    recurrence_rule: input.recurrence_rule,
    created_at: now,
    updated_at: now,
    local: true,
  };
  db.blocks.push(block);
  persist(userId, db);
  return block;
}

export function updateLocalBlock(userId: string, blockId: string, input: LocalBlockInput): CalendarBlock | null {
  const db = load(userId);
  const index = db.blocks.findIndex(block => block.id === blockId);
  if (index === -1) return null;
  const block: CalendarBlock = {
    ...db.blocks[index],
    title: input.title.trim(),
    start_time: input.start_time,
    end_time: input.end_time,
    timezone: input.timezone,
    linked_entity_type: input.linked_entity_type,
    linked_entity_id: input.linked_entity_id,
    category: input.category,
    status: input.status,
    recurrence_rule: input.recurrence_rule,
    updated_at: new Date().toISOString(),
    local: true,
  };
  db.blocks[index] = block;
  persist(userId, db);
  return block;
}

/** Store a full block (used when a cloud update fails, keeping the same id). */
export function upsertLocalBlock(userId: string, block: CalendarBlock): void {
  const db = load(userId);
  const index = db.blocks.findIndex(row => row.id === block.id);
  if (index >= 0) db.blocks[index] = { ...block, local: true };
  else db.blocks.push({ ...block, local: true });
  persist(userId, db);
}

export function deleteLocalBlock(userId: string, blockId: string): boolean {
  const db = load(userId);
  const before = db.blocks.length;
  db.blocks = db.blocks.filter(block => block.id !== blockId);
  persist(userId, db);
  return db.blocks.length !== before;
}

export function saveLocalReflection(
  userId: string,
  date: string,
  text: string | null,
  energy: number | null,
  mood: number | null,
): DailyReflection {
  const db = load(userId);
  const index = db.reflections.findIndex(reflection => reflection.reflection_date === date);
  const now = new Date().toISOString();
  const row: DailyReflection = {
    id: index >= 0 ? db.reflections[index].id : newLocalId(),
    user_id: userId,
    reflection_date: date,
    reflection_text: text,
    energy_level: energy,
    mood_score: mood,
    created_at: index >= 0 ? db.reflections[index].created_at : now,
    updated_at: now,
    local: true,
  };
  if (index >= 0) db.reflections[index] = row;
  else db.reflections.push(row);
  persist(userId, db);
  return row;
}

export function removeLocalBlock(userId: string, blockId: string): void {
  const db = load(userId);
  db.blocks = db.blocks.filter(block => block.id !== blockId);
  if (db.mappings) delete db.mappings[blockId];
  persist(userId, db);
}

export function removeLocalReflection(userId: string, date: string): void {
  const db = load(userId);
  db.reflections = db.reflections.filter(reflection => reflection.reflection_date !== date);
  persist(userId, db);
}

export function setLocalBlockMapping(userId: string, localId: string, cloudId: string): void {
  const db = load(userId);
  db.mappings = { ...(db.mappings ?? {}), [localId]: cloudId };
  persist(userId, db);
}
