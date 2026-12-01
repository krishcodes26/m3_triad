/**
 * Day / week / month report generation.
 *
 * Reports are built on the device from the same records the page shows, so
 * nothing is uploaded and every number keeps its definition. Markdown is used
 * because it is readable, diffable and opens everywhere without a dependency.
 */

import {
  CATEGORY_LABELS, dayStats, daysBetween, formatClockTime, formatDateFull, formatDurationMinutes,
  formatNumber, hitRate, localTimeZone, reflectionParts, taskCompletedDate,
  type BlockOccurrence, type CalendarModel, type LedgerEntry, type TaskRef,
} from './types';
import type { WorkoutSession } from '@/app/workout/types';
import { formatNumber as formatWorkoutNumber, sessionTonnage, workingSetCount } from '@/app/workout/types';
import type { Habit } from '@/app/habits/types';

export type ReportType = 'day' | 'week' | 'month';

export interface ReportRange {
  type: ReportType;
  start: string;
  end: string;
  label: string;
  filename: string;
}

export function reportRange(
  type: ReportType,
  key: string,
  bounds: { startOfWeek: (k: string) => string; endOfWeek: (k: string) => string; startOfMonth: (k: string) => string; endOfMonth: (k: string) => string },
): ReportRange {
  if (type === 'day') {
    return {
      type,
      start: key,
      end: key,
      label: formatDateFull(key),
      filename: `m3-triad-${key}-day-report.md`,
    };
  }
  if (type === 'week') {
    const start = bounds.startOfWeek(key);
    const end = bounds.endOfWeek(key);
    return {
      type,
      start,
      end,
      label: `${formatDateFull(start)} – ${formatDateFull(end)}`,
      filename: `m3-triad-${start}-week-report.md`,
    };
  }
  const start = bounds.startOfMonth(key);
  const end = bounds.endOfMonth(key);
  return {
    type,
    start,
    end,
    label: new Date(`${start}T12:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
    filename: `m3-triad-${key.slice(0, 7)}-month-report.md`,
  };
}

function cell(value: string | number | null | undefined): string {
  const text = value == null ? '—' : String(value);
  return text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

function linkedLabel(model: CalendarModel, block: BlockOccurrence): string {
  if (!block.linked_entity_type || !block.linked_entity_id) return '—';
  const { data } = model;
  if (block.linked_entity_type === 'habit') {
    const habit = data.habits.find(h => h.id === block.linked_entity_id);
    return habit ? `Habit · ${habit.name}` : `Habit · ${block.linked_entity_id}`;
  }
  if (block.linked_entity_type === 'task') {
    const ref = data.tasks.find(t => t.task.id === block.linked_entity_id);
    return ref ? `Task · ${ref.task.title}` : `Task · ${block.linked_entity_id}`;
  }
  if (block.linked_entity_type === 'mission') {
    const quest = data.quests.find(q => q.id === block.linked_entity_id);
    return quest ? `Mission · ${quest.title}` : `Mission · ${block.linked_entity_id}`;
  }
  if (block.linked_entity_type === 'workout') {
    const session = data.sessions.find(s => s.id === block.linked_entity_id);
    return session ? `Workout · ${session.name}` : `Workout · ${block.linked_entity_id}`;
  }
  return block.linked_entity_id;
}

function statusLabel(block: BlockOccurrence, now: Date): string {
  if (block.status === 'completed') return 'Completed';
  if (block.status === 'skipped') return 'Skipped';
  return new Date(block.end_time) < now ? 'Overdue' : 'Scheduled';
}

function habitLine(habit: Habit, model: CalendarModel, key: string): string {
  const checkIn = model.checkInMap.get(`${habit.id}|${key}`) ?? null;
  const value = checkIn?.completion_value;
  const target = habit.target_value;
  const amount = value != null && target != null
    ? `${formatWorkoutNumber(value, 1)} / ${formatWorkoutNumber(target, 1)} ${habit.target_unit ?? ''}`.trim()
    : checkIn?.status === 'completed' ? 'Completed' : 'Not logged';
  return `- ${habit.name} — ${amount}${checkIn?.note ? ` — “${checkIn.note}”` : ''}`;
}

function workoutSection(session: WorkoutSession): string[] {
  const lines: string[] = [];
  lines.push(`### ${session.name}`);
  lines.push('');
  lines.push(
    `${formatClockTime(session.start_time)}${session.end_time ? ` – ${formatClockTime(session.end_time)}` : ''} · `
    + `${session.duration_seconds ? formatDurationMinutes(session.duration_seconds / 60) : 'duration not recorded'} · `
    + `${formatNumber(sessionTonnage(session))} kg volume · ${workingSetCount(session)} working sets`,
  );
  lines.push('');
  for (const exercise of session.exercises) {
    const sets = exercise.sets
      .filter(set => set.completed)
      .map(set => {
        const load = set.load == null ? 'BW' : `${formatWorkoutNumber(set.load, 1)}${set.unit}`;
        return `${load} × ${set.reps ?? '—'}`;
      })
      .join(', ');
    lines.push(`- **${exercise.exercise_id}** — ${sets || 'no completed sets'}`);
  }
  if (session.notes) {
    lines.push('');
    lines.push(`> ${session.notes}`);
  }
  lines.push('');
  return lines;
}

function taskLine(ref: TaskRef): string {
  const status = ref.task.status.replace(/_/g, ' ');
  return `- **${ref.task.title}** — ${ref.quest.title}${ref.plan && !ref.plan.is_unassigned ? ` · ${ref.plan.title}` : ''} · ${status}`;
}

export interface ReportOptions {
  includeReflections: boolean;
  generatedAt?: Date;
}

export function buildReportMarkdown(
  model: CalendarModel,
  range: ReportRange,
  options: ReportOptions,
): string {
  const now = options.generatedAt ?? new Date();
  const dayKeys = daysBetween(range.start, range.end);

  const perDay = dayKeys.map(key => ({ key, stats: dayStats(model, key) }));
  const totalXp = perDay.reduce((sum, day) => sum + day.stats.xpTotal, 0);
  const totalLogs = perDay.reduce((sum, day) => sum + day.stats.logs, 0);
  const hitTotal = perDay.reduce((sum, day) => sum + day.stats.commitmentsTotal, 0);
  const hitDone = perDay.reduce((sum, day) => sum + day.stats.commitmentsHit, 0);
  const activeDays = perDay.filter(day => day.stats.activityCount > 0).length;

  const lines: string[] = [];
  lines.push(`# M3 Triad — ${range.type === 'day' ? 'Day' : range.type === 'week' ? 'Week' : 'Month'} report`);
  lines.push('');
  lines.push(`**Range:** ${formatDateFull(range.start)}${range.type === 'day' ? '' : ` → ${formatDateFull(range.end)}`}`);
  lines.push('');
  lines.push(`**Generated:** ${now.toLocaleString('en-GB')} · ${localTimeZone()}`);
  lines.push('');
  lines.push('> Generated on this device from your dated records. Nothing in this file was uploaded.');
  lines.push('');

  lines.push('## Summary');
  lines.push('');
  lines.push('| Metric | Value | Definition |');
  lines.push('| --- | --- | --- |');
  lines.push(`| Days in range | ${dayKeys.length} | ${formatDateFull(range.start)} – ${formatDateFull(range.end)} |`);
  lines.push(`| Active days | ${activeDays} | Days with at least one dated record |`);
  lines.push(`| XP earned | ${formatNumber(totalXp)} XP | Completed tasks, habit check-ins and workouts using published XP rules |`);
  lines.push(`| Qualifying logs | ${totalLogs} | Completed blocks + completed check-ins + completed tasks + workouts + reflections |`);
  lines.push(`| Commitments hit | ${hitDone} / ${hitTotal} (${hitRate({ commitmentsHit: hitDone, commitmentsTotal: hitTotal }) ?? 0}%) | Due habits and non-habit time blocks completed |`);
  lines.push('');

  if (range.type !== 'day') {
    lines.push('## Day by day');
    lines.push('');
    lines.push('| Date | Records | XP | Commitments | Logs |');
    lines.push('| --- | ---: | ---: | :---: | ---: |');
    for (const day of perDay) {
      lines.push(
        `| ${day.key} | ${day.stats.activityCount} | ${day.stats.xpTotal} | `
        + `${day.stats.commitmentsHit}/${day.stats.commitmentsTotal} | ${day.stats.logs} |`,
      );
    }
    lines.push('');
  }

  lines.push('## Time blocks');
  lines.push('');
  if (model.occurrences.length === 0) {
    lines.push('_No time blocks in this range._');
  } else {
    lines.push('| Date | Time | Block | Category | Status | Linked record |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const block of model.occurrences) {
      lines.push(
        `| ${block.date} | ${formatClockTime(block.start_time)}–${formatClockTime(block.end_time)} | `
        + `${cell(block.title)} | ${CATEGORY_LABELS[block.category]} | ${statusLabel(block, now)} | `
        + `${cell(linkedLabel(model, block))} |`,
      );
    }
  }
  lines.push('');

  lines.push('## Completed tasks');
  lines.push('');
  const completedTasks = model.data.tasks.filter(ref => {
    const key = taskCompletedDate(ref);
    return key && key >= range.start && key <= range.end;
  });
  if (completedTasks.length === 0) lines.push('_No tasks completed in this range._');
  else for (const ref of completedTasks) lines.push(taskLine(ref));
  lines.push('');

  lines.push('## Habit check-ins');
  lines.push('');
  for (const day of perDay) {
    if (day.stats.habitHits.length === 0) continue;
    lines.push(`### ${formatDateFull(day.key)}`);
    for (const habit of day.stats.habitHits) lines.push(habitLine(habit, model, day.key));
    lines.push('');
  }
  if (perDay.every(day => day.stats.habitHits.length === 0)) {
    lines.push('_No completed check-ins in this range._');
    lines.push('');
  }

  lines.push('## Workouts');
  lines.push('');
  for (const day of perDay) {
    for (const session of day.stats.sessions) workoutSection(session).forEach(line => lines.push(line));
  }
  if (perDay.every(day => day.stats.sessions.length === 0)) {
    lines.push('_No completed workouts in this range._');
    lines.push('');
  }

  if (options.includeReflections) {
    lines.push('## Private daily reflection');
    lines.push('');
    const reflections = perDay.filter(day => day.stats.reflection?.reflection_text);
    if (reflections.length === 0) {
      lines.push('_No reflections saved in this range._');
    } else {
      for (const day of reflections) {
        const parts = reflectionParts(day.stats.reflection?.reflection_text ?? null);
        lines.push(`### ${formatDateFull(day.key)}`);
        if (parts.win) {
          lines.push('');
          lines.push('**What went well**');
          lines.push('');
          lines.push(parts.win);
        }
        if (parts.tune) {
          lines.push('');
          lines.push('**What to tune / improve**');
          lines.push('');
          lines.push(parts.tune);
        }
        lines.push('');
      }
    }
    lines.push('> This section is private user content, included because you chose to export it.');
    lines.push('');
  } else {
    lines.push('## Private daily reflection');
    lines.push('');
    lines.push('_Excluded from this export by request._');
    lines.push('');
  }

  lines.push('## Sources and definitions');
  lines.push('');
  lines.push('- **Activity** = number of dated records: time blocks, completed habit check-ins, completed tasks, completed workouts and reflections.');
  lines.push('- **Commitments** = due habits plus time blocks that are not a duplicate of a linked habit. Hit = completed.');
  lines.push('- **XP** = published rules: tasks by priority (80 / 50 / 25), habits (25 non-negotiable / 20 habit), workouts (10 per completed working set).');
  lines.push(model.data.ledgerAuthoritative
    ? '- XP in this report comes from the account’s `xp_ledger` rows.'
    : '- No `xp_ledger` rows were available, so XP is recomputed from completed records and marked as computed.');
  lines.push('- Habit commitments use each protocol’s current schedule; edited schedules are not reconstructed historically.');
  lines.push(`- Storage source: ${model.data.storage === 'demo' ? 'demo data stored in this browser' : model.data.storage === 'local' ? 'Supabase plus a device-only overlay' : 'Supabase'}.`);
  lines.push('');
  lines.push(`_M3 Triad · ${now.toISOString()}_`);
  lines.push('');

  return lines.join('\n');
}

/* ════════════════════════════════════════════════════════════════════════
   ICS EXPORT
   ════════════════════════════════════════════════════════════════════════ */

function icsDate(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function icsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function fold(line: string): string {
  if (line.length <= 74) return line;
  const parts: string[] = [];
  let rest = line;
  parts.push(rest.slice(0, 74));
  rest = rest.slice(74);
  while (rest.length > 0) {
    parts.push(` ${rest.slice(0, 73)}`);
    rest = rest.slice(73);
  }
  return parts.join('\r\n');
}

export function buildIcs(model: CalendarModel, filenameHint: string): { content: string; filename: string } {
  const now = new Date();
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//M3 Triad//Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsText('M3 Triad — time blocks')}`,
    `X-WR-TIMEZONE:${icsText(localTimeZone())}`,
  ];

  for (const block of model.occurrences) {
    const description = [
      `Category: ${CATEGORY_LABELS[block.category]}`,
      block.linked_entity_type ? `Linked ${block.linked_entity_type}: ${block.linked_entity_id}` : null,
      `Status: ${block.status}`,
      'Exported from M3 Triad',
    ].filter(Boolean).join('\n');

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${block.key}@m3triad`);
    lines.push(`DTSTAMP:${icsDate(now.toISOString())}`);
    lines.push(`DTSTART:${icsDate(block.start_time)}`);
    lines.push(`DTEND:${icsDate(block.end_time)}`);
    lines.push(fold(`SUMMARY:${icsText(block.title)}`));
    lines.push(fold(`DESCRIPTION:${icsText(description)}`));
    lines.push(`STATUS:${block.status === 'skipped' ? 'CANCELLED' : 'CONFIRMED'}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return {
    content: lines.join('\r\n'),
    filename: filenameHint,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   BROWSER DOWNLOAD
   ════════════════════════════════════════════════════════════════════════ */

export function downloadText(filename: string, content: string, mime = 'text/markdown;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ledgerSummary(entries: LedgerEntry[]): string {
  const total = entries.reduce((sum, entry) => sum + entry.amount, 0);
  return `${total > 0 ? '+' : ''}${formatNumber(total)} XP`;
}
