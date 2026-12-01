'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MONTH_LABELS, WEEKDAY_LABELS, addDaysKey, daysBetween, endOfWeek, formatDateShort, formatDayMonth,
  startOfWeek, todayKey, weekdayIndex, type DayActivity,
} from '../types';
import styles from '../calendar.module.css';

interface HeatmapProps {
  year: number;
  activity: Map<string, DayActivity>;
  selectedDate: string;
  xpOnSelected: number;
  onSelect: (key: string) => void;
}

const LEVELS = 3;
const MIN_WEEKS = 52;

function intensityLevel(count: number): number {
  if (count <= 0) return 0;
  if (count <= 2) return 1;
  if (count <= 5) return 2;
  return LEVELS;
}

export default function Heatmap({ year, activity, selectedDate, xpOnSelected, onSelect }: HeatmapProps) {
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const gridStart = startOfWeek(yearStart);
  const gridEnd = endOfWeek(yearEnd);
  const days = useMemo(() => daysBetween(gridStart, gridEnd), [gridStart, gridEnd]);
  const weeks = Math.max(MIN_WEEKS, Math.ceil(days.length / 7));
  const [focusKey, setFocusKey] = useState(selectedDate);
  const gridRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setFocusKey(selectedDate);
  }, [selectedDate]);

  const monthCols = useMemo(() => {
    return MONTH_LABELS.map((label, index) => {
      const first = `${year}-${String(index + 1).padStart(2, '0')}-01`;
      const col = Math.floor(daysBetween(gridStart, first).length / 7) - 1;
      return { label, col: Math.max(0, col), index };
    });
  }, [days, gridStart, year]);

  const totalDays = daysBetween(yearStart, yearEnd).length;
  const activeDays = days.filter(key => key.startsWith(`${year}-`) && (activity.get(key)?.count ?? 0) > 0).length;
  const today = todayKey();
  const selectedMonth = Number(selectedDate.slice(5, 7)) - 1;

  function moveFocus(from: string, delta: number) {
    let next = addDaysKey(from, delta);
    if (next < yearStart) next = yearStart;
    if (next > yearEnd) next = yearEnd;
    setFocusKey(next);
    const node = gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`);
    node?.focus();
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, key: string) {
    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        moveFocus(key, -7);
        break;
      case 'ArrowRight':
        event.preventDefault();
        moveFocus(key, 7);
        break;
      case 'ArrowUp':
        event.preventDefault();
        moveFocus(key, -1);
        break;
      case 'ArrowDown':
        event.preventDefault();
        moveFocus(key, 1);
        break;
      case 'Home':
        event.preventDefault();
        moveFocus(key, -weekdayIndex(key));
        break;
      case 'End':
        event.preventDefault();
        moveFocus(key, 6 - weekdayIndex(key));
        break;
      case 'PageUp':
        event.preventDefault();
        moveFocus(key, -28);
        break;
      case 'PageDown':
        event.preventDefault();
        moveFocus(key, 28);
        break;
      default:
    }
  }

  return (
    <div className={styles.heatWrap}>
      <div
        className={styles.heatBody}
        role="grid"
        aria-label={`${year} annual activity matrix, one cell per day`}
        ref={gridRef}
      >
        <div className={styles.heatWeekdays} aria-hidden="true">
          {WEEKDAY_LABELS.map((label, index) => (
            <span key={`${label}-${index}`}>{label}</span>
          ))}
        </div>

        <div className={styles.heatMain}>
          <div
            className={styles.heatMonths}
            style={{ gridTemplateColumns: `repeat(${weeks}, 13px)` }}
            aria-hidden="true"
          >
            {monthCols.map(month => (
              <span
                key={month.label}
                className={`${styles.heatMonth} ${month.index === selectedMonth ? styles.heatMonthActive : ''}`}
                style={{ gridColumnStart: Math.min(weeks, month.col + 1) }}
              >
                {month.label}
              </span>
            ))}
          </div>

          <div
            className={styles.heatGrid}
            style={{ gridTemplateColumns: `repeat(${weeks}, 13px)` }}
            role="rowgroup"
          >
            {days.map(key => {
              const inYear = key.startsWith(`${year}-`);
              if (!inYear) {
                return <span key={key} className={`${styles.heatCell} ${styles.heatCellBlank}`} aria-hidden="true" />;
              }
              const count = activity.get(key)?.count ?? 0;
              const xp = activity.get(key)?.xp ?? 0;
              const level = intensityLevel(count);
              const isSelected = key === selectedDate;
              const isToday = key === today;
              const label = `${formatDateShort(key)} — ${count} ${count === 1 ? 'record' : 'records'}, ${xp} XP${isToday ? ', today' : ''}`;
              return (
                <button
                  key={key}
                  type="button"
                  data-day={key}
                  className={`${styles.heatCell} ${styles[`heatLevel${level}`]} ${isSelected ? styles.heatSelected : ''} ${isToday ? styles.heatToday : ''}`}
                  aria-label={label}
                  aria-current={isSelected ? 'date' : undefined}
                  title={label}
                  tabIndex={key === focusKey ? 0 : -1}
                  onClick={() => onSelect(key)}
                  onFocus={() => setFocusKey(key)}
                  onKeyDown={event => onKeyDown(event, key)}
                />
              );
            })}
          </div>
        </div>
      </div>

      <div className={styles.heatFoot}>
        <div className={styles.heatLegend} aria-label="Heatmap legend">
          <span className={styles.heatLegendLabel}>Less intensity</span>
          <span className={`${styles.heatSwatch} ${styles.heatLevel0}`} aria-hidden="true" />
          <span className={`${styles.heatSwatch} ${styles.heatLevel1}`} aria-hidden="true" />
          <span className={`${styles.heatSwatch} ${styles.heatLevel2}`} aria-hidden="true" />
          <span className={`${styles.heatSwatch} ${styles.heatLevel3}`} aria-hidden="true" />
          <span className={styles.heatLegendLabel}>More intensity</span>
          <span className={styles.heatLegendNote}>
            Cell = dated records logged that day (time blocks, completed check-ins, tasks, workouts, reflections).
          </span>
        </div>
        <div className={styles.heatSummary}>
          <span className={styles.heatSelectedWord} aria-hidden="true">◉</span>
          <strong>{formatDayMonth(selectedDate)}</strong>
          <span>·</span>
          <span>{activeDays} / {totalDays} active days ({totalDays ? Math.round((activeDays / totalDays) * 100) : 0}%)</span>
          <span>·</span>
          <span>+{xpOnSelected} XP selected</span>
        </div>
      </div>
    </div>
  );
}
