'use client';

import type { Habit, CheckInMap, Vector } from '@/app/habits/types';
import { checkInFor, completionValue, isComplete, targetFor } from '@/app/habits/types';
import {
  CATEGORY_LABELS, PLANNER_FILTERS, blockMatchesPlannerFilter, formatClockTime, formatDateShort,
  formatDayMonth, formatDurationMinutes, formatTimeRange, localTimeZone, minutesFromMidnight,
  utcOffsetLabel, visualStatus,
  type BlockOccurrence, type DayStats, type PlannerFilter,
} from '../types';
import { IconCalendarCheck, IconChevron, IconClock, IconDownload, IconInfo, IconPlus, IconReport } from './Icons';
import styles from '../calendar.module.css';

interface PlannerProps {
  date: string;
  today: string;
  stats: DayStats;
  checkIns: CheckInMap;
  now: Date;
  vectorFilter: 'all' | Vector;
  categoryFilter: Set<PlannerFilter>;
  onSelectDate: (key: string) => void;
  onToday: () => void;
  onCreate: () => void;
  onEdit: (block: BlockOccurrence) => void;
  onToggleBlock: (block: BlockOccurrence) => void;
  onToggleHabit: (habit: Habit) => void;
  onExportIcs: () => void;
  onWeekReport: () => void;
  linkedLabel: (block: BlockOccurrence) => string | null;
  blockXp: (block: BlockOccurrence) => number | null;
  workoutPrs: Map<string, number>;
  busy: string | null;
}

const HOUR_PX = 52;
const HOURS_FALLBACK: [number, number] = [6, 22];

function categoryClass(category: BlockOccurrence['category']): string {
  switch (category) {
    case 'focus': return styles.catFocus;
    case 'workout': return styles.catWorkout;
    case 'nutrition': return styles.catNutrition;
    case 'money': return styles.catMoney;
    case 'recovery': return styles.catRecovery;
    default: return styles.catAdmin;
  }
}

function vectorClass(vector: Vector | null): string {
  if (vector === 'mind') return styles.vecMind;
  if (vector === 'muscle') return styles.vecMuscle;
  if (vector === 'money') return styles.vecMoney;
  return styles.vecNeutral;
}

function BlockCard({
  block,
  now,
  linked,
  xp,
  prs,
  conflict,
  busy,
  readOnly,
  onEdit,
  onToggle,
  compact,
}: {
  block: BlockOccurrence;
  now: Date;
  linked: string | null;
  xp: number | null;
  prs: number;
  conflict: boolean;
  busy: boolean;
  readOnly: boolean;
  onEdit: () => void;
  onToggle: () => void;
  compact?: boolean;
}) {
  const status = visualStatus(block, now);
  const duration = Math.max(0, (new Date(block.end_time).getTime() - new Date(block.start_time).getTime()) / 60000);
  const vector = block.category === 'focus' ? 'mind' : block.category === 'money' ? 'money' : block.category === 'admin' ? null : 'muscle';
  const category = CATEGORY_LABELS[block.category];

  return (
    <div
      className={[
        styles.blockCard,
        categoryClass(block.category),
        styles[`blockStatus_${status}`],
        conflict ? styles.blockConflict : '',
        compact ? styles.blockCardCompact : '',
      ].join(' ')}
    >
      <button
        type="button"
        className={styles.blockOpen}
        onClick={onEdit}
        aria-label={`${block.title}, ${formatTimeRange(block.start_time, block.end_time)}. Edit time block.`}
      >
        <span className={styles.blockTags}>
          <span className={`${styles.vectorTag} ${vectorClass(vector)}`}>
            {vector ? `${vector.toUpperCase()} VECTOR` : category.toUpperCase()}
          </span>
          {block.linked_entity_type === 'task' && <span className={styles.linkTag}>MISSION TASK</span>}
          {block.linked_entity_type === 'habit' && <span className={styles.linkTag}>HABIT</span>}
          {block.linked_entity_type === 'workout' && <span className={styles.linkTag}>WORKOUT</span>}
          {block.linked_entity_type === 'mission' && <span className={styles.linkTag}>MISSION</span>}
          {prs > 0 && <span className={styles.prTag}>{prs} PR LOGGED</span>}
          {conflict && <span className={styles.overlapTag}>OVERLAPS</span>}
          {status === 'overdue' && <span className={styles.overdueTag}>OVERDUE</span>}
          {block.recurrence_rule && (
            <span className={styles.repeatTag} title="Repeating block">
              ⟳ {block.recurrence_rule}
            </span>
          )}
        </span>
        <span className={styles.blockTitle}>{block.title}</span>
        <span className={styles.blockMeta}>
          <span>{formatTimeRange(block.start_time, block.end_time)}</span>
          <span aria-hidden="true">·</span>
          <span>{formatDurationMinutes(duration)}</span>
          {linked && (
            <>
              <span aria-hidden="true">·</span>
              <span className={styles.blockLinked}>{linked}</span>
            </>
          )}
          {block.local && <span className={styles.localTag}>Local</span>}
        </span>
      </button>

      <span className={styles.blockSide}>
        {xp != null && xp > 0 && <span className={styles.xpTag}>+{xp} XP</span>}
        <button
          type="button"
          className={`${styles.blockStatusBtn} ${status === 'completed' ? styles.blockStatusDone : ''} ${status === 'skipped' ? styles.blockStatusSkipped : ''}`}
          onClick={onToggle}
          disabled={readOnly || busy || Boolean(block.recurrence_rule)}
          aria-label={
            status === 'completed'
              ? `Mark ${block.title} as not completed`
              : `Mark ${block.title} as completed`
          }
          title={block.recurrence_rule ? 'Repeating blocks are edited from the block dialog' : undefined}
        >
          {busy ? '…' : status === 'completed' ? '✓' : status === 'skipped' ? '✕' : ''}
        </button>
      </span>
    </div>
  );
}

export default function Planner({
  date,
  today,
  stats,
  checkIns,
  now,
  vectorFilter,
  categoryFilter,
  onSelectDate,
  onToday,
  onCreate,
  onEdit,
  onToggleBlock,
  onToggleHabit,
  onExportIcs,
  onWeekReport,
  linkedLabel,
  blockXp,
  workoutPrs,
  busy,
}: PlannerProps) {
  const isFuture = date > today;

  const visibleBlocks = stats.blocks.filter(block => {
    if (vectorFilter !== 'all') {
      const vector = block.category === 'focus' ? 'mind' : block.category === 'money' ? 'money' : block.category === 'admin' ? null : 'muscle';
      if (vector !== vectorFilter) return false;
    }
    if (categoryFilter.size > 0) {
      return [...categoryFilter].some(filter => blockMatchesPlannerFilter(block, filter));
    }
    return true;
  });

  const allStart = stats.blocks.reduce((min, block) => {
    const minutes = minutesFromMidnight(new Date(block.start_time));
    return Math.min(min, minutes);
  }, HOURS_FALLBACK[0] * 60);
  const allEnd = stats.blocks.reduce((max, block) => {
    const minutes = minutesFromMidnight(new Date(block.end_time));
    return Math.max(max, minutes);
  }, HOURS_FALLBACK[1] * 60);

  const startHour = Math.max(0, Math.min(HOURS_FALLBACK[0], Math.floor(allStart / 60)));
  const endHour = Math.min(24, Math.max(HOURS_FALLBACK[1], Math.ceil(allEnd / 60)));
  const gridMinutes = (endHour - startHour) * 60;
  const gridHeight = (gridMinutes / 60) * HOUR_PX;
  const hourMarks = Array.from({ length: endHour - startHour + 1 }, (_, index) => startHour + index);

  const nowMinutes = minutesFromMidnight(now);
  const showNow = date === today && nowMinutes >= startHour * 60 && nowMinutes <= endHour * 60;
  const nowTop = ((nowMinutes - startHour * 60) / 60) * HOUR_PX;

  // Effective duration totals from the unfiltered day.
  const minutesByVector: Record<Vector, number> = { mind: 0, muscle: 0, money: 0 };
  let restMinutes = 0;
  let adminMinutes = 0;
  for (const block of stats.blocks) {
    const minutes = Math.max(0, (new Date(block.end_time).getTime() - new Date(block.start_time).getTime()) / 60000);
    if (block.category === 'focus') minutesByVector.mind += minutes;
    else if (block.category === 'money') minutesByVector.money += minutes;
    else if (block.category === 'nutrition' || block.category === 'workout') minutesByVector.muscle += minutes;
    else if (block.category === 'recovery') restMinutes += minutes;
    else adminMinutes += minutes;
  }

  const dueHabits = stats.dueHabits.filter(habit => vectorFilter === 'all' || habit.vector === vectorFilter);
  const allDone = stats.commitmentsTotal > 0 && stats.commitmentsHit === stats.commitmentsTotal;

  const dayOffset = (delta: number) => {
    const d = new Date(`${date}T12:00:00`);
    d.setDate(d.getDate() + delta);
    onSelectDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  };

  function blockElement(block: BlockOccurrence, compact = false) {
    const startMinutes = minutesFromMidnight(new Date(block.start_time));
    const endMinutes = minutesFromMidnight(new Date(block.end_time));
    const top = Math.max(0, ((startMinutes - startHour * 60) / 60) * HOUR_PX);
    const height = Math.max(44, ((endMinutes - startMinutes) / 60) * HOUR_PX);
    const linked = linkedLabel(block);
    const xp = blockXp(block);
    const prs = block.linked_entity_type === 'workout' && block.linked_entity_id
      ? workoutPrs.get(block.linked_entity_id) ?? 0
      : 0;

    return (
      <div
        key={block.key}
        className={`${styles.blockSlot} ${compact ? styles.blockSlotInline : ''}`}
        style={compact ? undefined : { top, height: Math.min(height, gridHeight - top) }}
      >
        <BlockCard
          block={block}
          now={now}
          linked={linked}
          xp={xp}
          prs={prs}
          conflict={stats.conflicts.has(block.key)}
          busy={busy === block.key}
          readOnly={isFuture}
          onEdit={() => onEdit(block)}
          onToggle={() => onToggleBlock(block)}
          compact={compact}
        />
      </div>
    );
  }

  return (
    <section className={`${styles.panel} ${styles.planner}`} aria-labelledby="planner-heading">
      <header className={styles.plannerHeader}>
        <div className={styles.panelTitleWrap}>
          <span className={`${styles.panelIcon} ${styles.panelIconPurple}`}><IconCalendarCheck /></span>
          <h2 id="planner-heading" className={styles.panelTitle}>Day planner &amp; time-block schedule</h2>
        </div>
        <div className={styles.plannerHeaderTools}>
          <div className={styles.dayNav} role="group" aria-label="Change selected day">
            <button type="button" className={styles.iconBtn} onClick={() => dayOffset(-1)} aria-label="Previous day">
              <IconChevron dir="left" />
            </button>
            <span className={styles.dayNavLabel}>{formatDateShort(date).replace(/, \d{4}$/, '')}</span>
            <button type="button" className={styles.iconBtn} onClick={() => dayOffset(1)} aria-label="Next day">
              <IconChevron />
            </button>
          </div>
          <button type="button" className={styles.smallBtn} onClick={onToday} disabled={date === today}>
            Today
          </button>
        </div>
      </header>

      <div className={styles.plannerMeta}>
        <span className={styles.metaChip}><IconClock /> {localTimeZone()} ({utcOffsetLabel()})</span>
        <span className={`${styles.metaChip} ${styles.nowChip}`}>
          <span className={styles.nowDot} aria-hidden="true" /> Now: {now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} {date === today ? '' : `· ${formatDayMonth(date)}`}
        </span>
        {isFuture && <span className={`${styles.metaChip} ${styles.metaFuture}`}>Planning view · completion disabled</span>}
        <button type="button" className="btn-primary" onClick={onCreate}>
          <IconPlus /> Schedule timeblock
        </button>
      </div>

      <div
        className={styles.alldayStrip}
        role="group"
        aria-label="Daily commitments without a fixed time"
      >
        <span className={styles.alldayLabel}>All-day</span>
        <div className={styles.alldayChips}>
          {dueHabits.slice(0, 4).map(habit => {
            const checkIn = checkInFor(habit.id, date, checkIns);
            const done = isComplete(checkIn);
            const value = completionValue(habit, checkIn);
            const target = targetFor(habit);
            const unit = habit.target_unit ? ` ${habit.target_unit}` : '';
            return (
              <button
                key={habit.id}
                type="button"
                className={`${styles.alldayChip} ${done ? styles.alldayChipDone : ''} ${vectorClass(habit.vector)}`}
                onClick={() => onToggleHabit(habit)}
                disabled={isFuture}
                aria-pressed={done}
                title={isFuture ? 'Check-ins are disabled for future dates' : `Toggle ${habit.name}`}
              >
                <span className={`${styles.alldayDot} ${done ? styles.alldayDotDone : ''}`} aria-hidden="true" />
                <span className={styles.alldayName}>{habit.name}</span>
                <span className={styles.alldayValue}>
                  {habit.completion_rule === 'binary'
                    ? done ? 'Done' : 'Open'
                    : `${Math.round(value * 10) / 10}${unit} / ${Math.round(target * 10) / 10}${unit}`}
                </span>
              </button>
            );
          })}
          {dueHabits.length === 0 && (
            <span className={styles.alldayEmpty}>No habit commitments scheduled on this date.</span>
          )}
          {dueHabits.length > 4 && (
            <span className={styles.alldayMore}>+{dueHabits.length - 4} more</span>
          )}
          <span className={`${styles.alldaySync} ${allDone ? styles.alldaySyncDone : ''}`}>
            {allDone ? 'All commitments complete' : `${stats.commitmentsHit} of ${stats.commitmentsTotal} commitments complete`}
          </span>
        </div>
      </div>

      <div className={styles.timelineWrap}>
        <div className={styles.timelineHead} aria-hidden="true">
          <span className={styles.timelineZoneLabel}>GMT{utcOffsetLabel().replace('UTC', '')}</span>
          <span className={styles.timelineDateLabel}>
            {formatDateShort(date).toUpperCase()} <span className={styles.timelinePill}>ACTIVE DAY · {stats.activityCount} RECORDS</span>
          </span>
          <span className={styles.timelineLegend}>
            <span><i className={styles.legendSquareMind} /> Mind</span>
            <span><i className={styles.legendSquareMuscle} /> Muscle</span>
            <span><i className={styles.legendSquareMoney} /> Money</span>
          </span>
        </div>

        <div className={styles.timeline} style={{ height: gridHeight }}>
          <div className={styles.hourCol} aria-hidden="true">
            {hourMarks.map(hour => (
              <span key={hour} className={styles.hourLabel} style={{ top: ((hour - startHour) / 1) * HOUR_PX }}>
                {String(hour).padStart(2, '0')}:00
              </span>
            ))}
          </div>
          <div className={styles.timelineCanvas}>
            {hourMarks.map(hour => (
              <span
                key={hour}
                className={styles.hourLine}
                style={{ top: ((hour - startHour) / 1) * HOUR_PX }}
                aria-hidden="true"
              />
            ))}
            {showNow && (
              <div className={styles.nowLine} style={{ top: nowTop }} aria-hidden="true">
                <span className={styles.nowBullet} />
                <span className={styles.nowBadge}>
                  NOW {now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            )}
            {visibleBlocks.map(block => blockElement(block))}

            {visibleBlocks.length === 0 && (
              <div className={styles.timelineEmpty}>
                <span className={styles.timelineEmptyIcon}><IconCalendarCheck /></span>
                <p>
                  {stats.blocks.length === 0
                    ? 'No time blocks on this day yet.'
                    : 'No blocks match these filters.'}
                </p>
                <button type="button" className="btn-secondary" onClick={onCreate}>
                  <IconPlus /> Schedule a block
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className={styles.mobileBlocks} aria-label="Time blocks for this day">
        <div className={styles.timelineHead}>
          <span className={styles.timelineDateLabel}>
            {formatDateShort(date).toUpperCase()} <span className={styles.timelinePill}>{stats.activityCount} RECORDS</span>
          </span>
        </div>
        {visibleBlocks.length === 0 ? (
          <div className={styles.timelineEmpty}>
            <p>{stats.blocks.length === 0 ? 'No time blocks on this day yet.' : 'No blocks match these filters.'}</p>
            <button type="button" className="btn-secondary" onClick={onCreate}>
              <IconPlus /> Schedule a block
            </button>
          </div>
        ) : (
          <div className={styles.mobileBlockList}>
            {visibleBlocks.map(block => blockElement(block, true))}
          </div>
        )}
      </div>

      <footer className={styles.plannerFoot}>
        <div className={styles.plannerTotals}>
          <span className={styles.totalsLabel}>
            Scheduled: <strong>{stats.blocks.length}</strong> timeblocks
            <span className={styles.totalsMuted}> ({formatDurationMinutes(stats.scheduledMinutes)} total)</span>
          </span>
          <span className={styles.totalsSep} aria-hidden="true">·</span>
          <span className={`${styles.totalVector} ${styles.vecMindText}`}>Mind: {formatDurationMinutes(minutesByVector.mind)}</span>
          <span className={styles.totalsSep} aria-hidden="true">·</span>
          <span className={`${styles.totalVector} ${styles.vecMuscleText}`}>Muscle: {formatDurationMinutes(minutesByVector.muscle)}</span>
          <span className={styles.totalsSep} aria-hidden="true">·</span>
          <span className={`${styles.totalVector} ${styles.vecMoneyText}`}>Money: {formatDurationMinutes(minutesByVector.money)}</span>
          <span className={styles.totalsSep} aria-hidden="true">·</span>
          <span className={styles.totalVector}>Rest: {formatDurationMinutes(restMinutes)}</span>
          {adminMinutes > 0 && (
            <>
              <span className={styles.totalsSep} aria-hidden="true">·</span>
              <span className={styles.totalVector}>Admin: {formatDurationMinutes(adminMinutes)}</span>
            </>
          )}
        </div>
        <div className={styles.plannerFootActions}>
          <span className={styles.plannerFootHint}><IconInfo /> Times shown in local time</span>
          <button type="button" className={styles.smallBtn} onClick={onWeekReport}>
            <IconReport /> Week report
          </button>
          <button type="button" className={styles.smallBtn} onClick={onExportIcs}>
            <IconDownload /> Export .ics
          </button>
        </div>
      </footer>
    </section>
  );
}
