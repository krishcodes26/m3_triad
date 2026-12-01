/**
 * Local demo data for the calendar.
 *
 * Time blocks and daily reflections are seeded for the trailing year so the
 * annual activity matrix, planner and day reports are meaningful during design
 * review. Unlike the SVG reference, every cell is produced by a real dated
 * record in this store — nothing is copied from the design.
 *
 * The store is versioned and persisted in localStorage. It is only used while
 * demo mode is on (see `src/lib/demo.ts`).
 */

import type {
  BlockCategory, BlockStatus, CalendarBlock, DailyReflection, RecurrenceRule,
} from '@/app/calendar/types';
import { addDaysKey, dateKey, isoAt, localTimeZone, todayKey } from '@/app/calendar/types';
import type { Vector } from '@/app/habits/types';

export interface BlockInput {
  title: string;
  start_time: string;
  end_time: string;
  category: BlockCategory;
  status: BlockStatus;
  linked_entity_type: CalendarBlock['linked_entity_type'];
  linked_entity_id: string | null;
  recurrence_rule: RecurrenceRule;
}

export interface CalendarSnapshot {
  blocks: CalendarBlock[];
  reflections: DailyReflection[];
}

interface DemoDb extends CalendarSnapshot {
  version: number;
}

const SCHEMA_VERSION = 1;
const STORAGE_KEY = 'm3triad:demo-calendar-db';
const DEMO_USER = '00000000-0000-4000-8000-000000000001';
const DAYS_BACK = 364;

let cache: DemoDb | null = null;

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function load(): DemoDb {
  if (cache) return cache;
  if (isBrowser()) {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as DemoDb;
        if (parsed?.version === SCHEMA_VERSION && Array.isArray(parsed.blocks)) {
          cache = parsed;
          return cache;
        }
      }
    } catch {
      /* corrupt or blocked storage — reseed */
    }
  }
  cache = seed();
  persist(cache);
  return cache;
}

function persist(db: DemoDb): void {
  cache = db;
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    /* storage full or blocked — in-memory still works */
  }
}

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `calendar-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Deterministic FNV-1a so seeded statuses stay stable across reloads. */
function hash(value: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/* ════════════════════════════════════════════════════════════════════════
   SEED
   ════════════════════════════════════════════════════════════════════════ */

interface Template {
  title: string;
  category: BlockCategory;
  start: string;
  end: string;
  /** 0 = Monday … 6 = Sunday. Empty means every day. */
  days?: number[];
  linkType?: CalendarBlock['linked_entity_type'];
  linkId?: string;
  /** Which weekday templates replace this one (e.g. workout vs zone 2). */
  skip?: number[];
}

const TEMPLATES: Template[] = [
  {
    title: 'Wake-up & sleep score log',
    category: 'recovery',
    start: '06:55',
    end: '07:40',
    linkType: 'habit',
    linkId: 'habit-sleep-target',
  },
  {
    title: 'Zone 2 cardio',
    category: 'workout',
    start: '07:30',
    end: '08:15',
    days: [1, 3],
    linkType: 'habit',
    linkId: 'habit-zone-2',
  },
  {
    title: 'Deep focus session I',
    category: 'focus',
    start: '08:30',
    end: '10:00',
    days: [0, 1, 2, 3, 4],
    linkType: 'habit',
    linkId: 'habit-deep-work',
  },
  {
    title: 'Nutrition: high-protein lunch',
    category: 'nutrition',
    start: '12:30',
    end: '13:15',
  },
  {
    title: 'Hydration check',
    category: 'nutrition',
    start: '14:00',
    end: '14:10',
    linkType: 'habit',
    linkId: 'habit-hydration',
  },
  {
    title: 'Client sprint & revenue action',
    category: 'money',
    start: '14:15',
    end: '15:15',
    days: [0, 1, 2, 3, 4],
    linkType: 'habit',
    linkId: 'habit-business-action',
  },
  {
    title: 'Deep focus session II',
    category: 'focus',
    start: '16:00',
    end: '17:00',
    days: [0, 1, 2, 3, 4],
  },
  {
    title: 'Heavy pull & press session',
    category: 'workout',
    start: '17:30',
    end: '18:45',
    days: [0, 2, 4],
    linkType: 'habit',
    linkId: 'habit-workout',
  },
  {
    title: 'System architecture study',
    category: 'focus',
    start: '19:30',
    end: '20:15',
    days: [1, 3],
    linkType: 'habit',
    linkId: 'habit-architecture-study',
  },
  {
    title: 'Reading & reflection',
    category: 'focus',
    start: '20:45',
    end: '21:45',
    linkType: 'habit',
    linkId: 'habit-read-10-pages',
  },
  {
    title: 'Weekly review & reset',
    category: 'money',
    start: '09:00',
    end: '10:00',
    days: [5],
    linkType: 'habit',
    linkId: 'habit-weekly-review',
  },
  {
    title: 'Long walk & daylight',
    category: 'recovery',
    start: '11:00',
    end: '12:00',
    days: [5],
  },
  {
    title: 'Reset & meal prep',
    category: 'recovery',
    start: '10:00',
    end: '11:30',
    days: [6],
  },
  {
    title: 'Weekly review & reset',
    category: 'money',
    start: '16:00',
    end: '16:45',
    days: [6],
    linkType: 'habit',
    linkId: 'habit-weekly-review',
  },
];

const REFLECTION_WINS = [
  'Flow state reached almost immediately during the deep work block. Phone stayed in the other room and the first pass on the schema design landed without rework.',
  'Training felt strong from the first working set. Bar path stayed consistent on the presses and the last set moved faster than the target tempo.',
  'Shipped the customer-facing change before the afternoon block. The follow-up email took ten minutes and the reply arrived the same day.',
  'Read a full chapter without skimming and captured three ideas that are actually testable this week.',
  'Started the morning block on time and finished the hardest task before checking any input.',
];
const REFLECTION_TUNES = [
  'Hydration pacing was lagging around 15:00. Pre-load the first litre before noon so the evening session is not working against a deficit.',
  'The second focus block started eight minutes late. Put the timer on before opening the laptop.',
  'Too much time spent re-reading notes. Next time, write the decision first and check the source only for missing facts.',
  'Evening reading spilled past the planned block. Set a hard stop at 21:45 and protect the wind-down.',
  'The workout was solid but the warm-up was rushed. Add five minutes so the first working set is not the warm-up.',
];

function statusFor(seed: string, key: string, endIso: string, today: string, now: Date): BlockStatus {
  if (key > today) return 'scheduled';
  if (key === today) return new Date(endIso).getTime() <= now.getTime() ? 'completed' : 'scheduled';
  const roll = hash(`${seed}:${key}`) % 20;
  if (roll === 0) return 'skipped';
  if (roll < 3) return 'scheduled';
  return 'completed';
}

function seed(): DemoDb {
  const today = todayKey();
  const now = new Date();
  const timezone = localTimeZone();
  const blocks: CalendarBlock[] = [];

  for (let offset = -DAYS_BACK; offset <= 0; offset += 1) {
    const key = addDaysKey(today, offset);
    // A handful of rest days keeps the matrix from becoming an artificial wall.
    if (hash(`rest:${key}`) % 17 === 0) continue;

    const weekday = (new Date(`${key}T12:00:00`).getDay() + 6) % 7;

    for (const template of TEMPLATES) {
      if (template.days && !template.days.includes(weekday)) continue;

      const start = isoAt(key, template.start);
      const end = isoAt(key, template.end);
      const status = statusFor(template.title, key, end, today, now);

      blocks.push({
        id: `seed-${key}-${hash(template.title).toString(36)}`,
        user_id: DEMO_USER,
        title: template.title,
        start_time: start,
        end_time: end,
        timezone,
        linked_entity_type: template.linkType ?? null,
        linked_entity_id:
          offset === 0 && template.category === 'workout' && template.start === '17:30'
            ? 'demo-session-calendar-today'
            : template.linkId ?? null,
        category: template.category,
        status,
        recurrence_rule: '',
        created_at: start,
        updated_at: start,
      });
    }
  }

  const reflections: DailyReflection[] = [];
  for (let offset = 0; offset >= -6; offset -= 1) {
    if (offset !== 0 && hash(`reflect:${offset}`) % 3 === 0) continue;
    const key = addDaysKey(today, offset);
    const index = hash(`text:${key}`) % REFLECTION_WINS.length;
    const saved = offset === 0
      ? new Date(now.getTime() - 35 * 60 * 1000)
      : new Date(`${key}T21:40:00`);
    reflections.push({
      id: `seed-reflect-${key}`,
      user_id: DEMO_USER,
      reflection_date: key,
      reflection_text: `WHAT WENT WELL (THE WIN)\n${REFLECTION_WINS[index]}\n\nWHAT TO TUNE / IMPROVE\n${REFLECTION_TUNES[(index + 1) % REFLECTION_TUNES.length]}`,
      energy_level: 2 + (hash(`energy:${key}`) % 3),
      mood_score: 2 + (hash(`mood:${key}`) % 3),
      created_at: saved.toISOString(),
      updated_at: saved.toISOString(),
    });
  }

  return { version: SCHEMA_VERSION, blocks, reflections };
}

/* ════════════════════════════════════════════════════════════════════════
   API
   ════════════════════════════════════════════════════════════════════════ */

export async function getCalendarSnapshot(userId: string): Promise<CalendarSnapshot> {
  const db = load();
  return {
    blocks: db.blocks.map(block => ({ ...block, user_id: userId })),
    reflections: db.reflections.map(reflection => ({ ...reflection, user_id: userId })),
  };
}

export async function createBlock(userId: string, input: BlockInput): Promise<CalendarBlock | null> {
  const db = load();
  const now = new Date().toISOString();
  const block: CalendarBlock = {
    id: newId(),
    user_id: userId,
    title: input.title.trim(),
    start_time: input.start_time,
    end_time: input.end_time,
    timezone: localTimeZone(),
    linked_entity_type: input.linked_entity_type,
    linked_entity_id: input.linked_entity_id,
    category: input.category,
    status: input.status,
    recurrence_rule: input.recurrence_rule,
    created_at: now,
    updated_at: now,
  };
  db.blocks.push(block);
  persist(db);
  return block;
}

export async function updateBlock(blockId: string, input: BlockInput): Promise<CalendarBlock | null> {
  const db = load();
  const index = db.blocks.findIndex(block => block.id === blockId);
  if (index === -1) return null;
  const block: CalendarBlock = {
    ...db.blocks[index],
    title: input.title.trim(),
    start_time: input.start_time,
    end_time: input.end_time,
    linked_entity_type: input.linked_entity_type,
    linked_entity_id: input.linked_entity_id,
    category: input.category,
    status: input.status,
    recurrence_rule: input.recurrence_rule,
    updated_at: new Date().toISOString(),
  };
  db.blocks[index] = block;
  persist(db);
  return block;
}

export async function deleteBlock(blockId: string): Promise<boolean> {
  const db = load();
  const before = db.blocks.length;
  db.blocks = db.blocks.filter(block => block.id !== blockId);
  persist(db);
  return db.blocks.length !== before;
}

export async function saveReflection(
  userId: string,
  date: string,
  text: string | null,
  energy: number | null,
  mood: number | null,
): Promise<DailyReflection | null> {
  const db = load();
  const index = db.reflections.findIndex(reflection => reflection.reflection_date === date);
  const now = new Date().toISOString();
  const row: DailyReflection = {
    id: index >= 0 ? db.reflections[index].id : `seed-reflect-${date}`,
    user_id: userId,
    reflection_date: date,
    reflection_text: text,
    energy_level: energy,
    mood_score: mood,
    created_at: index >= 0 ? db.reflections[index].created_at : now,
    updated_at: now,
  };
  if (index >= 0) db.reflections[index] = row;
  else db.reflections.push(row);
  persist(db);
  return row;
}

/** Used by the design review tooling and tests. */
export function resetDemoCalendar(): void {
  cache = seed();
  persist(cache);
}

export type { Vector };
