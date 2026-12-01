/**
 * Nutrition domain types and calculations.
 *
 * All nutrient values are stored per 100 g / 100 ml so a serving change is a
 * pure multiplication. Diary entries keep a snapshot of the nutrient basis,
 * which means editing a reference food later never rewrites history.
 */

export type MealKey = 'breakfast' | 'mid_morning' | 'lunch' | 'snacks' | 'dinner';
export type Region = 'south' | 'north' | 'pan';
export type SourceKind = 'reference' | 'recipe' | 'label' | 'manual';
export type Goal = 'cut' | 'bulk' | 'maintain';
export type Sex = 'male' | 'female';
export type ActivityKey = 'sedentary' | 'light' | 'moderate' | 'active' | 'athlete';
export type BaseUnit = 'g' | 'ml';

export interface Nutrients {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fibre: number;
  sodium: number;
}

export interface Food {
  id: string;
  name: string;
  altName?: string;
  region: Region;
  category: string;
  baseUnit: BaseUnit;
  serving: { label: string; grams: number };
  defaultQty: number;
  per100: Nutrients;
  sourceKind: Exclude<SourceKind, 'manual'>;
  source: string;
  note?: string;
  tags?: string[];
}

export interface DiaryEntry {
  id: string;
  date: string;
  meal: MealKey;
  foodId: string | null;
  name: string;
  region: Region | null;
  baseUnit: BaseUnit;
  unitLabel: string;
  /** Food amount represented by one unit (1 serving, or 1 g/ml). */
  gramsPerUnit: number;
  quantity: number;
  /** Nutrient basis for the food, per 100 g / 100 ml. */
  per100: Nutrients;
  sourceKind: SourceKind;
  sourceLabel: string;
  createdAt: string;
}

export interface DayLog {
  entries: DiaryEntry[];
  waterMl: number;
}

export interface NutritionProfile {
  goal: Goal;
  rateKgPerMonth: number;
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityKey;
  updatedAt: string;
}

export interface TargetSet {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fibre: number;
  sodium: number;
  waterMl: number;
  bmr: number;
  tdee: number;
  adjustment: number;
  rawAdjustment: number;
  capped: boolean;
}

export interface NutritionState {
  profile: NutritionProfile | null;
  days: Record<string, DayLog>;
}

export const MEALS: ReadonlyArray<{
  key: MealKey;
  label: string;
  short: string;
  time: string;
  note: string;
}> = [
  { key: 'breakfast', label: 'Breakfast', short: 'Breakfast', time: '08:00', note: 'First fuel block' },
  { key: 'mid_morning', label: 'Mid-morning', short: 'Mid-morning', time: '11:00', note: 'Bridge to lunch' },
  { key: 'lunch', label: 'Lunch', short: 'Lunch', time: '13:30', note: 'Primary plate' },
  { key: 'snacks', label: 'Snacks & pre-workout', short: 'Snacks', time: '17:00', note: 'Training fuel' },
  { key: 'dinner', label: 'Dinner', short: 'Dinner', time: '20:30', note: 'Recovery plate' },
];

export const REGION_LABELS: Record<Region, string> = {
  south: 'South Indian',
  north: 'North Indian',
  pan: 'Pan-India',
};

export const SOURCE_LABELS: Record<SourceKind, string> = {
  reference: 'Reference est.',
  recipe: 'Recipe est.',
  label: 'Label est.',
  manual: 'Manual',
};

export const ACTIVITY: Record<ActivityKey, { label: string; detail: string; factor: number }> = {
  sedentary: { label: 'Sedentary', detail: 'Desk work, little deliberate movement', factor: 1.2 },
  light: { label: 'Light', detail: '1–2 training sessions per week', factor: 1.375 },
  moderate: { label: 'Moderate', detail: '3–4 training sessions per week', factor: 1.55 },
  active: { label: 'Active', detail: '5–6 training sessions per week', factor: 1.725 },
  athlete: { label: 'Athlete', detail: 'Daily training or physical work', factor: 1.9 },
};

export const EMPTY_NUTRIENTS: Nutrients = {
  kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0, sodium: 0,
};

export const SODIUM_CEILING_MG = 2300;

/* ── Date helpers (local calendar, ISO keys) ─────────────────────────────── */

export function dateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key: string, offset: number): string {
  const date = parseDateKey(key);
  date.setDate(date.getDate() + offset);
  return dateKey(date);
}

export function todayKey(): string {
  return dateKey(new Date());
}

export function formatDateLong(key: string): string {
  return parseDateKey(key).toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
}

export function formatDateShort(key: string): string {
  return parseDateKey(key).toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short',
  });
}

/* ── Nutrient maths ──────────────────────────────────────────────────────── */

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function scaleNutrients(per100: Nutrients, amount: number): Nutrients {
  const factor = Math.max(0, amount) / 100;
  return {
    kcal: per100.kcal * factor,
    protein: per100.protein * factor,
    carbs: per100.carbs * factor,
    fat: per100.fat * factor,
    fibre: per100.fibre * factor,
    sodium: per100.sodium * factor,
  };
}

export function sumNutrients(entries: DiaryEntry[]): Nutrients {
  return entries.reduce<Nutrients>((total, entry) => {
    const scaled = entryNutrients(entry);
    total.kcal += scaled.kcal;
    total.protein += scaled.protein;
    total.carbs += scaled.carbs;
    total.fat += scaled.fat;
    total.fibre += scaled.fibre;
    total.sodium += scaled.sodium;
    return total;
  }, { ...EMPTY_NUTRIENTS });
}

export function entryAmount(entry: DiaryEntry): number {
  return Math.max(0, entry.quantity) * Math.max(0, entry.gramsPerUnit);
}

export function entryNutrients(entry: DiaryEntry): Nutrients {
  return scaleNutrients(entry.per100, entryAmount(entry));
}

/** Calorie contribution of each macro, used by the macro share chart. */
export function macroCalories(nutrients: Nutrients): { protein: number; carbs: number; fat: number } {
  return {
    protein: nutrients.protein * 4,
    carbs: nutrients.carbs * 4,
    fat: nutrients.fat * 9,
  };
}

/** 0–100 for progress bars. Returns null when the target is unusable. */
export function percentOf(value: number, target: number): number | null {
  if (!Number.isFinite(target) || target <= 0) return null;
  return clamp((value / target) * 100, 0, 100);
}

/* ── Target calculation ──────────────────────────────────────────────────── */

/**
 * Mifflin–St Jeor BMR × activity, then a goal adjustment derived from
 * 7,700 kcal per kg of body mass. Adjustments are capped (25% below TDEE for a
 * cut, 18% above for a bulk) and rounded targets never fall below a
 * conservative floor, so extreme rates cannot produce an unsafe prescription.
 */
export function computeTargets(profile: NutritionProfile): TargetSet {
  const bmr = 10 * profile.weightKg
    + 6.25 * profile.heightCm
    - 5 * profile.age
    + (profile.sex === 'male' ? 5 : -161);
  const tdee = bmr * ACTIVITY[profile.activity].factor;

  const rawAdjustment = profile.goal === 'maintain'
    ? 0
    : Math.max(0, profile.rateKgPerMonth) * 7700 / 30.4375;
  const capFraction = profile.goal === 'bulk' ? 0.18 : 0.25;
  const maxAdjustment = tdee * capFraction;
  const adjustment = Math.min(rawAdjustment, maxAdjustment);

  const sign = profile.goal === 'cut' ? -1 : profile.goal === 'bulk' ? 1 : 0;
  const floor = profile.sex === 'male' ? 1500 : 1200;
  const rawTarget = tdee + sign * adjustment;
  const kcal = Math.round(clamp(rawTarget, floor, 4500));
  const capped = adjustment < rawAdjustment - 1 || rawTarget < floor || rawTarget > 4500;

  const proteinPerKg = profile.goal === 'cut' ? 2.0 : profile.goal === 'bulk' ? 1.8 : 1.6;
  const protein = Math.round(profile.weightKg * proteinPerKg);
  const fat = Math.round((kcal * 0.25) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  const fibre = Math.round(clamp((kcal / 1000) * 14, 25, 45));
  const waterMl = Math.round((profile.weightKg * 35) / 50) * 50;

  return {
    kcal,
    protein,
    carbs,
    fat,
    fibre,
    sodium: SODIUM_CEILING_MG,
    waterMl,
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
    adjustment: Math.round(adjustment),
    rawAdjustment: Math.round(rawAdjustment),
    capped,
  };
}
