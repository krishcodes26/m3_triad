'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CATEGORY_OPTIONS, EQUIPMENT_OPTIONS, EXERCISES, MUSCLE_GROUPS,
  categoryLabel, equipmentLabel, exerciseById, exerciseMeta, exerciseSubtitle, levelLabel,
  searchExercises, type Exercise, type ExerciseLevel, type MuscleGroupId,
} from '@/lib/workouts/catalog';
import {
  convertLoad, estimated1RM, formatDateShort, formatDuration,
  formatNumber, formatWeight, previousSetAt, routineStats, sessionTonnage, sessionXP,
  setVolume, workingSetCount,
} from './types';
import type {
  ExercisePR, Routine, RoutineExercise, SessionExercise, Unit, WorkoutSession, WorkoutSet,
} from './types';
import {
  IconArrow, IconBolt, IconCheck, IconChevron, IconClock, IconCompare, IconDumbbell,
  IconEdit, IconInfo, IconPlus, IconSearch, IconStack, IconSwap, IconTrash, IconTrophy, IconX,
} from './icons';
import styles from './page.module.css';

/* ════════════════════════════════════════════════════════════════════════
   DIALOG HELPERS
   ════════════════════════════════════════════════════════════════════════ */

export function trapTab(event: React.KeyboardEvent<HTMLElement>) {
  if (event.key !== 'Tab') return;
  const focusable = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [href]',
    ),
  ).filter(element => element.offsetParent !== null);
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
}

const modalStack: string[] = [];

function useDialogChrome(onClose: () => void, focusRef?: React.RefObject<HTMLElement>) {
  const onCloseRef = useRef(onClose);
  const dialogId = useRef(`dialog-${Math.random().toString(36).slice(2)}`);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const id = dialogId.current;
    modalStack.push(id);
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (modalStack[modalStack.length - 1] !== id) return;
      event.preventDefault();
      onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = setTimeout(() => focusRef?.current?.focus(), 30);
    return () => {
      window.removeEventListener('keydown', onKey);
      const index = modalStack.indexOf(id);
      if (index >= 0) modalStack.splice(index, 1);
      document.body.style.overflow = previousOverflow;
      clearTimeout(timer);
      previousFocus.current?.focus?.();
    };
  }, [focusRef]);
}

function parseNumeric(raw: string): number | null {
  if (raw.trim() === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function prLabel(pr: ExercisePR): string {
  if (pr.kind === 'weight') {
    return `+${formatWeight(pr.value - pr.previous)} ${pr.unit} load PR`;
  }
  return `e1RM +${formatNumber(pr.value - pr.previous, 1)} ${pr.unit} PR`;
}

/* ════════════════════════════════════════════════════════════════════════
   EXERCISE LIBRARY
   ════════════════════════════════════════════════════════════════════════ */

export type LibraryMode = 'browse' | 'session' | 'routine' | 'replace';

export interface LibraryTarget {
  mode: LibraryMode;
  rowId?: string;
  exerciseId?: string;
}

interface ExerciseLibraryProps {
  target: LibraryTarget;
  onClose: () => void;
  onPick: (exercise: Exercise) => void;
}

export function ExerciseLibraryModal({ target, onClose, onPick }: ExerciseLibraryProps) {
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState<MuscleGroupId | 'all'>('all');
  const [equipment, setEquipment] = useState<string>('all');
  const [category, setCategory] = useState<string>('all');
  const [level, setLevel] = useState<ExerciseLevel | 'all'>('all');
  const [expanded, setExpanded] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useDialogChrome(onClose, searchRef);

  const { results, total } = useMemo(
    () => searchExercises(query, { muscle, equipment, category, level }, 80),
    [query, muscle, equipment, category, level],
  );

  const actionLabel = target.mode === 'browse' ? 'Add' : target.mode === 'replace' ? 'Replace' : 'Add';
  const title = target.mode === 'browse'
    ? 'Exercise library'
    : target.mode === 'replace'
      ? 'Substitute exercise'
      : 'Add an exercise';

  const filtersActive = Boolean(query) || muscle !== 'all' || equipment !== 'all' || category !== 'all' || level !== 'all';

  return (
    <div
      className={`${styles.modalBackdrop} ${styles.modalBackdropTop}`}
      onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div
        className={`${styles.modal} ${styles.libraryModal}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="exercise-library-title"
        onKeyDown={trapTab}
      >
        <header className={styles.modalHeader}>
          <div>
            <span className={styles.modalEyebrow}>
              <IconDumbbell /> {EXERCISES.length} movements · imported catalog
            </span>
            <h2 id="exercise-library-title" className={styles.modalTitle}>{title}</h2>
          </div>
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close exercise library">
            <IconX />
          </button>
        </header>

        <div className={styles.librarySearchRow}>
          <label className={styles.searchField}>
            <IconSearch />
            <span className="visually-hidden">Search exercises</span>
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder={`Search ${EXERCISES.length} exercises — bench, squat, pulldown…`}
              autoComplete="off"
              aria-label="Search exercises"
            />
            {query && (
              <button type="button" className={styles.searchClear} onClick={() => setQuery('')} aria-label="Clear search">
                <IconX />
              </button>
            )}
          </label>
          <label className={styles.filterSelect}>
            <span>Equipment</span>
            <select value={equipment} onChange={event => setEquipment(event.target.value)} aria-label="Filter by equipment">
              <option value="all">All equipment</option>
              {EQUIPMENT_OPTIONS.map(option => (
                <option key={option} value={option}>{equipmentLabel({ equipment: option } as Exercise)}</option>
              ))}
            </select>
          </label>
        </div>

        <div className={styles.muscleChips} role="group" aria-label="Filter by muscle group">
          <button
            type="button"
            className={`${styles.muscleChip} ${muscle === 'all' ? styles.muscleChipActive : ''}`}
            onClick={() => setMuscle('all')}
            aria-pressed={muscle === 'all'}
          >
            All muscles
          </button>
          {MUSCLE_GROUPS.map(group => (
            <button
              key={group.id}
              type="button"
              className={`${styles.muscleChip} ${muscle === group.id ? styles.muscleChipActive : ''}`}
              onClick={() => setMuscle(group.id)}
              aria-pressed={muscle === group.id}
            >
              {group.short}
            </button>
          ))}
        </div>

        <div className={styles.libraryMeta}>
          <span>
            Showing <strong>{results.length}</strong> of <strong>{total}</strong>
            {filtersActive ? ' matching' : ' exercises'}
          </span>
          <div className={styles.libraryMetaFilters}>
            <label>
              <span className="visually-hidden">Category</span>
              <select value={category} onChange={event => setCategory(event.target.value)} aria-label="Filter by category">
                <option value="all">All categories</option>
                {CATEGORY_OPTIONS.map(option => (
                  <option key={option} value={option}>{categoryLabel(option)}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="visually-hidden">Experience level</span>
              <select value={level} onChange={event => setLevel(event.target.value as ExerciseLevel | 'all')} aria-label="Filter by experience level">
                <option value="all">All levels</option>
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="expert">Expert</option>
              </select>
            </label>
            {filtersActive && (
              <button
                type="button"
                className={styles.linkBtn}
                onClick={() => {
                  setQuery(''); setMuscle('all'); setEquipment('all'); setCategory('all'); setLevel('all');
                }}
              >
                Reset
              </button>
            )}
          </div>
        </div>

        <div className={styles.exerciseResults}>
          {results.length === 0 ? (
            <div className={styles.libraryEmpty}>
              <span className={styles.emptyIcon}><IconSearch /></span>
              <h3>No movement matches</h3>
              <p>Try a shorter search or clear the muscle, equipment and level filters.</p>
            </div>
          ) : results.map(exercise => {
            const isOpen = expanded === exercise.id;
            return (
              <div key={exercise.id} className={`${styles.exerciseResult} ${isOpen ? styles.exerciseResultOpen : ''}`}>
                <div className={styles.exerciseResultTop}>
                  <button
                    type="button"
                    className={styles.exerciseResultMain}
                    onClick={() => setExpanded(isOpen ? null : exercise.id)}
                    aria-expanded={isOpen}
                  >
                    <span className={styles.exerciseResultIcon}><IconDumbbell /></span>
                    <span className={styles.exerciseResultCopy}>
                      <strong>{exercise.name}</strong>
                      <span>{exerciseMeta(exercise)}</span>
                      <span className={styles.exerciseTagRow}>
                        <span className={styles.miniTag}>{categoryLabel(exercise.category)}</span>
                        <span className={styles.miniTagNeutral}>{levelLabel(exercise.level)}</span>
                        {exercise.mechanic && <span className={styles.miniTagNeutral}>{exercise.mechanic}</span>}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className={styles.addExerciseBtn}
                    onClick={() => onPick(exercise)}
                    disabled={target.mode === 'replace' && target.exerciseId === exercise.id}
                  >
                    <IconPlus /> {target.mode === 'replace' && target.exerciseId === exercise.id ? 'Current' : actionLabel}
                  </button>
                </div>
                {isOpen && (
                  <div className={styles.exerciseDetail}>
                    <div className={styles.exerciseDetailGrid}>
                      <div>
                        <span className={styles.detailLabel}>Primary</span>
                        <p>{exercise.primary.join(' · ') || '—'}</p>
                      </div>
                      <div>
                        <span className={styles.detailLabel}>Secondary</span>
                        <p>{exercise.secondary.join(' · ') || '—'}</p>
                      </div>
                      <div>
                        <span className={styles.detailLabel}>Equipment</span>
                        <p>{equipmentLabel(exercise)}</p>
                      </div>
                      <div>
                        <span className={styles.detailLabel}>Pattern</span>
                        <p>{exercise.force ? `${exercise.force} · ${exercise.mechanic ?? 'movement'}` : exercise.mechanic ?? '—'}</p>
                      </div>
                    </div>
                    {exercise.instructions.length > 0 && (
                      <ol className={styles.instructions}>
                        {exercise.instructions.map((step, index) => <li key={index}>{step}</li>)}
                      </ol>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <footer className={styles.modalFooter}>
          <span className={styles.modalFootNote}>
            <IconInfo /> Open exercise data · {EXERCISES.length} movements · public-domain catalog
          </span>
          <button type="button" className="btn-secondary" onClick={onClose}>Close</button>
        </footer>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════
   ROUTINE BUILDER
   ════════════════════════════════════════════════════════════════════════ */

export interface RoutineDraft {
  id: string | null;
  name: string;
  description: string;
  tag: string;
  ordering: number;
  created_at: string | null;
  exercises: RoutineExercise[];
}

interface RoutineBuilderProps {
  draft: RoutineDraft;
  editing: boolean;
  error: string;
  saving: boolean;
  onChange: (draft: RoutineDraft) => void;
  onClose: () => void;
  onSave: () => void;
  onAddExercise: () => void;
}

const TAGS = ['PRIMARY PUSH', 'PRIMARY PULL', 'LOWER DOMINANCE', 'POWER VELOCITY', 'FULL BODY', 'CUSTOM BLOCK'];

export function RoutineBuilderModal({
  draft, editing, error, saving, onChange, onClose, onSave, onAddExercise,
}: RoutineBuilderProps) {
  const nameRef = useRef<HTMLInputElement>(null);
  useDialogChrome(onClose, nameRef);

  const totalSets = draft.exercises.reduce((sum, row) => sum + row.target_sets, 0);
  const minutes = Math.round(draft.exercises.length * 3 + totalSets * 2.5);

  function updateExercise(index: number, patch: Partial<RoutineExercise>) {
    onChange({
      ...draft,
      exercises: draft.exercises.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row),
    });
  }

  function move(index: number, direction: -1 | 1) {
    const next = [...draft.exercises];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    onChange({ ...draft, exercises: next.map((row, order) => ({ ...row, ordering: order })) });
  }

  function remove(index: number) {
    onChange({
      ...draft,
      exercises: draft.exercises.filter((_, rowIndex) => rowIndex !== index)
        .map((row, order) => ({ ...row, ordering: order })),
    });
  }

  return (
    <div className={styles.modalBackdrop} onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div
        className={`${styles.modal} ${styles.routineModal}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="routine-builder-title"
        onKeyDown={trapTab}
      >
        <header className={styles.modalHeader}>
          <div>
            <span className={styles.modalEyebrow}>{editing ? 'Edit routine' : 'New routine'}</span>
            <h2 id="routine-builder-title" className={styles.modalTitle}>
              {editing ? 'Update the template' : 'Build a routine'}
            </h2>
          </div>
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close routine builder">
            <IconX />
          </button>
        </header>

        <div className={styles.routineForm}>
          <div className={styles.formRow}>
            <label className={styles.fieldWide}>
              <span>Routine name</span>
              <input
                ref={nameRef}
                type="text"
                value={draft.name}
                onChange={event => onChange({ ...draft, name: event.target.value })}
                placeholder="e.g. Push Day — Hypertrophy"
                maxLength={70}
                aria-label="Routine name"
              />
            </label>
            <label className={styles.field}>
              <span>Card tag</span>
              <select value={draft.tag} onChange={event => onChange({ ...draft, tag: event.target.value })} aria-label="Card tag">
                {TAGS.map(tag => <option key={tag} value={tag}>{tag}</option>)}
              </select>
            </label>
          </div>
          <label className={styles.fieldWide}>
            <span>Description <small>optional</small></span>
            <input
              type="text"
              value={draft.description}
              onChange={event => onChange({ ...draft, description: event.target.value })}
              placeholder="What this block trains and why"
              maxLength={140}
              aria-label="Routine description"
            />
          </label>

          <div className={styles.builderHeader}>
            <div>
              <span className={styles.detailLabel}>Exercises</span>
              <p className={styles.builderSummary}>
                {draft.exercises.length === 0
                  ? 'Add movements from the exercise library.'
                  : `${draft.exercises.length} ${draft.exercises.length === 1 ? 'exercise' : 'exercises'} · ${totalSets} sets · ~${minutes} min`}
              </p>
            </div>
            <button type="button" className="btn-secondary" onClick={onAddExercise}>
              <IconPlus /> Add exercise
            </button>
          </div>

          {draft.exercises.length === 0 ? (
            <button type="button" className={styles.builderEmpty} onClick={onAddExercise}>
              <IconSearch />
              <strong>Search the exercise library</strong>
              <span>876 movements with muscle groups, equipment and instructions.</span>
            </button>
          ) : (
            <ol className={styles.builderList}>
              {draft.exercises.map((row, index) => {
                const exercise = exerciseById(row.exercise_id);
                return (
                  <li key={row.id} className={styles.builderRow}>
                    <span className={styles.builderIndex}>{String(index + 1).padStart(2, '0')}</span>
                    <div className={styles.builderCopy}>
                      <strong>{exercise?.name ?? 'Unknown exercise'}</strong>
                      <span>{exercise ? exerciseMeta(exercise) : 'Not in the catalog'}</span>
                      <div className={styles.builderTargets}>
                        <label>
                          <span>Sets</span>
                          <input
                            type="number"
                            min={1}
                            max={10}
                            value={row.target_sets}
                            onChange={event => updateExercise(index, {
                              target_sets: Math.max(1, Math.min(10, parseNumeric(event.target.value) ?? 1)),
                            })}
                            aria-label={`${exercise?.name ?? 'Exercise'} target sets`}
                          />
                        </label>
                        <label>
                          <span>Reps</span>
                          <input
                            type="number"
                            min={1}
                            max={50}
                            value={row.target_reps_min}
                            onChange={event => updateExercise(index, {
                              target_reps_min: Math.max(1, Math.min(50, parseNumeric(event.target.value) ?? 1)),
                            })}
                            aria-label={`${exercise?.name ?? 'Exercise'} minimum reps`}
                          />
                        </label>
                        <span className={styles.rangeDash}>–</span>
                        <label>
                          <span className="visually-hidden">Maximum reps</span>
                          <input
                            type="number"
                            min={1}
                            max={50}
                            value={row.target_reps_max}
                            onChange={event => updateExercise(index, {
                              target_reps_max: Math.max(1, Math.min(50, parseNumeric(event.target.value) ?? 1)),
                            })}
                            aria-label={`${exercise?.name ?? 'Exercise'} maximum reps`}
                          />
                        </label>
                        <label className={styles.builderNote}>
                          <span>Notes</span>
                          <input
                            type="text"
                            value={row.notes ?? ''}
                            onChange={event => updateExercise(index, { notes: event.target.value || null })}
                            placeholder="Tempo, cue, rest…"
                          />
                        </label>
                      </div>
                    </div>
                    <div className={styles.builderActions}>
                      <button type="button" className={styles.iconBtn} onClick={() => move(index, -1)} disabled={index === 0} aria-label={`Move ${exercise?.name ?? 'exercise'} up`}>
                        <IconArrow dir="up" />
                      </button>
                      <button type="button" className={styles.iconBtn} onClick={() => move(index, 1)} disabled={index === draft.exercises.length - 1} aria-label={`Move ${exercise?.name ?? 'exercise'} down`}>
                        <IconArrow dir="down" />
                      </button>
                      <button type="button" className={styles.iconBtnDanger} onClick={() => remove(index)} aria-label={`Remove ${exercise?.name ?? 'exercise'}`}>
                        <IconTrash />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          {error && <p className={styles.formError} role="alert">{error}</p>}
        </div>

        <footer className={styles.modalFooter}>
          <span className={styles.modalFootNote}>
            <IconInfo /> Targets only prefill the first set of a new session.
          </span>
          <div className={styles.modalActions}>
            <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
            <button type="button" className="btn-primary" onClick={onSave} disabled={saving}>
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Create routine'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════
   ROUTINE PICKER
   ════════════════════════════════════════════════════════════════════════ */

interface RoutinePickerProps {
  routines: Routine[];
  onStart: (routine: Routine) => void;
  onCreate: () => void;
  onClose: () => void;
}

export function RoutinePickerModal({ routines, onStart, onCreate, onClose }: RoutinePickerProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useDialogChrome(onClose, closeRef);

  return (
    <div className={styles.modalBackdrop} onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div
        className={`${styles.modal} ${styles.pickerModal}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="routine-picker-title"
        onKeyDown={trapTab}
      >
        <header className={styles.modalHeader}>
          <div>
            <span className={styles.modalEyebrow}>Start from routine</span>
            <h2 id="routine-picker-title" className={styles.modalTitle}>Choose a template</h2>
          </div>
          <button ref={closeRef} type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close routine picker">
            <IconX />
          </button>
        </header>

        {routines.length === 0 ? (
          <div className={styles.libraryEmpty}>
            <span className={styles.emptyIcon}><IconStack /></span>
            <h3>No routines yet</h3>
            <p>Build a routine once, then start it in one tap whenever the session comes around.</p>
            <button type="button" className="btn-primary" onClick={onCreate}><IconPlus /> Create routine</button>
          </div>
        ) : (
          <ul className={styles.pickerList}>
            {routines.map(routine => {
              const stats = routineStats(routine);
              return (
                <li key={routine.id}>
                  <button type="button" className={styles.pickerRow} onClick={() => onStart(routine)}>
                    <span className={styles.pickerTag}>{routine.tag}</span>
                    <span className={styles.pickerCopy}>
                      <strong>{routine.name}</strong>
                      <span>{stats.exercises} {stats.exercises === 1 ? 'exercise' : 'exercises'} · {stats.sets} sets · ~{stats.minutes} min</span>
                    </span>
                    <span className={styles.pickerStart}>Start <IconChevron dir="right" /></span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <footer className={styles.modalFooter}>
          <span className={styles.modalFootNote}><IconInfo /> The first set of each movement is prefilled from your last session.</span>
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
        </footer>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════
   COMPARE
   ════════════════════════════════════════════════════════════════════════ */

interface CompareProps {
  exerciseId: string;
  history: WorkoutSession[];
  unit: Unit;
  onClose: () => void;
}

export function CompareModal({ exerciseId, history, unit, onClose }: CompareProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useDialogChrome(onClose, closeRef);
  const exercise = exerciseById(exerciseId);

  const rows = useMemo(() => {
    return history
      .filter(session => session.status === 'completed')
      .filter(session => session.exercises.some(row => row.exercise_id === exerciseId))
      .sort((a, b) => new Date(b.start_time).getTime() - new Date(a.start_time).getTime())
      .slice(0, 6)
      .map(session => {
        const row = session.exercises.find(exerciseRow => exerciseRow.exercise_id === exerciseId);
        const sets = row?.sets.filter(set => set.completed && set.set_type !== 'warmup') ?? [];
        const top = sets.reduce<WorkoutSet | null>((best, set) => {
          if (!best) return set;
          return estimated1RM(set.load, set.reps) > estimated1RM(best.load, best.reps) ? set : best;
        }, null);
        const rawVolume = sets.reduce((sum, set) => sum + setVolume(set), 0);
        const rawE1rm = top ? estimated1RM(top.load, top.reps) : 0;
        return {
          session,
          top,
          topLoad: top?.load != null ? convertLoad(top.load, top.unit, unit) : null,
          volume: convertLoad(rawVolume, session.unit, unit),
          e1rm: rawE1rm ? convertLoad(rawE1rm, session.unit, unit) : 0,
        };
      });
  }, [history, exerciseId, unit]);

  return (
    <div className={styles.modalBackdrop} onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div
        className={`${styles.modal} ${styles.compareModal}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="compare-title"
        onKeyDown={trapTab}
      >
        <header className={styles.modalHeader}>
          <div>
            <span className={styles.modalEyebrow}><IconCompare /> Previous performance</span>
            <h2 id="compare-title" className={styles.modalTitle}>{exercise?.name ?? 'Exercise'}</h2>
          </div>
          <button ref={closeRef} type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close comparison">
            <IconX />
          </button>
        </header>

        {rows.length === 0 ? (
          <div className={styles.libraryEmpty}>
            <span className={styles.emptyIcon}><IconCompare /></span>
            <h3>No comparison set</h3>
            <p>This is the first time this movement appears in your completed history.</p>
          </div>
        ) : (
          <div className={styles.compareTableWrap}>
            <table className={styles.compareTable}>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Session</th>
                  <th scope="col">Top set</th>
                  <th scope="col">Tonnage</th>
                  <th scope="col">e1RM</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ session, top, topLoad, volume, e1rm }) => (
                  <tr key={session.id}>
                    <td className={styles.compareDate}>{formatDateShort(session.start_time)}</td>
                    <td>{session.name}</td>
                    <td>{top ? `${formatWeight(topLoad)} × ${top.reps}` : '—'}</td>
                    <td>{formatNumber(volume)} {unit}</td>
                    <td>{e1rm ? `${formatNumber(e1rm, 1)} ${unit}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className={styles.compareFoot}>
              <IconInfo /> e1RM uses the Epley estimate: load × (1 + reps ÷ 30). It is a comparison aid, not a tested max.
            </p>
          </div>
        )}

        <footer className={styles.modalFooter}>
          <span className={styles.modalFootNote}><IconInfo /> Completed sessions only.</span>
          <button type="button" className="btn-secondary" onClick={onClose}>Close</button>
        </footer>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════
   FINISH SESSION
   ════════════════════════════════════════════════════════════════════════ */

interface FinishProps {
  session: WorkoutSession;
  prs: ExercisePR[];
  onClose: () => void;
  onFinish: () => void;
  saving: boolean;
}

export function FinishModal({ session, prs, onClose, onFinish, saving }: FinishProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useDialogChrome(onClose, closeRef);

  const completed = workingSetCount(session);
  const xp = sessionXP(session);
  const tonnage = sessionTonnage(session);
  const duration = Math.max(0, Math.floor((Date.now() - new Date(session.start_time).getTime()) / 1000));

  return (
    <div className={styles.modalBackdrop} onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div
        className={`${styles.modal} ${styles.finishModal}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="finish-title"
        onKeyDown={trapTab}
      >
        <header className={styles.modalHeader}>
          <div>
            <span className={styles.modalEyebrow}>Finish session</span>
            <h2 id="finish-title" className={styles.modalTitle}>Bank the work</h2>
          </div>
          <button ref={closeRef} type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close finish dialog">
            <IconX />
          </button>
        </header>

        <p className={styles.finishIntro}>
          <strong>{session.name}</strong> will be written to your history with {completed} completed working
          {completed === 1 ? ' set' : ' sets'}. Individual sets stay auditable.
        </p>

        <div className={styles.finishStats}>
          <div><span>Elapsed</span><strong>{formatDuration(duration)}</strong></div>
          <div><span>Tonnage</span><strong>{formatNumber(tonnage)} <small>{session.unit}</small></strong></div>
          <div><span>Working sets</span><strong>{completed}</strong></div>
          <div><span>Muscle XP</span><strong className={styles.finishXp}>+{xp}</strong></div>
        </div>

        <div className={styles.finishPrs}>
          <span className={styles.detailLabel}><IconTrophy /> Personal records detected</span>
          {prs.length === 0 ? (
            <p className={styles.finishNoPr}>No previous record beaten this session. The log still counts toward volume and XP.</p>
          ) : (
            <ul>
              {prs.map(pr => (
                <li key={`${pr.exercise_id}-${pr.kind}`}>
                  <span>{exerciseById(pr.exercise_id)?.name ?? 'Exercise'}</span>
                  <strong>{prLabel(pr)}</strong>
                </li>
              ))}
            </ul>
          )}
        </div>

        {prs.length > 0 && (
          <p className={styles.finishNote}>
            <IconInfo /> PRs compare your completed estimated 1RM against all earlier completed sessions. They are recalculated from records.
          </p>
        )}

        <footer className={styles.modalFooter}>
          <span className={styles.modalFootNote}><IconInfo /> Finishing clears the rest timer and unlocks a new session.</span>
          <div className={styles.modalActions}>
            <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>Keep training</button>
            <button type="button" className={styles.finishBtn} onClick={onFinish} disabled={saving}>
              {saving ? 'Saving…' : `Finish & claim +${xp} XP`}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════
   EXERCISE LOG CARD
   ════════════════════════════════════════════════════════════════════════ */

interface ExerciseCardProps {
  row: SessionExercise;
  index: number;
  active: boolean;
  unit: Unit;
  history: WorkoutSession[];
  startedAt: string;
  pr: ExercisePR | null;
  onFocus: () => void;
  onUpdateSet: (setId: string, patch: Partial<WorkoutSet>) => void;
  onToggleSet: (setId: string) => void;
  onAddSet: () => void;
  onRemoveSet: (setId: string) => void;
  onRemoveExercise: () => void;
  onCompare: () => void;
  onSubstitute: () => void;
}

export function ExerciseLogCard({
  row, index, active, unit, history, startedAt, pr,
  onFocus, onUpdateSet, onToggleSet, onAddSet, onRemoveSet, onRemoveExercise, onCompare, onSubstitute,
}: ExerciseCardProps) {
  const exercise = exerciseById(row.exercise_id);
  const volume = row.sets.reduce((sum, set) => sum + setVolume(set), 0);
  const previous = previousSetAt(row.exercise_id, 0, history, startedAt);
  const nextSetId = row.sets.find(set => !set.completed)?.id ?? null;

  return (
    <article
      className={`${styles.exerciseCard} ${active ? styles.exerciseCardActive : ''}`}
      onClick={onFocus}
    >
      <header className={styles.exerciseCardHeader}>
        <span className={`${styles.exerciseNumber} ${active ? styles.exerciseNumberActive : ''}`}>
          {String(index + 1).padStart(2, '0')}
        </span>
        <div className={styles.exerciseCardCopy}>
          <div className={styles.exerciseNameRow}>
            <h3 className={styles.exerciseName}>{exercise?.name ?? 'Unknown exercise'}</h3>
            {pr && (
              <span className={styles.prChip}><IconBolt /> {prLabel(pr)}</span>
            )}
            {active && <span className={styles.activeChip}>Active exercise</span>}
          </div>
          <p className={styles.exerciseSubtitle}>
            {exercise ? exerciseSubtitle(exercise) : 'Not in the catalog'}
            {previous && <span className={styles.prevHint}> · prev {formatDateShort(previous.date)}</span>}
          </p>
        </div>
        <div className={styles.exerciseCardActions} onClick={event => event.stopPropagation()}>
          <button type="button" className={styles.toolBtn} onClick={onCompare}><IconCompare /> Compare</button>
          <button type="button" className={styles.toolBtn} onClick={onSubstitute}><IconSwap /> Substitute</button>
          <button type="button" className={styles.toolBtnDanger} onClick={onRemoveExercise} aria-label={`Remove ${exercise?.name ?? 'exercise'}`}>
            <IconTrash />
          </button>
        </div>
      </header>

      <div className={styles.setTableWrap}>
        <table className={styles.setTable}>
          <thead>
            <tr>
              <th scope="col">Set</th>
              <th scope="col">Target</th>
              <th scope="col">Previous</th>
              <th scope="col">Weight ({unit})</th>
              <th scope="col">Reps</th>
              <th scope="col">RPE / notes</th>
              <th scope="col">Status</th>
              <th scope="col"><span className="visually-hidden">Remove set</span></th>
            </tr>
          </thead>
          <tbody>
            {row.sets.map((set, setIndex) => {
              const prev = previousSetAt(row.exercise_id, setIndex, history, startedAt);
              const prevLoad = prev?.load != null ? convertLoad(prev.load, prev.unit, unit) : null;
              return (
                <tr
                  key={set.id}
                  className={`${set.completed ? styles.setRowDone : styles.setRow} ${active && set.id === nextSetId ? styles.setRowNext : ''}`}
                >
                  <td className={styles.setIndexCell}>
                    <span className={styles.setIndex}>{String(set.set_number).padStart(2, '0')}</span>
                  </td>
                  <td className={styles.targetCell}>
                    <strong>{row.target_reps_min}–{row.target_reps_max} reps</strong>
                    <span className={styles.cellHint}>target</span>
                  </td>
                  <td className={styles.prevCell} data-label="Previous">
                    {prev ? (
                      <>
                        <strong>{formatWeight(prevLoad)} {unit}</strong>
                        <span className={styles.cellHint}>
                          {prev.reps != null ? `× ${prev.reps} reps` : 'previous'}
                        </span>
                      </>
                    ) : (
                      <span className={styles.cellHint}>—</span>
                    )}
                  </td>
                  <td data-label="Weight">
                    <label className={styles.weightField}>
                      <span className="visually-hidden">Set {set.set_number} weight in {unit}</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step={unit === 'kg' ? 0.5 : 1}
                        value={set.load ?? ''}
                        placeholder="—"
                        onChange={event => {
                          const value = parseNumeric(event.target.value);
                          onUpdateSet(set.id, { load: value == null ? null : Math.max(0, value) });
                        }}
                        onClick={event => event.stopPropagation()}
                        aria-label={`Set ${set.set_number} weight in ${unit}`}
                      />
                      <span>{unit}</span>
                    </label>
                  </td>
                  <td data-label="Reps">
                    <label className={styles.repsField}>
                      <span className="visually-hidden">Set {set.set_number} reps</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        step={1}
                        value={set.reps ?? ''}
                        placeholder="—"
                        onChange={event => {
                          const value = parseNumeric(event.target.value);
                          onUpdateSet(set.id, { reps: value == null ? null : Math.max(0, Math.round(value)) });
                        }}
                        onClick={event => event.stopPropagation()}
                        aria-label={`Set ${set.set_number} reps`}
                      />
                    </label>
                  </td>
                  <td data-label="RPE / notes">
                    <input
                      type="text"
                      className={styles.noteField}
                      value={set.note ?? ''}
                      placeholder={set.id === nextSetId ? 'e.g. RPE 8.5 — solid lockout' : ''}
                      onChange={event => onUpdateSet(set.id, { note: event.target.value || null })}
                      onClick={event => event.stopPropagation()}
                      aria-label={`Set ${set.set_number} RPE or note`}
                    />
                  </td>
                  <td data-label="Status">
                    <button
                      type="button"
                      className={`${styles.statusBtn} ${set.completed ? styles.statusDone : styles.statusLog}`}
                      onClick={event => { event.stopPropagation(); onToggleSet(set.id); }}
                      aria-pressed={set.completed}
                      aria-label={`${set.completed ? 'Mark set incomplete' : 'Log set'} ${set.set_number}`}
                    >
                      {set.completed ? <><IconCheck /> Done</> : 'Log set'}
                    </button>
                  </td>
                  <td>
                    <button
                      type="button"
                      className={styles.rowDelete}
                      onClick={event => { event.stopPropagation(); onRemoveSet(set.id); }}
                      aria-label={`Remove set ${set.set_number}`}
                    >
                      <IconX />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <footer className={styles.exerciseFooter}>
        <button type="button" className={styles.addSetBtn} onClick={event => { event.stopPropagation(); onAddSet(); }}>
          <IconPlus /> Add set
        </button>
        <span className={styles.exerciseVolume}>
          Volume: <strong>{formatNumber(volume)} {unit}</strong>
        </span>
      </footer>
    </article>
  );
}

/* ════════════════════════════════════════════════════════════════════════
   SMALL EXPORTS USED BY THE PAGE
   ════════════════════════════════════════════════════════════════════════ */

export function RoutineCard({
  routine, onStart, onEdit, onDelete,
}: {
  routine: Routine;
  onStart: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const stats = routineStats(routine);
  return (
    <article className={styles.routineCard}>
      <div className={styles.routineCardTop}>
        <span className={styles.routineTag}>{routine.tag}</span>
        <span className={styles.routineTime}><IconClock /> ~{stats.minutes} min</span>
      </div>
      <h3 className={styles.routineName}>{routine.name}</h3>
      <p className={styles.routineDescription}>{routine.description || 'No description yet.'}</p>
      <div className={styles.routineStats}>
        <span><strong>{stats.exercises}</strong> {stats.exercises === 1 ? 'exercise' : 'exercises'}</span>
        <span><strong>{stats.sets}</strong> sets</span>
        <span><strong>{stats.groups.length}</strong> groups</span>
      </div>
      <div className={styles.routineCardFoot}>
        <button type="button" className={styles.startRoutineBtn} onClick={onStart}>
          <IconChevron dir="right" /> Start routine
        </button>
        <button type="button" className={styles.iconBtn} onClick={onEdit} aria-label={`Edit ${routine.name}`}>
          <IconEdit />
        </button>
        <button type="button" className={styles.iconBtnDanger} onClick={onDelete} aria-label={`Delete ${routine.name}`}>
          <IconTrash />
        </button>
      </div>
    </article>
  );
}
