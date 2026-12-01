'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/providers';
import AppShell from '@/components/layouts/AppShell';
import { useDialogs } from '@/components/ui/DialogProvider';
import { FOODS, FOOD_CATEGORIES } from './foods';
import { createId, EMPTY_STATE, emptyDay, loadNutritionState, saveNutritionState } from './data';
import {
  ACTIVITY, MEALS, REGION_LABELS, SOURCE_LABELS, SODIUM_CEILING_MG, addDays, computeTargets,
  entryAmount, entryNutrients, formatDateLong, macroCalories, percentOf, scaleNutrients,
  sumNutrients, todayKey,
} from './types';
import type {
  ActivityKey, BaseUnit, DayLog, DiaryEntry, Food, Goal, MealKey, Nutrients, NutritionProfile,
  NutritionState, Region, Sex, SourceKind, TargetSet,
} from './types';
import {
  IconAlert, IconArrow, IconBowl, IconCalendar, IconChart, IconCheck, IconChevronLeft,
  IconChevronRight, IconClock, IconDroplet, IconEdit, IconFlame, IconInfo, IconLeaf, IconMinus,
  IconPlus, IconProtein, IconSalt, IconSave, IconScale, IconSearch, IconSpark, IconTarget,
  IconTrash, IconWater, IconX,
} from './icons';
import styles from './page.module.css';

/* ═══════════════════════════════════════════════════════════════════════════
   TYPES + CONSTANTS
   ═══════════════════════════════════════════════════════════════════════════ */

interface ToastMessage {
  type: 'success' | 'error';
  message: string;
}

interface AddFoodPayload {
  meal: MealKey;
  food: Food;
  quantity: number;
  unit: 'serving' | 'base';
}

interface ManualPayload {
  meal: MealKey;
  name: string;
  amount: number;
  baseUnit: BaseUnit;
  per100: Nutrients;
}

interface MealRow {
  key: MealKey;
  label: string;
  short: string;
  time: string;
  note: string;
  entries: DiaryEntry[];
  totals: Nutrients;
}

const CHART_MEAL_COLORS: Record<MealKey, string> = {
  breakfast: '#005338',
  mid_morning: '#4EDEA3',
  lunch: '#006E4B',
  snacks: '#4F46E5',
  dinner: '#3525CD',
};

const CHART_MACRO_COLORS = {
  protein: '#005338',
  carbs: '#4F46E5',
  fat: '#39374A',
};

const DEFAULT_PROFILE: NutritionProfile = {
  goal: 'cut',
  rateKgPerMonth: 0.5,
  sex: 'male',
  age: 28,
  heightCm: 172,
  weightKg: 70,
  activity: 'moderate',
  updatedAt: new Date(0).toISOString(),
};

/* ═══════════════════════════════════════════════════════════════════════════
   FORMATTING HELPERS
   ═══════════════════════════════════════════════════════════════════════════ */

function fmt(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return '0';
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtQty(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function goalLabel(goal: Goal): string {
  return goal === 'cut' ? 'Cutting' : goal === 'bulk' ? 'Bulking' : 'Maintaining';
}

function mealLabel(meal: MealKey): string {
  return MEALS.find(row => row.key === meal)?.label ?? meal;
}

function mealForNow(): MealKey {
  const hour = new Date().getHours();
  if (hour < 10.5) return 'breakfast';
  if (hour < 12.5) return 'mid_morning';
  if (hour < 15.5) return 'lunch';
  if (hour < 19) return 'snacks';
  return 'dinner';
}

function sharePct(value: number, total: number): number {
  return total > 0 ? Math.round((value / total) * 100) : 0;
}

function per100FromTotals(totals: Nutrients, amount: number): Nutrients {
  const factor = amount > 0 ? 100 / amount : 0;
  return {
    kcal: totals.kcal * factor,
    protein: totals.protein * factor,
    carbs: totals.carbs * factor,
    fat: totals.fat * factor,
    fibre: totals.fibre * factor,
    sodium: totals.sodium * factor,
  };
}

function withEntry(day: DayLog, entry: DiaryEntry): DayLog {
  return { ...day, entries: [...day.entries, entry] };
}

/* ═══════════════════════════════════════════════════════════════════════════
   MODAL SHELL
   ═══════════════════════════════════════════════════════════════════════════ */

interface ModalProps {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  size?: 'default' | 'wide';
  children: React.ReactNode;
}

function Modal({ open, onClose, labelledBy, size = 'default', children }: ModalProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusFirst = window.setTimeout(() => {
      const target = panelRef.current?.querySelector<HTMLElement>('[data-autofocus]')
        ?? panelRef.current?.querySelector<HTMLElement>('button, input, select, textarea');
      target?.focus();
    }, 20);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(panelRef.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      ) ?? []).filter(element => element.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusFirst);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className={styles.backdrop}
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={`${styles.modal} ${size === 'wide' ? styles.modalWide : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
      >
        {children}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   SMALL PRESENTATION PIECES
   ═══════════════════════════════════════════════════════════════════════════ */

function SourceChip({ kind, label }: { kind: SourceKind; label: string }) {
  return (
    <span
      className={`${styles.sourceChip} ${styles[`source${kind[0].toUpperCase()}${kind.slice(1)}`]}`}
      title={label}
    >
      {SOURCE_LABELS[kind]}
    </span>
  );
}

function MacroLine({ nutrients }: { nutrients: Nutrients }) {
  return (
    <span className={styles.entryMacros}>
      <span><b>P</b> {fmt(nutrients.protein, 1)}g</span>
      <span><b>C</b> {fmt(nutrients.carbs, 1)}g</span>
      <span><b>F</b> {fmt(nutrients.fat, 1)}g</span>
      <span><b>Fi</b> {fmt(nutrients.fibre, 1)}g</span>
    </span>
  );
}

function ProgressBar({
  value,
  label,
  tone = 'green',
}: {
  value: number | null;
  label: string;
  tone?: 'green' | 'purple' | 'red';
}) {
  const width = value == null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <div
      className={styles.track}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(width)}
      aria-label={label}
    >
      <span className={`${styles.trackFill} ${styles[`track${tone[0].toUpperCase()}${tone.slice(1)}`]}`} style={{ width: `${width}%` }} />
    </div>
  );
}

interface DonutSegment {
  key: string;
  label: string;
  value: number;
  color: string;
}

function Donut({
  segments,
  centerValue,
  centerLabel,
  ariaLabel,
}: {
  segments: DonutSegment[];
  centerValue: string;
  centerLabel: string;
  ariaLabel: string;
}) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  let offset = 0;

  return (
    <div className={styles.donutWrap}>
      <svg viewBox="0 0 140 140" className={styles.donut} role="img" aria-label={ariaLabel}>
        <circle cx="70" cy="70" r={radius} fill="none" stroke="var(--gray-200)" strokeWidth="18" />
        {total > 0 && segments.map(segment => {
          const arc = (segment.value / total) * circumference;
          const dash = Math.max(0, arc - 2.5);
          const element = (
            <circle
              key={segment.key}
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke={segment.color}
              strokeWidth="18"
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 70 70)"
            />
          );
          offset += arc;
          return element;
        })}
      </svg>
      <div className={styles.donutCenter} aria-hidden>
        <strong>{centerValue}</strong>
        <span>{centerLabel}</span>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   FOOD PICKER
   ═══════════════════════════════════════════════════════════════════════════ */

interface FoodPickerProps {
  open: boolean;
  meal: MealKey;
  initialQuery: string;
  initialFood: Food | null;
  onClose: () => void;
  onAddFood: (payload: AddFoodPayload) => boolean;
  onAddManual: (payload: ManualPayload) => boolean;
}

function FoodPicker({ open, meal, initialQuery, initialFood, onClose, onAddFood, onAddManual }: FoodPickerProps) {
  const [tab, setTab] = useState<'search' | 'manual'>('search');
  const [selectedMeal, setSelectedMeal] = useState<MealKey>(meal);
  const [query, setQuery] = useState(initialQuery);
  const [region, setRegion] = useState<'all' | Region>('all');
  const [category, setCategory] = useState('All categories');
  const [highProtein, setHighProtein] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(initialFood?.id ?? null);
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState<'serving' | 'base'>('serving');
  const [formError, setFormError] = useState('');

  const [manualName, setManualName] = useState('');
  const [manualAmount, setManualAmount] = useState('100');
  const [manualUnit, setManualUnit] = useState<BaseUnit>('g');
  const [manualKcal, setManualKcal] = useState('');
  const [manualProtein, setManualProtein] = useState('');
  const [manualCarbs, setManualCarbs] = useState('');
  const [manualFat, setManualFat] = useState('');
  const [manualFibre, setManualFibre] = useState('');
  const [manualSodium, setManualSodium] = useState('');

  useEffect(() => {
    if (!open) return;
    setTab('search');
    setSelectedMeal(meal);
    setQuery(initialQuery);
    setRegion('all');
    setCategory('All categories');
    setHighProtein(false);
    setSelectedId(initialFood?.id ?? null);
    setQuantity(String(initialFood?.defaultQty ?? 1));
    setUnit('serving');
    setFormError('');
    setManualName('');
    setManualAmount('100');
    setManualUnit('g');
    setManualKcal('');
    setManualProtein('');
    setManualCarbs('');
    setManualFat('');
    setManualFibre('');
    setManualSodium('');
  }, [open, meal, initialQuery, initialFood]);

  const selected = useMemo(
    () => FOODS.find(food => food.id === selectedId) ?? null,
    [selectedId],
  );

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return FOODS.filter(food => {
      if (region !== 'all' && food.region !== region) return false;
      if (category !== 'All categories' && food.category !== category) return false;
      if (highProtein && food.per100.protein < 12) return false;
      if (!needle) return true;
      return food.name.toLowerCase().includes(needle)
        || (food.altName ?? '').toLowerCase().includes(needle)
        || food.category.toLowerCase().includes(needle)
        || (food.tags ?? []).some(tag => tag.includes(needle));
    });
  }, [query, region, category, highProtein]);

  const previewAmount = selected
    ? Math.max(0, Number(quantity) || 0) * (unit === 'serving' ? selected.serving.grams : 1)
    : 0;
  const preview = selected ? scaleNutrients(selected.per100, previewAmount) : null;

  function submitFood() {
    if (!selected) {
      setFormError('Choose a food from the list first.');
      return;
    }
    const parsed = Number(quantity);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setFormError('Enter a serving amount greater than zero.');
      return;
    }
    const ok = onAddFood({ meal: selectedMeal, food: selected, quantity: parsed, unit });
    if (ok) onClose();
  }

  function submitManual() {
    const name = manualName.trim();
    const amount = Number(manualAmount);
    if (name.length < 2) {
      setFormError('Give the entry a name (at least 2 characters).');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError('Enter the amount eaten in grams or millilitres.');
      return;
    }
    const totals: Nutrients = {
      kcal: Math.max(0, Number(manualKcal) || 0),
      protein: Math.max(0, Number(manualProtein) || 0),
      carbs: Math.max(0, Number(manualCarbs) || 0),
      fat: Math.max(0, Number(manualFat) || 0),
      fibre: Math.max(0, Number(manualFibre) || 0),
      sodium: Math.max(0, Number(manualSodium) || 0),
    };
    if (totals.kcal === 0 && totals.protein === 0 && totals.carbs === 0 && totals.fat === 0) {
      setFormError('Enter at least calories or one macronutrient.');
      return;
    }
    const ok = onAddManual({
      meal: selectedMeal,
      name,
      amount,
      baseUnit: manualUnit,
      per100: per100FromTotals(totals, amount),
    });
    if (ok) onClose();
  }

  return (
    <Modal open={open} onClose={onClose} labelledBy="food-picker-title" size="wide">
      <header className={styles.modalHeader}>
        <div>
          <span className={styles.modalEyebrow}>Food log · {mealLabel(selectedMeal)}</span>
          <h2 id="food-picker-title" className={styles.modalTitle}>Add food to the day</h2>
          <p className={styles.modalSub}>Pick a reference food, set the portion, or enter a one-off manual record.</p>
        </div>
        <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close food picker">
          <IconX />
        </button>
      </header>

      <div className={styles.pickerTabs} role="tablist" aria-label="Food entry method">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'search'}
          className={`${styles.pickerTab} ${tab === 'search' ? styles.pickerTabActive : ''}`}
          onClick={() => { setTab('search'); setFormError(''); }}
        >
          <IconSearch /> Search database
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'manual'}
          className={`${styles.pickerTab} ${tab === 'manual' ? styles.pickerTabActive : ''}`}
          onClick={() => { setTab('manual'); setFormError(''); }}
        >
          <IconEdit /> Manual entry
        </button>
      </div>

      {tab === 'search' ? (
        <div className={styles.pickerLayout}>
          <div className={styles.pickerResults}>
            <div className={styles.filterRow}>
              <label className={styles.searchField}>
                <IconSearch />
                <span className="visually-hidden">Search foods</span>
                <input
                  data-autofocus
                  type="search"
                  value={query}
                  onChange={event => setQuery(event.target.value)}
                  placeholder="Search idli, dal, paneer, oats…"
                />
              </label>
              <label className={styles.compactField}>
                <span>Meal</span>
                <select value={selectedMeal} onChange={event => setSelectedMeal(event.target.value as MealKey)}>
                  {MEALS.map(row => <option key={row.key} value={row.key}>{row.label}</option>)}
                </select>
              </label>
            </div>

            <div className={styles.chipRow} role="group" aria-label="Filter by region">
              {(['all', 'south', 'north', 'pan'] as const).map(value => (
                <button
                  key={value}
                  type="button"
                  className={`${styles.chip} ${region === value ? styles.chipActive : ''}`}
                  aria-pressed={region === value}
                  onClick={() => setRegion(value)}
                >
                  {value === 'all' ? 'All regions' : REGION_LABELS[value]}
                </button>
              ))}
            </div>

            <div className={styles.filterRow}>
              <label className={styles.compactField}>
                <span>Category</span>
                <select value={category} onChange={event => setCategory(event.target.value)}>
                  {FOOD_CATEGORIES.map(value => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
              <label className={styles.checkField}>
                <input
                  type="checkbox"
                  checked={highProtein}
                  onChange={event => setHighProtein(event.target.checked)}
                />
                <span>High protein (12 g+)</span>
              </label>
            </div>

            <p className={styles.resultCount} aria-live="polite">
              {results.length} {results.length === 1 ? 'food' : 'foods'} · values per 100 g/ml are reference estimates
            </p>

            <ul className={styles.foodList}>
              {results.map(food => (
                <li key={food.id}>
                  <button
                    type="button"
                    className={`${styles.foodResult} ${selectedId === food.id ? styles.foodResultActive : ''}`}
                    aria-pressed={selectedId === food.id}
                    onClick={() => {
                      setSelectedId(food.id);
                      setQuantity(String(food.defaultQty));
                      setUnit('serving');
                      setFormError('');
                    }}
                  >
                    <span className={styles.foodResultCopy}>
                      <strong>{food.name}</strong>
                      <span>
                        {food.altName ? `${food.altName} · ` : ''}
                        {food.category} · per {food.defaultQty} {food.serving.label} ({fmt(food.defaultQty * food.serving.grams)} {food.baseUnit})
                      </span>
                    </span>
                    <span className={styles.foodResultKcal}>
                      <strong>{fmt(food.per100.kcal * (food.defaultQty * food.serving.grams) / 100)}</strong>
                      <span>kcal</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>

            {results.length === 0 && (
              <div className={styles.noResults}>
                <IconSearch />
                <p>No foods match this search. Try a different term or add a manual entry.</p>
                <button type="button" className="btn-secondary" onClick={() => { setTab('manual'); setFormError(''); }}>
                  Manual entry
                </button>
              </div>
            )}
          </div>

          <aside className={styles.pickerPortion} aria-label="Portion and preview">
            {selected ? (
              <>
                <div className={styles.portionHead}>
                  <span className={styles.railLabel}>Portion</span>
                  <SourceChip kind={selected.sourceKind} label={selected.source} />
                </div>
                <h3 className={styles.portionTitle}>{selected.name}</h3>
                <p className={styles.portionSource}>{selected.source}</p>
                {selected.note && <p className={styles.portionNote}>{selected.note}</p>}

                <div className={styles.portionGrid}>
                  <label className={styles.compactField}>
                    <span>Quantity</span>
                    <input
                      type="number"
                      min="0.25"
                      step="0.25"
                      value={quantity}
                      onChange={event => { setQuantity(event.target.value); setFormError(''); }}
                    />
                  </label>
                  <label className={styles.compactField}>
                    <span>Unit</span>
                    <select value={unit} onChange={event => setUnit(event.target.value as 'serving' | 'base')}>
                      <option value="serving">{selected.serving.label} ({fmt(selected.serving.grams)} {selected.baseUnit})</option>
                      <option value="base">{selected.baseUnit === 'ml' ? 'millilitres' : 'grams'}</option>
                    </select>
                  </label>
                </div>

                <p className={styles.portionHint}>
                  {fmt(previewAmount)} {selected.baseUnit} · {fmtSelectedServing(selected, previewAmount)}
                </p>

                {preview && (
                  <div className={styles.previewBox} aria-live="polite">
                    <div className={styles.previewKcal}>
                      <span>Energy</span>
                      <strong>{fmt(preview.kcal)} <small>kcal</small></strong>
                    </div>
                    <div className={styles.previewMacros}>
                      <span>Protein <b>{fmt(preview.protein, 1)}g</b></span>
                      <span>Carbs <b>{fmt(preview.carbs, 1)}g</b></span>
                      <span>Fat <b>{fmt(preview.fat, 1)}g</b></span>
                      <span>Fibre <b>{fmt(preview.fibre, 1)}g</b></span>
                    </div>
                  </div>
                )}

                {formError && <p className={styles.formError} role="alert">{formError}</p>}

                <button type="button" className={`btn-primary ${styles.portionAdd}`} onClick={submitFood}>
                  <IconPlus /> Add to {mealLabel(selectedMeal)}
                </button>
                <p className={styles.portionFootnote}>
                  Nutrient values are scaled from the stored per-100 {selected.baseUnit} basis.
                </p>
              </>
            ) : (
              <div className={styles.portionEmpty}>
                <span className={styles.emptyIcon}><IconBowl /></span>
                <h3>Select a food</h3>
                <p>Choose a row to set the portion and preview the macros before logging.</p>
              </div>
            )}
          </aside>
        </div>
      ) : (
        <div className={styles.manualWrap}>
          <div className={styles.manualIntro}>
            <span className={styles.railLabel}>One-off record</span>
            <h3>Enter what you actually ate</h3>
            <p>
              Use the pack label or a kitchen scale. Values are stored as a manual estimate and can be
              edited or deleted later.
            </p>
          </div>

          <div className={styles.formGrid}>
            <label className={styles.fullField}>
              <span>Food or meal name</span>
              <input
                data-autofocus
                type="text"
                value={manualName}
                onChange={event => { setManualName(event.target.value); setFormError(''); }}
                placeholder="e.g. Office canteen thali"
                maxLength={80}
              />
            </label>
            <label className={styles.compactField}>
              <span>Meal</span>
              <select value={selectedMeal} onChange={event => setSelectedMeal(event.target.value as MealKey)}>
                {MEALS.map(row => <option key={row.key} value={row.key}>{row.label}</option>)}
              </select>
            </label>
            <label className={styles.compactField}>
              <span>Amount eaten</span>
              <div className={styles.unitInput}>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={manualAmount}
                  onChange={event => { setManualAmount(event.target.value); setFormError(''); }}
                />
                <select value={manualUnit} onChange={event => setManualUnit(event.target.value as BaseUnit)}>
                  <option value="g">g</option>
                  <option value="ml">ml</option>
                </select>
              </div>
            </label>
            <label className={styles.compactField}>
              <span>Calories (kcal)</span>
              <input type="number" min="0" step="1" value={manualKcal} onChange={event => setManualKcal(event.target.value)} />
            </label>
            <label className={styles.compactField}>
              <span>Protein (g)</span>
              <input type="number" min="0" step="0.1" value={manualProtein} onChange={event => setManualProtein(event.target.value)} />
            </label>
            <label className={styles.compactField}>
              <span>Carbohydrates (g)</span>
              <input type="number" min="0" step="0.1" value={manualCarbs} onChange={event => setManualCarbs(event.target.value)} />
            </label>
            <label className={styles.compactField}>
              <span>Fats (g)</span>
              <input type="number" min="0" step="0.1" value={manualFat} onChange={event => setManualFat(event.target.value)} />
            </label>
            <label className={styles.compactField}>
              <span>Fibre (g)</span>
              <input type="number" min="0" step="0.1" value={manualFibre} onChange={event => setManualFibre(event.target.value)} />
            </label>
            <label className={styles.compactField}>
              <span>Sodium (mg)</span>
              <input type="number" min="0" step="1" value={manualSodium} onChange={event => setManualSodium(event.target.value)} />
            </label>
          </div>

          {formError && <p className={styles.formError} role="alert">{formError}</p>}

          <div className={styles.manualActions}>
            <p><IconInfo /> Manual values are user-entered estimates, not verified composition.</p>
            <button type="button" className="btn-primary" onClick={submitManual}>
              <IconPlus /> Add manual entry
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function fmtSelectedServing(food: Food, amount: number): string {
  const servings = amount / food.serving.grams;
  if (!Number.isFinite(servings)) return '';
  return `${fmtQty(Math.round(servings * 100) / 100)} × ${food.serving.label}`;
}

/* ═══════════════════════════════════════════════════════════════════════════
   ENTRY EDITOR
   ═══════════════════════════════════════════════════════════════════════════ */

interface EntryEditorProps {
  entry: DiaryEntry | null;
  onClose: () => void;
  onSave: (entry: DiaryEntry) => boolean;
  onDelete: (entry: DiaryEntry) => void;
}

function EntryEditor({ entry, onClose, onSave, onDelete }: EntryEditorProps) {
  const [meal, setMeal] = useState<MealKey>('breakfast');
  const [quantity, setQuantity] = useState('1');
  const [mode, setMode] = useState<'serving' | 'base'>('serving');
  const [error, setError] = useState('');

  const hasServing = Boolean(entry && entry.unitLabel !== 'g' && entry.unitLabel !== 'ml');

  useEffect(() => {
    if (!entry) return;
    setMeal(entry.meal);
    setMode(entry.unitLabel === 'g' || entry.unitLabel === 'ml' ? 'base' : 'serving');
    setQuantity(String(Math.round(entry.quantity * 100) / 100));
    setError('');
  }, [entry]);

  if (!entry) return null;

  const currentEntry = entry;
  const gramsPerUnit = mode === 'base' ? 1 : currentEntry.gramsPerUnit;
  const unitLabel = mode === 'base' ? currentEntry.baseUnit : currentEntry.unitLabel;
  const amount = Math.max(0, Number(quantity) || 0) * gramsPerUnit;
  const preview = scaleNutrients(currentEntry.per100, amount);

  function changeMode(next: 'serving' | 'base') {
    if (next === mode) return;
    const currentAmount = Math.max(0, Number(quantity) || 0) * gramsPerUnit;
    setMode(next);
    setQuantity(String(Math.round((next === 'base' ? currentAmount : currentAmount / currentEntry.gramsPerUnit) * 100) / 100));
  }

  function submit() {
    const parsed = Number(quantity);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError('Enter an amount greater than zero.');
      return;
    }
    const ok = onSave({
      ...currentEntry,
      meal,
      quantity: parsed,
      gramsPerUnit,
      unitLabel,
    });
    if (ok) onClose();
  }

  return (
    <Modal open={Boolean(entry)} onClose={onClose} labelledBy="entry-editor-title">
      <header className={styles.modalHeader}>
        <div>
          <span className={styles.modalEyebrow}>Edit diary entry</span>
          <h2 id="entry-editor-title" className={styles.modalTitle}>{entry.name}</h2>
          <p className={styles.modalSub}>
            Quantity changes rescale the stored nutrient basis. Moving the entry changes its meal subtotal.
          </p>
        </div>
        <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close entry editor">
          <IconX />
        </button>
      </header>

      <div className={styles.editorBody}>
        <div className={styles.editorMeta}>
          <SourceChip kind={entry.sourceKind} label={entry.sourceLabel} />
          <span>{entry.sourceLabel}</span>
        </div>

        <div className={styles.formGrid}>
          <label className={styles.compactField}>
            <span>Meal</span>
            <select data-autofocus value={meal} onChange={event => setMeal(event.target.value as MealKey)}>
              {MEALS.map(row => <option key={row.key} value={row.key}>{row.label}</option>)}
            </select>
          </label>
          <label className={styles.compactField}>
            <span>Unit</span>
            <select value={mode} onChange={event => changeMode(event.target.value as 'serving' | 'base')}>
              {hasServing && <option value="serving">{entry.unitLabel} ({fmt(entry.gramsPerUnit)} {entry.baseUnit})</option>}
              <option value="base">{entry.baseUnit === 'ml' ? 'millilitres' : 'grams'}</option>
            </select>
          </label>
          <label className={styles.compactField}>
            <span>Quantity</span>
            <input
              type="number"
              min="0.25"
              step="0.25"
              value={quantity}
              onChange={event => { setQuantity(event.target.value); setError(''); }}
            />
          </label>
        </div>

        <p className={styles.portionHint}>
          {fmt(amount)} {entry.baseUnit} total · nutrient basis per 100 {entry.baseUnit}
        </p>

        <div className={styles.previewBox} aria-live="polite">
          <div className={styles.previewKcal}>
            <span>Energy</span>
            <strong>{fmt(preview.kcal)} <small>kcal</small></strong>
          </div>
          <div className={styles.previewMacros}>
            <span>Protein <b>{fmt(preview.protein, 1)}g</b></span>
            <span>Carbs <b>{fmt(preview.carbs, 1)}g</b></span>
            <span>Fat <b>{fmt(preview.fat, 1)}g</b></span>
            <span>Fibre <b>{fmt(preview.fibre, 1)}g</b></span>
          </div>
        </div>

        {error && <p className={styles.formError} role="alert">{error}</p>}
      </div>

      <footer className={styles.modalFooter}>
        <button type="button" className={styles.dangerLink} onClick={() => onDelete(entry)}>
          <IconTrash /> Delete entry
        </button>
        <div className={styles.modalFooterActions}>
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" onClick={submit}>
            <IconSave /> Save entry
          </button>
        </div>
      </footer>
    </Modal>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   PROFILE / TARGET DIALOG
   ═══════════════════════════════════════════════════════════════════════════ */

interface ProfileDialogProps {
  open: boolean;
  profile: NutritionProfile | null;
  firstRun: boolean;
  onClose: () => void;
  onSave: (profile: NutritionProfile) => boolean;
}

function ProfileDialog({ open, profile, firstRun, onClose, onSave }: ProfileDialogProps) {
  const [goal, setGoal] = useState<Goal>('cut');
  const [rate, setRate] = useState('0.5');
  const [sex, setSex] = useState<Sex>('male');
  const [age, setAge] = useState('28');
  const [height, setHeight] = useState('172');
  const [weight, setWeight] = useState('70');
  const [activity, setActivity] = useState<ActivityKey>('moderate');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const base = profile ?? DEFAULT_PROFILE;
    setGoal(base.goal);
    setRate(String(base.rateKgPerMonth));
    setSex(base.sex);
    setAge(String(base.age));
    setHeight(String(base.heightCm));
    setWeight(String(base.weightKg));
    setActivity(base.activity);
    setError('');
  }, [open, profile]);

  const parsed = useMemo(() => ({
    goal,
    rateKgPerMonth: Math.max(0, Number(rate) || 0),
    sex,
    age: Number(age),
    heightCm: Number(height),
    weightKg: Number(weight),
    activity,
    updatedAt: new Date().toISOString(),
  }), [goal, rate, sex, age, height, weight, activity]);

  const preview: TargetSet | null = useMemo(() => {
    if (parsed.age < 13 || parsed.age > 100) return null;
    if (parsed.heightCm < 100 || parsed.heightCm > 230) return null;
    if (parsed.weightKg < 30 || parsed.weightKg > 250) return null;
    return computeTargets(parsed);
  }, [parsed]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (parsed.age < 13 || parsed.age > 100) {
      setError('Age must be between 13 and 100.');
      return;
    }
    if (parsed.heightCm < 100 || parsed.heightCm > 230) {
      setError('Height must be between 100 and 230 cm.');
      return;
    }
    if (parsed.weightKg < 30 || parsed.weightKg > 250) {
      setError('Weight must be between 30 and 250 kg.');
      return;
    }
    if (parsed.rateKgPerMonth < 0 || parsed.rateKgPerMonth > 2.5) {
      setError('Choose a rate between 0 and 2.5 kg per month.');
      return;
    }
    const ok = onSave(parsed);
    if (ok) onClose();
  }

  return (
    <Modal open={open} onClose={onClose} labelledBy="target-dialog-title" size="wide">
      <form onSubmit={submit}>
        <header className={styles.modalHeader}>
          <div>
            <span className={styles.modalEyebrow}>{firstRun ? 'First-run setup' : 'Target settings'}</span>
            <h2 id="target-dialog-title" className={styles.modalTitle}>
              {firstRun ? 'Set your fuel target' : 'Configure the fuel target'}
            </h2>
            <p className={styles.modalSub}>
              We calculate an estimated daily energy target from your body metrics, activity and goal.
              You can change it at any time.
            </p>
          </div>
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close target settings">
            <IconX />
          </button>
        </header>

        <div className={styles.profileLayout}>
          <div className={styles.profileForm}>
            <fieldset className={styles.goalFieldset}>
              <legend>Goal</legend>
              <div className={styles.goalGrid}>
                {(['cut', 'bulk', 'maintain'] as const).map(value => (
                  <button
                    key={value}
                    type="button"
                    className={`${styles.goalBtn} ${goal === value ? styles.goalBtnActive : ''}`}
                    aria-pressed={goal === value}
                    onClick={() => {
                      setGoal(value);
                      if (value === 'cut') setRate('0.5');
                      if (value === 'bulk') setRate('0.25');
                      if (value === 'maintain') setRate('0');
                    }}
                  >
                    <span className={styles.goalIcon}>
                      {value === 'cut' ? <IconFlame /> : value === 'bulk' ? <IconProtein /> : <IconScale />}
                    </span>
                    <strong>{goalLabel(value)}</strong>
                    <span>
                      {value === 'cut' ? 'Daily deficit' : value === 'bulk' ? 'Daily surplus' : 'Maintenance'}
                    </span>
                  </button>
                ))}
              </div>
            </fieldset>

            {goal !== 'maintain' && (
              <label className={styles.fullField}>
                <span>Target rate ({goal === 'cut' ? 'kg lost' : 'kg gained'} per month)</span>
                <input
                  type="number"
                  min="0"
                  max="2.5"
                  step="0.25"
                  value={rate}
                  onChange={event => { setRate(event.target.value); setError(''); }}
                />
                <small>
                  A 0.5 kg/month change is roughly 385 kcal/day. Safety caps are applied automatically.
                </small>
              </label>
            )}

            <div className={styles.formGrid}>
              <label className={styles.compactField}>
                <span>Sex used for BMR</span>
                <select value={sex} onChange={event => setSex(event.target.value as Sex)}>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </label>
              <label className={styles.compactField}>
                <span>Age (years)</span>
                <input type="number" min="13" max="100" step="1" value={age} onChange={event => { setAge(event.target.value); setError(''); }} />
              </label>
              <label className={styles.compactField}>
                <span>Height (cm)</span>
                <input type="number" min="100" max="230" step="1" value={height} onChange={event => { setHeight(event.target.value); setError(''); }} />
              </label>
              <label className={styles.compactField}>
                <span>Weight (kg)</span>
                <input type="number" min="30" max="250" step="0.1" value={weight} onChange={event => { setWeight(event.target.value); setError(''); }} />
              </label>
            </div>

            <label className={styles.fullField}>
              <span>Activity level</span>
              <select value={activity} onChange={event => setActivity(event.target.value as ActivityKey)}>
                {(Object.keys(ACTIVITY) as ActivityKey[]).map(key => (
                  <option key={key} value={key}>
                    {ACTIVITY[key].label} — {ACTIVITY[key].detail}
                  </option>
                ))}
              </select>
            </label>

            {error && <p className={styles.formError} role="alert">{error}</p>}
          </div>

          <aside className={styles.profilePreview} aria-live="polite">
            <span className={styles.railLabel}>Calculated target</span>
            {preview ? (
              <>
                <div className={styles.targetBig}>
                  <strong>{fmt(preview.kcal)}</strong>
                  <span>kcal / day</span>
                </div>
                <p className={styles.targetFormula}>
                  BMR {fmt(preview.bmr)} kcal × activity = TDEE {fmt(preview.tdee)} kcal.
                  {goal !== 'maintain' && (
                    <> {goal === 'cut' ? 'Deficit' : 'Surplus'} {fmt(preview.adjustment)} kcal/day.</>
                  )}
                </p>
                {preview.capped && (
                  <p className={styles.capNotice}><IconAlert /> Rate capped for a safer target.</p>
                )}
                <div className={styles.targetMacroGrid}>
                  <div><span>Protein</span><strong>{fmt(preview.protein)} g</strong></div>
                  <div><span>Carbs</span><strong>{fmt(preview.carbs)} g</strong></div>
                  <div><span>Fats</span><strong>{fmt(preview.fat)} g</strong></div>
                  <div><span>Fibre</span><strong>{fmt(preview.fibre)} g</strong></div>
                  <div><span>Water</span><strong>{fmt(preview.waterMl)} ml</strong></div>
                  <div><span>Sodium</span><strong>{fmt(preview.sodium)} mg</strong></div>
                </div>
                <p className={styles.targetDisclaimer}>
                  <IconInfo /> Mifflin–St Jeor estimate using 7,700 kcal per kg. This is not medical advice.
                </p>
              </>
            ) : (
              <p className={styles.targetDisclaimer}>
                Enter valid body metrics to see the calculated target.
              </p>
            )}
          </aside>
        </div>

        <footer className={styles.modalFooter}>
          <p className={styles.modalFooterNote}>
            {firstRun ? 'You can skip this and set a target later.' : 'Changes recalculate remaining values for every day.'}
          </p>
          <div className={styles.modalFooterActions}>
            <button type="button" className="btn-secondary" onClick={onClose}>
              {firstRun ? 'Skip for now' : 'Cancel'}
            </button>
            <button type="submit" className="btn-primary">
              <IconTarget /> Save target
            </button>
          </div>
        </footer>
      </form>
    </Modal>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   PAGE
   ═══════════════════════════════════════════════════════════════════════════ */

export default function NutritionPage() {
  const router = useRouter();
  const { session, loading: authLoading } = useAuth();
  const { confirm } = useDialogs();

  const [store, setStore] = useState<NutritionState>(EMPTY_STATE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedDate, setSelectedDate] = useState(todayKey());
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [profileOpen, setProfileOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerMeal, setPickerMeal] = useState<MealKey>('breakfast');
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerFood, setPickerFood] = useState<Food | null>(null);
  const [editingEntry, setEditingEntry] = useState<DiaryEntry | null>(null);
  const [chartMode, setChartMode] = useState<'meal' | 'macro'>('meal');
  const [railQuery, setRailQuery] = useState('');
  const [railRegion, setRailRegion] = useState<'all' | Region>('all');

  const today = todayKey();
  const isToday = selectedDate === today;

  /* ── Auth + load ─────────────────────────────────────────────────────── */

  useEffect(() => {
    if (!authLoading && !session) router.push('/auth/login');
  }, [authLoading, session, router]);

  const load = useCallback(() => {
    if (!session?.user.id) return;
    setLoading(true);
    setError('');
    try {
      const state = loadNutritionState(session.user.id);
      setStore(state);
      if (!state.profile) setProfileOpen(true);
    } catch {
      setError('Could not read the nutrition store on this device. Check browser storage permissions and retry.');
    } finally {
      window.setTimeout(() => setLoading(false), 0);
    }
  }, [session?.user.id]);

  useEffect(() => {
    if (session) load();
  }, [session, load]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  /* ── Derived data ────────────────────────────────────────────────────── */

  const targets = useMemo(() => (store.profile ? computeTargets(store.profile) : null), [store.profile]);
  const day = store.days[selectedDate] ?? emptyDay();
  const totals = useMemo(() => sumNutrients(day.entries), [day.entries]);

  const mealRows = useMemo<MealRow[]>(() => MEALS.map(meal => {
    const entries = day.entries.filter(entry => entry.meal === meal.key);
    return {
      key: meal.key,
      label: meal.label,
      short: meal.short,
      time: meal.time,
      note: meal.note,
      entries,
      totals: sumNutrients(entries),
    };
  }), [day.entries]);

  const consumedPct = targets ? percentOf(totals.kcal, targets.kcal) : null;
  const remainingKcal = targets ? Math.round(targets.kcal - totals.kcal) : null;
  const waterTarget = targets?.waterMl ?? 2500;
  const waterPct = percentOf(day.waterMl, waterTarget);
  const sodiumPct = percentOf(totals.sodium, SODIUM_CEILING_MG);
  const dayHasEntries = day.entries.length > 0;

  const mealSegments: DonutSegment[] = mealRows
    .filter(row => row.totals.kcal > 0.01)
    .map(row => ({
      key: row.key,
      label: row.short,
      value: row.totals.kcal,
      color: CHART_MEAL_COLORS[row.key],
    }));

  const macroKcal = macroCalories(totals);
  const macroSegments: DonutSegment[] = [
    { key: 'protein', label: 'Protein', value: macroKcal.protein, color: CHART_MACRO_COLORS.protein },
    { key: 'carbs', label: 'Carbohydrates', value: macroKcal.carbs, color: CHART_MACRO_COLORS.carbs },
    { key: 'fat', label: 'Fats', value: macroKcal.fat, color: CHART_MACRO_COLORS.fat },
  ].filter(segment => segment.value > 0.01);

  const activeSegments = chartMode === 'meal' ? mealSegments : macroSegments;
  const activeTotal = activeSegments.reduce((sum, segment) => sum + segment.value, 0);

  const railResults = useMemo(() => {
    const needle = railQuery.trim().toLowerCase();
    return FOODS.filter(food => {
      if (railRegion !== 'all' && food.region !== railRegion) return false;
      if (!needle) return true;
      return food.name.toLowerCase().includes(needle)
        || (food.altName ?? '').toLowerCase().includes(needle)
        || food.category.toLowerCase().includes(needle);
    }).slice(0, 6);
  }, [railQuery, railRegion]);

  /* ── Persistence ─────────────────────────────────────────────────────── */

  const commit = useCallback((next: NutritionState): boolean => {
    if (!session?.user.id) return false;
    if (!saveNutritionState(session.user.id, next)) {
      setToast({ type: 'error', message: 'Could not save to this device. Check browser storage permissions.' });
      return false;
    }
    setStore(next);
    return true;
  }, [session?.user.id]);

  function currentDay(current: NutritionState): DayLog {
    return current.days[selectedDate] ?? emptyDay();
  }

  function updateDay(nextDay: DayLog, message?: string): boolean {
    const next: NutritionState = {
      ...store,
      days: { ...store.days, [selectedDate]: nextDay },
    };
    if (!commit(next)) return false;
    if (message) setToast({ type: 'success', message });
    return true;
  }

  /* ── Diary actions ───────────────────────────────────────────────────── */

  function openPicker(meal: MealKey, query = '', food: Food | null = null) {
    setPickerMeal(meal);
    setPickerQuery(query);
    setPickerFood(food);
    setPickerOpen(true);
  }

  function addFood({ meal, food, quantity, unit }: AddFoodPayload): boolean {
    const gramsPerUnit = unit === 'serving' ? food.serving.grams : 1;
    const unitLabel = unit === 'serving' ? food.serving.label : food.baseUnit;
    const amount = quantity * gramsPerUnit;
    const entry: DiaryEntry = {
      id: createId('food'),
      date: selectedDate,
      meal,
      foodId: food.id,
      name: food.name,
      region: food.region,
      baseUnit: food.baseUnit,
      unitLabel,
      gramsPerUnit,
      quantity,
      per100: food.per100,
      sourceKind: food.sourceKind,
      sourceLabel: food.source,
      createdAt: new Date().toISOString(),
    };
    const nextDay = withEntry(currentDay(store), entry);
    return updateDay(nextDay, `${food.name} added to ${mealLabel(meal)} · ${fmt(scaleNutrients(food.per100, amount).kcal)} kcal`);
  }

  function addManual({ meal, name, amount, baseUnit, per100 }: ManualPayload): boolean {
    const entry: DiaryEntry = {
      id: createId('manual'),
      date: selectedDate,
      meal,
      foodId: null,
      name,
      region: null,
      baseUnit,
      unitLabel: baseUnit,
      gramsPerUnit: 1,
      quantity: amount,
      per100,
      sourceKind: 'manual',
      sourceLabel: 'User-entered manual estimate',
      createdAt: new Date().toISOString(),
    };
    const nextDay = withEntry(currentDay(store), entry);
    return updateDay(nextDay, `${name} logged as a manual entry.`);
  }

  function updateEntry(entry: DiaryEntry): boolean {
    const nextDay: DayLog = {
      ...currentDay(store),
      entries: currentDay(store).entries.map(row => (row.id === entry.id ? entry : row)),
    };
    return updateDay(nextDay, 'Entry updated.');
  }

  async function deleteEntry(entry: DiaryEntry) {
    const confirmed = await confirm({
      title: 'Delete this entry?',
      message: <>“{entry.name}” will be removed from {mealLabel(entry.meal)}. The rest of the day is unchanged.</>,
      confirmLabel: 'Delete entry',
      tone: 'danger',
    });
    if (!confirmed) return;
    const nextDay: DayLog = {
      ...currentDay(store),
      entries: currentDay(store).entries.filter(row => row.id !== entry.id),
    };
    if (updateDay(nextDay, `${entry.name} deleted.`)) setEditingEntry(null);
  }

  function stepEntry(entry: DiaryEntry, direction: 1 | -1) {
    const baseStep = entry.unitLabel === 'g' || entry.unitLabel === 'ml' ? 25 : 1;
    const nextQuantity = Math.max(1, Math.round((entry.quantity + direction * baseStep) * 100) / 100);
    if (nextQuantity === entry.quantity) return;
    updateEntry({ ...entry, quantity: nextQuantity });
  }

  function saveProfile(profile: NutritionProfile): boolean {
    const next: NutritionState = { ...store, profile };
    if (!commit(next)) return false;
    setToast({ type: 'success', message: `Target set: ${fmt(computeTargets(profile).kcal)} kcal per day.` });
    return true;
  }

  function addWater(amount: number) {
    const nextDay = { ...currentDay(store), waterMl: Math.max(0, day.waterMl + amount) };
    updateDay(nextDay, `${fmt(amount)} ml water logged.`);
  }

  function resetWater() {
    updateDay({ ...currentDay(store), waterMl: 0 }, 'Water log reset for this day.');
  }

  function shiftDate(delta: number) {
    const next = addDays(selectedDate, delta);
    if (next > today) return;
    setSelectedDate(next);
  }

  /* ── Render ──────────────────────────────────────────────────────────── */

  if (authLoading || (!session && !error)) return null;

  const firstName = session?.user.user_metadata?.full_name?.split?.(' ')?.[0];
  const profile = store.profile;
  const defaultMeal = isToday ? mealForNow() : 'breakfast';

  return (
    <AppShell>
      <div className={styles.page}>
        <header className={styles.pageHeader}>
          <div className={styles.headerCopy}>
            <div className={styles.eyebrowRow}>
              <span className={styles.eyebrow}><IconLeaf /> Protocol // Nutri-06</span>
              <span className={styles.eyebrowSoft}><IconProtein /> Muscle vector telemetry</span>
            </div>
            <h1 className={styles.pageTitle}>Nutrition &amp; fuel matrix</h1>
            <p className={styles.pageSubtitle}>
              Precision nutrition from a curated Indian food reference set{firstName ? `, ${firstName}` : ''}.
              Track five meal blocks, compare intake against an estimated target, and see the day as percentages.
            </p>
          </div>
          <div className={styles.headerActions}>
            <button type="button" className="btn-secondary" onClick={() => setProfileOpen(true)}>
              <IconTarget /> Configure targets
            </button>
            <button type="button" className="btn-secondary" onClick={() => addWater(250)}>
              <IconWater /> +250 ml water
            </button>
            <button type="button" className="btn-primary" onClick={() => openPicker(defaultMeal)}>
              <IconPlus /> Add food
            </button>
          </div>
        </header>

        {/* Date + context bar */}
        <div className={styles.dateBar}>
          <div className={styles.dateNav}>
            <button type="button" className={styles.iconBtn} onClick={() => shiftDate(-1)} aria-label="Previous day">
              <IconChevronLeft />
            </button>
            <button type="button" className={styles.todayBtn} onClick={() => setSelectedDate(today)} disabled={isToday}>
              Today
            </button>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => shiftDate(1)}
              disabled={isToday}
              aria-label="Next day"
            >
              <IconChevronRight />
            </button>
          </div>

          <div className={styles.dateLabel}>
            <IconCalendar />
            <strong>{formatDateLong(selectedDate)}</strong>
            {isToday && <span className={styles.todayChip}>Today</span>}
          </div>

          <div className={styles.dateBarRight}>
            <label className={styles.datePicker}>
              <span>Jump to date</span>
              <input
                type="date"
                value={selectedDate}
                max={today}
                onChange={event => {
                  if (event.target.value && event.target.value <= today) setSelectedDate(event.target.value);
                }}
              />
            </label>
          </div>
        </div>

        <div className={styles.shortcutBar}>
          <span className={styles.shortcut}><IconBowl /> {MEALS.length} meal blocks</span>
          <span className={styles.shortcut}><IconLeaf /> {FOODS.length} reference foods</span>
          <span className={styles.shortcut}><IconSave /> Saved on this device</span>
          {targets && (
            <button type="button" className={styles.shortcutAction} onClick={() => setProfileOpen(true)}>
              <IconSpark /> {goalLabel(profile!.goal)} · {fmt(targets.kcal)} kcal target
            </button>
          )}
          {!targets && (
            <button type="button" className={styles.shortcutAction} onClick={() => setProfileOpen(true)}>
              <IconTarget /> Set a daily target
            </button>
          )}
        </div>

        {error && (
          <div className={styles.errorBanner} role="alert">
            <IconAlert />
            <span>{error}</span>
            <button type="button" className="btn-secondary" onClick={load}>Retry</button>
          </div>
        )}

        {loading ? (
          <>
            <section className={styles.kpiGrid} aria-label="Loading nutrition summary">
              {[0, 1, 2, 3].map(index => <span key={index} className={styles.skeletonKpi} />)}
            </section>
            <section className={styles.secondaryGrid} aria-label="Loading secondary metrics">
              {[0, 1, 2].map(index => <span key={index} className={styles.skeletonSecondary} />)}
            </section>
            <div className={styles.layout}>
              <div className={styles.mainCol}>
                {[0, 1, 2].map(index => <span key={index} className={styles.skeletonMeal} />)}
              </div>
              <aside className={styles.rail}>
                <span className={styles.skeletonRail} />
                <span className={styles.skeletonRail} />
              </aside>
            </div>
          </>
        ) : (
          <>
            {/* Primary KPIs */}
            <section className={styles.kpiGrid} aria-label="Daily nutrition summary">
              <article className={`${styles.kpi} ${styles.kpiEnergy}`}>
                <div className={styles.kpiTop}>
                  <span className={styles.kpiLabel}>Total energy</span>
                  <span className={styles.kpiIcon}><IconFlame /></span>
                </div>
                <div className={styles.kpiValueRow}>
                  <span className={`${styles.kpiValue} display-kpi`}>{fmt(totals.kcal)}</span>
                  <span className={styles.kpiTotal}>/ {targets ? fmt(targets.kcal) : '—'}</span>
                  <span className={styles.kpiUnit}>kcal</span>
                </div>
                <ProgressBar value={consumedPct} label={targets ? `${fmt(totals.kcal)} of ${fmt(targets.kcal)} kcal consumed` : 'No target set'} />
                <div className={styles.kpiFoot}>
                  <span>
                    {!targets
                      ? 'Set a target to see the daily buffer'
                      : remainingKcal != null && remainingKcal < 0
                        ? `${fmt(Math.abs(remainingKcal))} kcal over target`
                        : `${fmt(remainingKcal ?? 0)} kcal remaining`}
                  </span>
                  <span className={styles.kpiFootAccent}>{consumedPct == null ? '—' : `${Math.round(consumedPct)}%`}</span>
                </div>
                <p className={styles.kpiBasis}>Calculated target · profile estimate</p>
              </article>

              <article className={styles.kpi}>
                <div className={styles.kpiTop}>
                  <span className={styles.kpiLabel}>Protein</span>
                  <span className={styles.tagGreen}><IconProtein /> Muscle vector</span>
                </div>
                <div className={styles.kpiValueRow}>
                  <span className={`${styles.kpiValue} display-kpi`}>{fmt(totals.protein)}</span>
                  <span className={styles.kpiTotal}>/ {targets ? fmt(targets.protein) : '—'}</span>
                  <span className={styles.kpiUnit}>g</span>
                </div>
                <ProgressBar value={targets ? percentOf(totals.protein, targets.protein) : null} label={targets ? `${fmt(totals.protein)} of ${fmt(targets.protein)} grams protein` : 'No protein target'} />
                <div className={styles.kpiFoot}>
                  <span>{targets ? `${fmt(Math.max(0, targets.protein - totals.protein))} g left` : 'Target not set'}</span>
                  <span className={styles.kpiFootAccent}>{targets ? `${fmt(totals.protein / targets.protein * 100)}%` : '—'}</span>
                </div>
                <p className={styles.kpiBasis}>{fmt(totals.protein * 4)} kcal from protein</p>
              </article>

              <article className={styles.kpi}>
                <div className={styles.kpiTop}>
                  <span className={styles.kpiLabel}>Carbohydrates</span>
                  <span className={styles.tagNeutral}>Primary fuel</span>
                </div>
                <div className={styles.kpiValueRow}>
                  <span className={`${styles.kpiValue} display-kpi`}>{fmt(totals.carbs)}</span>
                  <span className={styles.kpiTotal}>/ {targets ? fmt(targets.carbs) : '—'}</span>
                  <span className={styles.kpiUnit}>g</span>
                </div>
                <ProgressBar value={targets ? percentOf(totals.carbs, targets.carbs) : null} label={targets ? `${fmt(totals.carbs)} of ${fmt(targets.carbs)} grams carbohydrates` : 'No carbohydrate target'} tone="purple" />
                <div className={styles.kpiFoot}>
                  <span>{targets ? `${fmt(Math.max(0, targets.carbs - totals.carbs))} g left` : 'Target not set'}</span>
                  <span className={styles.kpiFootAccent}>{targets ? `${fmt(totals.carbs / targets.carbs * 100)}%` : '—'}</span>
                </div>
                <p className={styles.kpiBasis}>{fmt(totals.carbs * 4)} kcal from carbohydrates</p>
              </article>

              <article className={styles.kpi}>
                <div className={styles.kpiTop}>
                  <span className={styles.kpiLabel}>Fats &amp; lipids</span>
                  <span className={styles.tagNeutral}>25% target</span>
                </div>
                <div className={styles.kpiValueRow}>
                  <span className={`${styles.kpiValue} display-kpi`}>{fmt(totals.fat)}</span>
                  <span className={styles.kpiTotal}>/ {targets ? fmt(targets.fat) : '—'}</span>
                  <span className={styles.kpiUnit}>g</span>
                </div>
                <ProgressBar value={targets ? percentOf(totals.fat, targets.fat) : null} label={targets ? `${fmt(totals.fat)} of ${fmt(targets.fat)} grams fats` : 'No fat target'} />
                <div className={styles.kpiFoot}>
                  <span>{targets ? `${fmt(Math.max(0, targets.fat - totals.fat))} g left` : 'Target not set'}</span>
                  <span className={styles.kpiFootAccent}>{targets ? `${fmt(totals.fat / targets.fat * 100)}%` : '—'}</span>
                </div>
                <p className={styles.kpiBasis}>{fmt(totals.fat * 9)} kcal from fats</p>
              </article>
            </section>

            {/* Secondary metrics */}
            <section className={styles.secondaryGrid} aria-label="Fibre, hydration and sodium">
              <article className={styles.secondaryCard}>
                <div className={styles.secondaryTop}>
                  <span className={styles.secondaryLabel}><IconLeaf /> Dietary fibre</span>
                  <span className={styles.estChip}>Est.</span>
                </div>
                <div className={styles.secondaryValue}>
                  <strong>{fmt(totals.fibre, 1)}</strong>
                  <span>/ {targets ? fmt(targets.fibre) : '—'} g</span>
                </div>
                <ProgressBar value={targets ? percentOf(totals.fibre, targets.fibre) : null} label={targets ? `${fmt(totals.fibre, 1)} of ${fmt(targets.fibre)} grams fibre` : 'No fibre target'} />
                <p>{targets ? `${Math.round((totals.fibre / targets.fibre) * 100)}% of the daily reference` : 'Set a target to compare fibre intake'}</p>
              </article>

              <article className={styles.secondaryCard}>
                <div className={styles.secondaryTop}>
                  <span className={styles.secondaryLabel}><IconDroplet /> Hydration balance</span>
                  <span className={styles.estChip}>Tracked</span>
                </div>
                <div className={styles.secondaryValue}>
                  <strong>{fmt(day.waterMl)}</strong>
                  <span>/ {fmt(waterTarget)} ml</span>
                </div>
                <ProgressBar value={waterPct} label={`${fmt(day.waterMl)} of ${fmt(waterTarget)} millilitres water`} tone="purple" />
                <div className={styles.waterActions}>
                  <button type="button" className={styles.miniBtn} onClick={() => addWater(250)}>
                    <IconPlus /> 250 ml
                  </button>
                  <button type="button" className={styles.miniBtn} onClick={() => addWater(500)}>
                    <IconPlus /> 500 ml
                  </button>
                  <button type="button" className={styles.miniGhost} onClick={resetWater} disabled={day.waterMl === 0}>
                    Reset
                  </button>
                </div>
              </article>

              <article className={styles.secondaryCard}>
                <div className={styles.secondaryTop}>
                  <span className={styles.secondaryLabel}><IconSalt /> Sodium watch</span>
                  <span className={totals.sodium > SODIUM_CEILING_MG ? styles.overChip : styles.estChip}>
                    {totals.sodium > SODIUM_CEILING_MG ? 'Over ceiling' : 'Within ceiling'}
                  </span>
                </div>
                <div className={styles.secondaryValue}>
                  <strong>{fmt(totals.sodium)}</strong>
                  <span>/ {fmt(SODIUM_CEILING_MG)} mg</span>
                </div>
                <ProgressBar
                  value={sodiumPct}
                  label={`${fmt(totals.sodium)} of ${fmt(SODIUM_CEILING_MG)} milligrams sodium`}
                  tone={totals.sodium > SODIUM_CEILING_MG ? 'red' : 'green'}
                />
                <p>{totals.sodium > SODIUM_CEILING_MG ? 'Reference ceiling exceeded today.' : 'Reference ceiling, not a target to reach.'}</p>
              </article>
            </section>

            {!dayHasEntries && (
              <div className={styles.emptyDay}>
                <span className={styles.emptyDayIcon}><IconBowl /></span>
                <div>
                  <h2>Nothing logged for {isToday ? 'today' : formatDateLong(selectedDate)}</h2>
                  <p>
                    Start with the meal you are closest to. Every total and percentage on this page is
                    calculated from your entries — there is no sample intake.
                  </p>
                </div>
                <div className={styles.emptyDayActions}>
                  {!targets && (
                    <button type="button" className="btn-secondary" onClick={() => setProfileOpen(true)}>
                      <IconTarget /> Set target
                    </button>
                  )}
                  <button type="button" className="btn-primary" onClick={() => openPicker(defaultMeal)}>
                    <IconPlus /> Log {mealLabel(defaultMeal)}
                  </button>
                </div>
              </div>
            )}

            {/* Main + rail */}
            <div className={styles.layout}>
              <div className={styles.mainCol}>
                <div className={styles.mealStack} aria-label="Meal log">
                  {mealRows.map((row, index) => (
                    <MealBlock
                      key={row.key}
                      row={row}
                      index={index}
                      dayTotalKcal={totals.kcal}
                      onAdd={() => openPicker(row.key)}
                      onEdit={entry => setEditingEntry(entry)}
                      onDelete={entry => void deleteEntry(entry)}
                      onStep={stepEntry}
                    />
                  ))}
                </div>

                <section className={styles.notePanel} aria-labelledby="logging-notes">
                  <div className={styles.panelHeader}>
                    <div className={styles.panelTitleWrap}>
                      <span className={styles.panelIcon}><IconInfo /></span>
                      <h2 id="logging-notes" className={styles.panelTitle}>How the log works</h2>
                    </div>
                    <span className={styles.estChip}>Reference</span>
                  </div>
                  <div className={styles.noteGrid}>
                    <div>
                      <h3>Entries scale from a basis</h3>
                      <p>Each food stores nutrients per 100 g or 100 ml. A portion change is a multiplication, so edits never drift.</p>
                    </div>
                    <div>
                      <h3>Targets are estimates</h3>
                      <p>Mifflin–St Jeor BMR × activity, plus a capped deficit or surplus from your monthly rate. Not medical advice.</p>
                    </div>
                    <div>
                      <h3>Sources stay visible</h3>
                      <p>Reference food, recipe estimate, label-style estimate and manual entry are labelled on every row and in the ledger.</p>
                    </div>
                  </div>
                </section>
              </div>

              <aside className={styles.rail} aria-label="Discovery and analysis">
                {/* Discovery bench */}
                <section className={`${styles.card} ${styles.discovery}`} aria-labelledby="discovery-heading">
                  <div className={styles.cardHeader}>
                    <span id="discovery-heading" className={styles.railLabel}>Discovery bench</span>
                    <span className={styles.code}>Food index</span>
                  </div>
                  <label className={styles.searchField}>
                    <IconSearch />
                    <span className="visually-hidden">Search the food index</span>
                    <input
                      type="search"
                      value={railQuery}
                      onChange={event => setRailQuery(event.target.value)}
                      placeholder="Search idli, dal, paneer, dal…"
                    />
                  </label>
                  <div className={styles.chipRow} role="group" aria-label="Filter discovery by region">
                    {(['all', 'south', 'north'] as const).map(value => (
                      <button
                        key={value}
                        type="button"
                        className={`${styles.chip} ${railRegion === value ? styles.chipActive : ''}`}
                        aria-pressed={railRegion === value}
                        onClick={() => setRailRegion(value)}
                      >
                        {value === 'all' ? 'All' : value === 'south' ? 'South' : 'North'}
                      </button>
                    ))}
                  </div>

                  <ul className={styles.discoveryList}>
                    {railResults.map(food => (
                      <li key={food.id}>
                        <button
                          type="button"
                          className={styles.discoveryItem}
                          onClick={() => openPicker(defaultMeal, railQuery, food)}
                        >
                          <span>
                            <strong>{food.name}</strong>
                            <span>{food.category} · {fmt(food.per100.kcal * food.defaultQty * food.serving.grams / 100)} kcal / serving</span>
                          </span>
                          <IconArrow />
                        </button>
                      </li>
                    ))}
                  </ul>

                  {railResults.length === 0 && (
                    <p className={styles.discoveryEmpty}>No matches. Open the library to browse every food or use a manual entry.</p>
                  )}

                  <button type="button" className={`btn-secondary ${styles.libraryBtn}`} onClick={() => openPicker(defaultMeal, railQuery, null)}>
                    <IconSearch /> Open full food library
                  </button>
                  <p className={styles.footNote}><IconInfo /> Pick a result to set the portion before logging.</p>
                </section>

                {/* Day analysis */}
                <section className={styles.card} aria-labelledby="analysis-heading">
                  <div className={styles.cardHeader}>
                    <span id="analysis-heading" className={styles.railLabel}>Day analysis</span>
                    <span className={styles.code}>Percent</span>
                  </div>

                  <div className={styles.segToggle} role="group" aria-label="Chart grouping">
                    <button type="button" aria-pressed={chartMode === 'meal'} className={chartMode === 'meal' ? styles.segActive : ''} onClick={() => setChartMode('meal')}>
                      By meal
                    </button>
                    <button type="button" aria-pressed={chartMode === 'macro'} className={chartMode === 'macro' ? styles.segActive : ''} onClick={() => setChartMode('macro')}>
                      By macro
                    </button>
                  </div>

                  <Donut
                    segments={activeSegments}
                    centerValue={targets && consumedPct != null ? `${Math.round(consumedPct)}%` : '—'}
                    centerLabel={targets ? 'of kcal target' : 'no target'}
                    ariaLabel={
                      activeTotal > 0
                        ? `Donut chart of today's ${chartMode === 'meal' ? 'calories by meal' : 'calorie contributions by macronutrient'}. Total ${fmt(activeTotal)} kilocalories.`
                        : 'No nutrition entries to chart.'
                    }
                  />

                  {activeSegments.length > 0 ? (
                    <ul className={styles.chartLegend}>
                      {activeSegments.map(segment => (
                        <li key={segment.key}>
                          <span className={styles.legendDot} style={{ background: segment.color }} aria-hidden />
                          <span className={styles.legendName}>{segment.label}</span>
                          <strong>{fmt(segment.value)} kcal</strong>
                          <span className={styles.legendPct}>{sharePct(segment.value, activeTotal)}%</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className={styles.discoveryEmpty}>Add a food entry to populate the percentage breakdown.</p>
                  )}

                  <div className={styles.analysisFoot}>
                    <span>{fmt(totals.kcal)} kcal consumed</span>
                    <span>{targets ? `Target ${fmt(targets.kcal)} kcal` : 'No target set'}</span>
                  </div>

                  <table className="visually-hidden">
                    <caption>Nutrition share data for the selected day</caption>
                    <thead>
                      <tr><th scope="col">Group</th><th scope="col">Value</th><th scope="col">Share</th></tr>
                    </thead>
                    <tbody>
                      {activeSegments.map(segment => (
                        <tr key={segment.key}>
                          <th scope="row">{segment.label}</th>
                          <td>{fmt(segment.value)} kcal</td>
                          <td>{sharePct(segment.value, activeTotal)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>

                {/* Target summary */}
                <section className={styles.card} aria-labelledby="target-heading">
                  <div className={styles.cardHeader}>
                    <span id="target-heading" className={styles.railLabel}>Fuel target</span>
                    <span className={styles.code}>Calc.</span>
                  </div>
                  {profile && targets ? (
                    <>
                      <div className={styles.targetSummaryTop}>
                        <div>
                          <span className={styles.summaryGoal}>{goalLabel(profile.goal)}</span>
                          <strong>{fmt(targets.kcal)} <small>kcal / day</small></strong>
                        </div>
                        <button type="button" className={styles.miniGhost} onClick={() => setProfileOpen(true)}>
                          Edit
                        </button>
                      </div>
                      <div className={styles.targetStats}>
                        <div><span>BMR</span><strong>{fmt(targets.bmr)}</strong></div>
                        <div><span>TDEE</span><strong>{fmt(targets.tdee)}</strong></div>
                        <div><span>Daily Δ</span><strong>{profile.goal === 'cut' ? '−' : profile.goal === 'bulk' ? '+' : ''}{fmt(targets.adjustment)}</strong></div>
                      </div>
                      <div className={styles.targetMacroRows}>
                        <span>Protein <b>{fmt(targets.protein)} g</b></span>
                        <span>Carbs <b>{fmt(targets.carbs)} g</b></span>
                        <span>Fats <b>{fmt(targets.fat)} g</b></span>
                        <span>Fibre <b>{fmt(targets.fibre)} g</b></span>
                        <span>Water <b>{fmt(targets.waterMl)} ml</b></span>
                        <span>Sodium <b>{fmt(targets.sodium)} mg</b></span>
                      </div>
                      <p className={styles.footNote}>
                        <IconInfo /> {profile.weightKg} kg · {profile.heightCm} cm · {ACTIVITY[profile.activity].label}
                        {profile.goal !== 'maintain' ? ` · ${fmt(profile.rateKgPerMonth, 2)} kg/month` : ''}
                      </p>
                    </>
                  ) : (
                    <div className={styles.railEmpty}>
                      <p>No target yet. Set your goal to calculate energy and macro targets.</p>
                      <button type="button" className="btn-primary" onClick={() => setProfileOpen(true)}>
                        <IconTarget /> Set target
                      </button>
                    </div>
                  )}
                </section>

                {/* Data trust */}
                <section className={styles.card} aria-labelledby="trust-heading">
                  <div className={styles.cardHeader}>
                    <span id="trust-heading" className={styles.railLabel}>Source ledger</span>
                    <span className={styles.code}>Trust</span>
                  </div>
                  <ul className={styles.sourceLegend}>
                    <li><SourceChip kind="reference" label="Reference estimate" /><span>Built-in food values, approximate per 100 g/ml</span></li>
                    <li><SourceChip kind="recipe" label="Recipe estimate" /><span>Composite home-style dishes; recipe-dependent</span></li>
                    <li><SourceChip kind="label" label="Label estimate" /><span>Packaged or branded-style values</span></li>
                    <li><SourceChip kind="manual" label="Manual" /><span>Entered by you for a specific meal</span></li>
                  </ul>
                  <p className={styles.trustNote}>
                    Values are curated reference estimates, not lab-verified composition. Fortification,
                    brands, recipes and portion sizes change the real numbers.
                  </p>
                  <p className={styles.trustNote}>
                    <IconSave /> Diary data is stored only in this browser under your account and is not synced to a nutrition server yet.
                  </p>
                </section>

                {/* Desi measures */}
                <section className={styles.card} aria-labelledby="measures-heading">
                  <div className={styles.cardHeader}>
                    <span id="measures-heading" className={styles.railLabel}>Desi unit cheat sheet</span>
                    <span className={styles.code}>Approx.</span>
                  </div>
                  <ul className={styles.measuresList}>
                    <li><span>1 katori</span><strong>≈ 150 g cooked dal / 125 g rice</strong></li>
                    <li><span>1 bowl</span><strong>≈ 250 ml / 250 g</strong></li>
                    <li><span>1 cup</span><strong>≈ 240 ml</strong></li>
                    <li><span>1 tbsp</span><strong>≈ 15 ml / 12–16 g</strong></li>
                    <li><span>1 tsp</span><strong>≈ 5 ml / 5 g</strong></li>
                    <li><span>1 slice bread</span><strong>≈ 30 g</strong></li>
                    <li><span>1 large egg</span><strong>≈ 50 g</strong></li>
                  </ul>
                  <p className={styles.footNote}><IconScale /> A kitchen scale is more accurate than volume measures.</p>
                </section>
              </aside>
            </div>
          </>
        )}
      </div>

      {toast && (
        <div className={`${styles.toast} ${toast.type === 'error' ? styles.toastError : styles.toastSuccess}`} role="status">
          {toast.type === 'success' ? <IconCheck /> : <IconAlert />}
          <span>{toast.message}</span>
        </div>
      )}

      <FoodPicker
        open={pickerOpen}
        meal={pickerMeal}
        initialQuery={pickerQuery}
        initialFood={pickerFood}
        onClose={() => {
          setPickerOpen(false);
          setPickerFood(null);
          setPickerQuery('');
        }}
        onAddFood={addFood}
        onAddManual={addManual}
      />

      <EntryEditor
        entry={editingEntry}
        onClose={() => setEditingEntry(null)}
        onSave={updateEntry}
        onDelete={entry => void deleteEntry(entry)}
      />

      <ProfileDialog
        open={profileOpen}
        profile={store.profile}
        firstRun={!store.profile}
        onClose={() => setProfileOpen(false)}
        onSave={saveProfile}
      />
    </AppShell>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   MEAL BLOCK
   ═══════════════════════════════════════════════════════════════════════════ */

interface MealBlockProps {
  row: MealRow;
  index: number;
  dayTotalKcal: number;
  onAdd: () => void;
  onEdit: (entry: DiaryEntry) => void;
  onDelete: (entry: DiaryEntry) => void;
  onStep: (entry: DiaryEntry, direction: 1 | -1) => void;
}

function MealBlock({ row, index, dayTotalKcal, onAdd, onEdit, onDelete, onStep }: MealBlockProps) {
  const share = sharePct(row.totals.kcal, dayTotalKcal);
  return (
    <section className={styles.mealPanel} aria-labelledby={`meal-${row.key}`}>
      <header className={styles.mealHeader}>
        <div className={styles.mealTitleWrap}>
          <span className={styles.mealIndex}>{String(index + 1).padStart(2, '0')}</span>
          <div>
            <h2 id={`meal-${row.key}`} className={styles.mealTitle}>{row.label}</h2>
            <span className={styles.mealMeta}>
              <IconClock /> {row.time} · {row.note} · {row.entries.length} {row.entries.length === 1 ? 'entry' : 'entries'}
            </span>
          </div>
        </div>
        <div className={styles.mealActions}>
          <div className={styles.mealSubtotal}>
            <strong>{fmt(row.totals.kcal)}</strong>
            <span>kcal · {share}%</span>
          </div>
          <button type="button" className={`btn-secondary ${styles.mealAddBtn}`} onClick={onAdd}>
            <IconPlus /> Add food
          </button>
        </div>
      </header>

      <div className={styles.mealSummaryRow}>
        <span>P {fmt(row.totals.protein, 1)} g</span>
        <span>C {fmt(row.totals.carbs, 1)} g</span>
        <span>F {fmt(row.totals.fat, 1)} g</span>
        <span>Fibre {fmt(row.totals.fibre, 1)} g</span>
        <span>Sodium {fmt(row.totals.sodium)} mg</span>
      </div>

      {row.entries.length === 0 ? (
        <div className={styles.mealEmpty}>
          <p>No foods logged in this block.</p>
          <button type="button" className={styles.inlineAdd} onClick={onAdd}>
            <IconPlus /> Add the first item
          </button>
        </div>
      ) : (
        <ul className={styles.entryList}>
          {row.entries.map(entry => {
            const nutrients = entryNutrients(entry);
            const amount = entryAmount(entry);
            return (
              <li key={entry.id} className={styles.entry}>
                <div className={styles.entryMain}>
                  <div className={styles.entryNameRow}>
                    <h3 className={styles.entryName}>{entry.name}</h3>
                    <SourceChip kind={entry.sourceKind} label={entry.sourceLabel} />
                  </div>
                  <p className={styles.entryServing}>
                    {fmtQty(entry.quantity)} {entry.unitLabel} · {fmt(amount)} {entry.baseUnit}
                    {entry.region ? ` · ${REGION_LABELS[entry.region]}` : ''}
                  </p>
                  <MacroLine nutrients={nutrients} />
                </div>

                <div className={styles.entryEnergy}>
                  <strong>{fmt(nutrients.kcal)}</strong>
                  <span>kcal</span>
                </div>

                <div className={styles.entryControls}>
                  <div className={styles.stepper} role="group" aria-label={`Adjust quantity for ${entry.name}`}>
                    <button
                      type="button"
                      onClick={() => onStep(entry, -1)}
                      aria-label={`Decrease ${entry.name} quantity`}
                    >
                      <IconMinus />
                    </button>
                    <span aria-live="polite">{fmtQty(entry.quantity)}</span>
                    <button
                      type="button"
                      onClick={() => onStep(entry, 1)}
                      aria-label={`Increase ${entry.name} quantity`}
                    >
                      <IconPlus />
                    </button>
                  </div>
                  <button type="button" className={styles.rowIconBtn} onClick={() => onEdit(entry)} aria-label={`Edit ${entry.name}`}>
                    <IconEdit />
                  </button>
                  <button type="button" className={styles.rowIconBtn} onClick={() => onDelete(entry)} aria-label={`Delete ${entry.name}`}>
                    <IconTrash />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
