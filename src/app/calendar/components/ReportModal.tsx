'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildModel, endOfMonth, endOfWeek, hitRate, startOfMonth, startOfWeek,
  type CalendarData,
} from '../types';
import {
  buildReportMarkdown, downloadText, reportRange, type ReportType,
} from '../report';
import { IconCopy, IconDownload, IconX } from './Icons';
import styles from '../calendar.module.css';

interface ReportModalProps {
  data: CalendarData;
  initialType: ReportType;
  date: string;
  onClose: () => void;
  onDone: (message: string) => void;
}

const TYPES: Array<{ value: ReportType; label: string; hint: string }> = [
  { value: 'day', label: 'Day', hint: 'Selected day' },
  { value: 'week', label: 'Week', hint: 'Mon – Sun' },
  { value: 'month', label: 'Month', hint: 'Calendar month' },
];

export default function ReportModal({ data, initialType, date, onClose, onDone }: ReportModalProps) {
  const [type, setType] = useState<ReportType>(initialType);
  const [includeReflections, setIncludeReflections] = useState(true);
  const [copied, setCopied] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => closeRef.current?.focus(), 40);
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

  const range = useMemo(
    () => reportRange(type, date, { startOfWeek, endOfWeek, startOfMonth, endOfMonth }),
    [type, date],
  );

  const model = useMemo(
    () => buildModel(data, range.start, range.end),
    [data, range.start, range.end],
  );

  const report = useMemo(
    () => buildReportMarkdown(model, range, { includeReflections }),
    [model, range, includeReflections],
  );

  const summary = useMemo(() => {
    const xp = model.ledger.reduce((sum, entry) => sum + entry.amount, 0);
    let logs = 0;
    let hit = 0;
    let total = 0;
    for (const occurrence of model.occurrences) {
      if (occurrence.status === 'completed') logs += 1;
    }
    for (const entry of model.ledger) {
      if (entry.source_type === 'task' || entry.source_type === 'workout') logs += 1;
    }
    for (const checkIn of data.checkIns) {
      if (checkIn.status !== 'completed') continue;
      if (checkIn.scheduled_date >= range.start && checkIn.scheduled_date <= range.end) logs += 1;
    }
    for (const reflection of data.reflections) {
      if (reflection.reflection_date >= range.start && reflection.reflection_date <= range.end) logs += 1;
    }
    for (const occurrence of model.occurrences) {
      if (occurrence.linked_entity_type === 'habit' && occurrence.linked_entity_id) continue;
      total += 1;
      if (occurrence.status === 'completed') hit += 1;
    }
    return { xp, logs, rate: hitRate({ commitmentsHit: hit, commitmentsTotal: total }) };
  }, [model, data, range.start, range.end]);

  function download() {
    downloadText(range.filename, report);
    onDone(`${TYPES.find(item => item.value === type)?.label} report downloaded.`);
    onClose();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      onDone('Could not copy — use download instead.');
    }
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
        className={`${styles.modal} ${styles.reportModal}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-modal-title"
        onKeyDown={onKeyDownTrap}
      >
        <header className={styles.modalHeader}>
          <div>
            <span className={styles.modalEyebrow}>Export a report</span>
            <h2 id="report-modal-title" className={styles.modalTitle}>Download your record</h2>
          </div>
          <button ref={closeRef} type="button" className={styles.modalClose} onClick={onClose} aria-label="Close dialog">
            <IconX />
          </button>
        </header>

        <div className={styles.modalBody}>
          <div className={styles.reportTypes} role="group" aria-label="Report range">
            {TYPES.map(item => (
              <button
                key={item.value}
                type="button"
                className={`${styles.reportType} ${type === item.value ? styles.reportTypeActive : ''}`}
                onClick={() => setType(item.value)}
                aria-pressed={type === item.value}
              >
                <strong>{item.label}</strong>
                <span>{item.hint}</span>
              </button>
            ))}
          </div>

          <div className={styles.reportRange}>
            <span className={styles.fieldLabel}>Range</span>
            <strong>{range.label}</strong>
          </div>

          <dl className={styles.reportSummary}>
            <div>
              <dt>XP</dt>
              <dd>{summary.xp > 0 ? `+${summary.xp}` : summary.xp}</dd>
            </div>
            <div>
              <dt>Logs</dt>
              <dd>{summary.logs}</dd>
            </div>
            <div>
              <dt>Commitments</dt>
              <dd>{summary.rate == null ? '—' : `${summary.rate}%`}</dd>
            </div>
          </dl>

          <label className={styles.checkboxField}>
            <input
              type="checkbox"
              checked={includeReflections}
              onChange={event => setIncludeReflections(event.target.checked)}
            />
            <span>
              Include private daily reflections
              <span className={styles.fieldHint}>
                Reflections are yours. Include them only if you want them in this file.
              </span>
            </span>
          </label>

          <div className={styles.reportPreview}>
            <div className={styles.reportPreviewHead}>
              <span className={styles.fieldLabel}>Preview</span>
              <span className={styles.fieldHint}>Markdown · built on this device</span>
            </div>
            <pre>{report}</pre>
          </div>

          <p className={styles.privacyNote}>
            Reports are generated locally from dated records. Nothing is uploaded, emailed or shared.
          </p>

          <footer className={styles.modalFooter}>
            <span />
            <div className={styles.modalActions}>
              <button type="button" className="btn-secondary" onClick={() => void copy()}>
                <IconCopy /> {copied ? 'Copied' : 'Copy'}
              </button>
              <button type="button" className="btn-primary" onClick={download}>
                <IconDownload /> Download .md
              </button>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
