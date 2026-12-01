'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BLOCK_CATEGORIES, CATEGORY_LABELS, RECURRENCE_LABELS, formatClockTime, isoAt,
  type BlockCategory, type BlockOccurrence, type BlockStatus, type LinkOption, type RecurrenceRule,
} from '../types';
import { IconAlert, IconX } from './Icons';
import styles from '../calendar.module.css';

export interface BlockModalDraft {
  title: string;
  date: string;
  start: string;
  end: string;
  category: BlockCategory;
  status: BlockStatus;
  linkValue: string;
  recurrence: RecurrenceRule;
}

interface BlockModalProps {
  mode: 'create' | 'edit';
  draft: BlockModalDraft;
  today: string;
  linkOptions: LinkOption[];
  occurrencesOnDate: BlockOccurrence[];
  editingId: string | null;
  saving: boolean;
  formError: string;
  onClose: () => void;
  onSave: (input: {
    title: string;
    start_time: string;
    end_time: string;
    category: BlockCategory;
    status: BlockStatus;
    linked_entity_type: BlockOccurrence['linked_entity_type'];
    linked_entity_id: string | null;
    recurrence_rule: RecurrenceRule;
  }) => void;
  onDelete: () => void;
}

export default function BlockModal({
  mode,
  draft,
  today,
  linkOptions,
  occurrencesOnDate,
  editingId,
  saving,
  formError,
  onClose,
  onSave,
  onDelete,
}: BlockModalProps) {
  const [title, setTitle] = useState(draft.title);
  const [date, setDate] = useState(draft.date);
  const [start, setStart] = useState(draft.start);
  const [end, setEnd] = useState(draft.end);
  const [category, setCategory] = useState<BlockCategory>(draft.category);
  const [status, setStatus] = useState<BlockStatus>(draft.status);
  const [linkValue, setLinkValue] = useState(draft.linkValue);
  const [recurrence, setRecurrence] = useState<RecurrenceRule>(draft.recurrence);
  const [error, setError] = useState('');
  const titleRef = useRef<HTMLInputElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const isFuture = date > today;

  useEffect(() => {
    const timer = window.setTimeout(() => titleRef.current?.focus(), 40);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const groups = useMemo(() => {
    const map = new Map<string, LinkOption[]>();
    for (const option of linkOptions) {
      const list = map.get(option.group) ?? [];
      list.push(option);
      map.set(option.group, list);
    }
    return [...map.entries()];
  }, [linkOptions]);

  const conflicts = useMemo(() => {
    if (!date || !start || !end) return [];
    const startIso = isoAt(date, start);
    const endIso = isoAt(date, end);
    const s = new Date(startIso).getTime();
    const e = new Date(endIso).getTime();
    if (!(e > s)) return [];
    return occurrencesOnDate.filter(block => {
      if (editingId && block.id === editingId) return false;
      const bs = new Date(block.start_time).getTime();
      const be = new Date(block.end_time).getTime();
      return s < be && bs < e;
    });
  }, [date, start, end, occurrencesOnDate, editingId]);

  function handleLink(value: string) {
    setLinkValue(value);
    if (!value) return;
    const option = linkOptions.find(item => item.value === value);
    if (!option) return;
    setCategory(option.category);
    if (!title.trim()) setTitle(option.title);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (cleanTitle.length < 2) {
      setError('Give the block a title (at least 2 characters).');
      return;
    }
    if (!date) {
      setError('Choose a date for the block.');
      return;
    }
    if (!start || !end) {
      setError('Set a start and end time.');
      return;
    }
    const startIso = isoAt(date, start);
    const endIso = isoAt(date, end);
    const duration = new Date(endIso).getTime() - new Date(startIso).getTime();
    if (duration <= 0) {
      setError('The end time must be after the start time.');
      return;
    }
    if (duration < 5 * 60 * 1000) {
      setError('Blocks must be at least 5 minutes long.');
      return;
    }

    const [linkType, linkId] = linkValue ? linkValue.split('|') : [null, null];
    setError('');
    onSave({
      title: cleanTitle,
      start_time: startIso,
      end_time: endIso,
      category,
      status: isFuture ? 'scheduled' : status,
      linked_entity_type: linkType as BlockOccurrence['linked_entity_type'],
      linked_entity_id: linkId && linkId !== '' ? linkId : null,
      recurrence_rule: recurrence,
    });
  }

  function onKeyDownTrap(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') return;
    const focusable = Array.from(
      panelRef.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [href]',
      ) ?? [],
    );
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

  return (
    <div
      className={styles.modalBackdrop}
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="block-modal-title"
        onKeyDown={onKeyDownTrap}
      >
        <header className={styles.modalHeader}>
          <div>
            <span className={styles.modalEyebrow}>{mode === 'edit' ? 'Edit time block' : 'New time block'}</span>
            <h2 id="block-modal-title" className={styles.modalTitle}>
              {mode === 'edit' ? 'Update the schedule' : 'Schedule a time block'}
            </h2>
          </div>
          <button type="button" className={styles.modalClose} onClick={onClose} aria-label="Close dialog">
            <IconX />
          </button>
        </header>

        <form className={styles.modalBody} onSubmit={handleSubmit}>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Title</span>
            <input
              ref={titleRef}
              type="text"
              value={title}
              onChange={event => setTitle(event.target.value)}
              placeholder="e.g. Deep focus: API design"
              maxLength={120}
            />
          </label>

          <div className={styles.fieldRow}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Date</span>
              <input type="date" value={date} onChange={event => setDate(event.target.value)} />
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Start</span>
              <input type="time" value={start} onChange={event => setStart(event.target.value)} step={300} />
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>End</span>
              <input type="time" value={end} onChange={event => setEnd(event.target.value)} step={300} />
            </label>
          </div>

          <div className={styles.fieldRow}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Category</span>
              <select value={category} onChange={event => setCategory(event.target.value as BlockCategory)}>
                {BLOCK_CATEGORIES.map(value => (
                  <option key={value} value={value}>{CATEGORY_LABELS[value]}</option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Status</span>
              <select
                value={isFuture ? 'scheduled' : status}
                onChange={event => setStatus(event.target.value as BlockStatus)}
                disabled={isFuture}
              >
                <option value="scheduled">Scheduled</option>
                <option value="completed">Completed</option>
                <option value="skipped">Skipped</option>
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Repeat</span>
              <select value={recurrence} onChange={event => setRecurrence(event.target.value as RecurrenceRule)}>
                {(Object.keys(RECURRENCE_LABELS) as RecurrenceRule[]).map(value => (
                  <option key={value || 'none'} value={value}>{RECURRENCE_LABELS[value]}</option>
                ))}
              </select>
            </label>
          </div>

          <label className={styles.field}>
            <span className={styles.fieldLabel}>
              Link to an existing record <span className={styles.fieldOptional}>(optional)</span>
            </span>
            <select value={linkValue} onChange={event => handleLink(event.target.value)}>
              <option value="">No linked record</option>
              {groups.map(([group, options]) => (
                <optgroup key={group} label={group}>
                  {options.map(option => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            <span className={styles.fieldHint}>
              Links point at the canonical task, habit, mission or workout. Nothing is copied or duplicated.
            </span>
          </label>

          {recurrence && (
            <p className={styles.fieldNote}>
              This block repeats. Saving updates the series from {date}; past occurrences are not moved.
            </p>
          )}

          {isFuture && (
            <p className={styles.fieldNote}>
              Future blocks are saved as scheduled. Completion unlocks once the date arrives.
            </p>
          )}

          {conflicts.length > 0 && (
            <div className={styles.conflictNotice} role="status">
              <IconAlert />
              <div>
                <strong>Overlaps {conflicts.length} {conflicts.length === 1 ? 'block' : 'blocks'}:</strong>{' '}
                {conflicts.map(block => `${block.title} (${formatClockTime(block.start_time)}–${formatClockTime(block.end_time)})`).join(', ')}.
                {' '}Nothing will be moved automatically — you will be asked to confirm.
              </div>
            </div>
          )}

          {(error || formError) && (
            <p className={styles.formError} role="alert">{error || formError}</p>
          )}

          <footer className={styles.modalFooter}>
            {mode === 'edit' ? (
              <button type="button" className={styles.modalDelete} onClick={onDelete} disabled={saving}>
                Delete block
              </button>
            ) : <span />}
            <div className={styles.modalActions}>
              <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? 'Saving…' : mode === 'edit' ? 'Save changes' : 'Schedule block'}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}
