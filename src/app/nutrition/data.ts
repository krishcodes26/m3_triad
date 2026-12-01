/**
 * Nutrition storage — a local-first device store.
 *
 * There is no nutrition table in the hosted schema yet, so diary data stays on
 * the device under a versioned, per-user key. The UI labels this explicitly.
 * Writes are synchronous (localStorage), which keeps rapid stepper taps
 * deterministic; callers get a boolean so a failed write is never silent.
 */

import type {
  ActivityKey, DayLog, DiaryEntry, Goal, NutritionProfile, NutritionState, Sex, SourceKind,
} from './types';
import { MEALS } from './types';

const KEY_PREFIX = 'm3triad:nutrition:v1:';
const VALID_MEALS = new Set(MEALS.map(meal => meal.key));
const VALID_GOALS = new Set<Goal>(['cut', 'bulk', 'maintain']);
const VALID_SEXES = new Set<Sex>(['male', 'female']);
const VALID_ACTIVITY = new Set<ActivityKey>(['sedentary', 'light', 'moderate', 'active', 'athlete']);
const VALID_SOURCES = new Set<SourceKind>(['reference', 'recipe', 'label', 'manual']);

export const EMPTY_STATE: NutritionState = { profile: null, days: {} };

function storageKey(userId: string): string {
  return `${KEY_PREFIX}${userId}`;
}

function numberOr(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function isEntry(value: unknown): value is DiaryEntry {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<DiaryEntry>;
  if (typeof row.id !== 'string' || typeof row.name !== 'string') return false;
  if (!row.meal || !VALID_MEALS.has(row.meal as DiaryEntry['meal'])) return false;
  if (!row.per100 || typeof row.per100 !== 'object') return false;
  return typeof row.quantity === 'number' && row.quantity > 0
    && typeof row.gramsPerUnit === 'number' && row.gramsPerUnit > 0;
}

function sanitiseEntry(value: unknown): DiaryEntry | null {
  if (!isEntry(value)) return null;
  const entry = value as DiaryEntry;
  return {
    id: entry.id,
    date: typeof entry.date === 'string' ? entry.date : '',
    meal: entry.meal,
    foodId: typeof entry.foodId === 'string' ? entry.foodId : null,
    name: entry.name,
    region: entry.region === 'south' || entry.region === 'north' || entry.region === 'pan' ? entry.region : null,
    baseUnit: entry.baseUnit === 'ml' ? 'ml' : 'g',
    unitLabel: typeof entry.unitLabel === 'string' ? entry.unitLabel : 'g',
    gramsPerUnit: Math.max(0.01, numberOr(entry.gramsPerUnit, 1)),
    quantity: Math.max(0, numberOr(entry.quantity, 0)),
    per100: {
      kcal: Math.max(0, numberOr(entry.per100.kcal)),
      protein: Math.max(0, numberOr(entry.per100.protein)),
      carbs: Math.max(0, numberOr(entry.per100.carbs)),
      fat: Math.max(0, numberOr(entry.per100.fat)),
      fibre: Math.max(0, numberOr(entry.per100.fibre)),
      sodium: Math.max(0, numberOr(entry.per100.sodium)),
    },
    sourceKind: VALID_SOURCES.has(entry.sourceKind) ? entry.sourceKind : 'manual',
    sourceLabel: typeof entry.sourceLabel === 'string' ? entry.sourceLabel : 'Manual entry',
    createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : new Date().toISOString(),
  };
}

function sanitiseProfile(value: unknown): NutritionProfile | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Partial<NutritionProfile>;
  if (!row.goal || !VALID_GOALS.has(row.goal)) return null;
  if (!row.sex || !VALID_SEXES.has(row.sex)) return null;
  if (!row.activity || !VALID_ACTIVITY.has(row.activity)) return null;
  const weightKg = numberOr(row.weightKg);
  const heightCm = numberOr(row.heightCm);
  const age = numberOr(row.age);
  if (weightKg < 30 || weightKg > 250 || heightCm < 100 || heightCm > 230 || age < 13 || age > 100) {
    return null;
  }
  return {
    goal: row.goal,
    rateKgPerMonth: Math.max(0, numberOr(row.rateKgPerMonth)),
    sex: row.sex,
    age,
    heightCm,
    weightKg,
    activity: row.activity,
    updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : new Date().toISOString(),
  };
}

function sanitiseDays(value: unknown): Record<string, DayLog> {
  if (!value || typeof value !== 'object') return {};
  const days: Record<string, DayLog> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !raw || typeof raw !== 'object') continue;
    const row = raw as Partial<DayLog>;
    const entries = Array.isArray(row.entries)
      ? row.entries.map(sanitiseEntry).filter((entry): entry is DiaryEntry => entry != null)
      : [];
    days[key] = {
      entries,
      waterMl: Math.max(0, numberOr(row.waterMl)),
    };
  }
  return days;
}

export function loadNutritionState(userId: string): NutritionState {
  const raw = window.localStorage.getItem(storageKey(userId));
  if (!raw) return { profile: null, days: {} };
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  return {
    profile: sanitiseProfile(parsed.profile),
    days: sanitiseDays(parsed.days),
  };
}

/** Returns false when the browser rejects the write (quota, private mode, etc.). */
export function saveNutritionState(userId: string, state: NutritionState): boolean {
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify({
      version: 1,
      savedAt: new Date().toISOString(),
      profile: state.profile,
      days: state.days,
    }));
    return true;
  } catch (error) {
    console.error('saveNutritionState:', error);
    return false;
  }
}

export function emptyDay(): DayLog {
  return { entries: [], waterMl: 0 };
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
