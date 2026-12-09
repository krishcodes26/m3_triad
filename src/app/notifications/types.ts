/**
 * Notifications — shared types, taxonomy and derived helpers.
 *
 * The inbox is a read-only view over notification records. Every record keeps
 * the owning feature (`source_entity_type`), a timestamp and an optional
 * destination; this module resolves those into safe, human-readable links.
 */

import type { Notification, NotificationChannel, NotificationPriority } from '@/types/database';

export type NotificationCategory =
  | 'quests'
  | 'missions'
  | 'standards'
  | 'progression'
  | 'defense'
  | 'security'
  | 'focus'
  | 'system';

export type ChannelKey = Extract<NotificationChannel, 'in_app' | 'push' | 'email'>;

export interface NotificationSettings {
  channels: Record<ChannelKey, boolean>;
  quiet_hours_enabled: boolean;
  quiet_hours_start: string;
  quiet_hours_end: string;
  timezone: string;
  critical_bypass: boolean;
}

export interface SubscriptionState {
  categories: Record<NotificationCategory, boolean>;
}

export interface Destination {
  href: string;
  external: boolean;
}

export const CATEGORY_ORDER: NotificationCategory[] = [
  'quests', 'missions', 'standards', 'progression', 'focus', 'defense', 'security', 'system',
];

export const CATEGORY_META: Record<NotificationCategory, { label: string; short: string; description: string }> = {
  quests: {
    label: 'Quests & priorities',
    short: 'Quests',
    description: 'Deadlines, task changes and priority calls.',
  },
  missions: {
    label: 'Missions & milestones',
    short: 'Missions',
    description: 'Milestone completion and roadmap movement.',
  },
  standards: {
    label: 'Habits & non-negotiables',
    short: 'Standards',
    description: 'Scheduled check-ins, streaks and adherence.',
  },
  progression: {
    label: 'XP & level',
    short: 'XP & level',
    description: 'XP awards, attribute levels and rank changes.',
  },
  focus: {
    label: 'Mind & focus',
    short: 'Focus',
    description: 'Focus sessions and deep-work telemetry.',
  },
  defense: {
    label: 'Enemies & defense',
    short: 'Defense',
    description: 'Private encounter check-ins and guardrails.',
  },
  security: {
    label: 'System & security',
    short: 'Security',
    description: 'Sign-in events, privacy and account security.',
  },
  system: {
    label: 'Sync & system',
    short: 'System',
    description: 'Device sync, exports and system records.',
  },
};

export const PRIORITY_META: Record<NotificationPriority, { label: string; rank: number; tone: 'neutral' | 'warning' | 'danger' }> = {
  low: { label: 'Low', rank: 3, tone: 'neutral' },
  normal: { label: 'Normal', rank: 2, tone: 'neutral' },
  high: { label: 'High priority', rank: 1, tone: 'warning' },
  critical: { label: 'Critical', rank: 0, tone: 'danger' },
};

export const CHANNEL_META: Record<ChannelKey, { label: string; description: string }> = {
  in_app: {
    label: 'In-app dispatch',
    description: 'Shown in the notifications inbox while you are signed in.',
  },
  push: {
    label: 'Browser alerts',
    description: 'Shown by this open tab after the browser grants permission.',
  },
  email: {
    label: 'Daily email brief',
    description: 'Requires a connected email provider.',
  },
};

export function localTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function defaultSubscriptions(): SubscriptionState {
  return {
    categories: CATEGORY_ORDER.reduce((acc, category) => {
      acc[category] = true;
      return acc;
    }, {} as Record<NotificationCategory, boolean>),
  };
}

export function defaultSettings(): NotificationSettings {
  return {
    channels: { in_app: true, push: false, email: false },
    quiet_hours_enabled: true,
    quiet_hours_start: '22:30',
    quiet_hours_end: '07:00',
    timezone: localTimezone(),
    critical_bypass: true,
  };
}

/* ── Classification ─────────────────────────────────────────────────────── */

const SOURCE_CATEGORY: Record<string, NotificationCategory> = {
  quest: 'quests',
  task: 'quests',
  quest_task: 'quests',
  mission: 'missions',
  plan: 'missions',
  milestone: 'missions',
  habit: 'standards',
  standard: 'standards',
  protocol: 'standards',
  character: 'progression',
  xp: 'progression',
  level: 'progression',
  achievement: 'progression',
  defense: 'defense',
  enemy: 'defense',
  guardrail: 'defense',
  security: 'security',
  security_log: 'security',
  auth: 'security',
  session: 'progression',
  workout: 'progression',
  workout_session: 'progression',
  focus: 'focus',
  focus_session: 'focus',
  pomodoro: 'focus',
  system: 'system',
  sync: 'system',
};

/**
 * Map the free-form notification type/source onto one stable category. The
 * database is intentionally schema-light here, so this is the single place
 * where raw strings become filterable taxonomy.
 */
export function classifyNotification(notification: Pick<Notification, 'type' | 'source_entity_type'>): NotificationCategory {
  const source = (notification.source_entity_type ?? '').toLowerCase().trim();
  const type = (notification.type ?? '').toLowerCase().trim();
  const haystack = `${source} ${type}`;

  if (SOURCE_CATEGORY[source]) return SOURCE_CATEGORY[source];

  if (/(security|auth|sign.?in|login|session|privacy|rls)/.test(haystack)) return 'security';
  if (/(defen[cs]e|urge|guardian|enemy|relapse|resistan)/.test(haystack)) return 'defense';
  if (/(focus|pomodoro|deep.?work)/.test(haystack)) return 'focus';
  if (/(mission|milestone|roadmap|plan\b)/.test(haystack)) return 'missions';
  if (/(quest|task|deadline|priority|due\b)/.test(haystack)) return 'quests';
  if (/(habit|standard|streak|hydration|check.?in|adherence)/.test(haystack)) return 'standards';
  if (/(\bxp\b|level|rank|progress|achievement)/.test(haystack)) return 'progression';
  if (/(sync|export|backup|system)/.test(haystack)) return 'system';

  return 'system';
}

export function categoryLabel(category: NotificationCategory): string {
  return CATEGORY_META[category].label;
}

/* ── Sources and destinations ───────────────────────────────────────────── */

const SOURCE_LABEL: Record<string, string> = {
  quest: 'Quest record',
  task: 'Quest task',
  quest_task: 'Quest task',
  mission: 'Mission record',
  plan: 'Mission record',
  milestone: 'Mission milestone',
  habit: 'Habit record',
  standard: 'Habit record',
  protocol: 'Habit record',
  character: 'Character record',
  xp: 'XP ledger',
  level: 'Character record',
  achievement: 'Achievement record',
  workout: 'Workout record',
  session: 'Workout session',
  nutrition: 'Nutrition record',
  meal: 'Nutrition record',
  food: 'Nutrition record',
  focus: 'Focus session',
  focus_session: 'Focus session',
  calendar: 'Calendar record',
  defense: 'Defense record',
  enemy: 'Defense record',
  guardrail: 'Defense record',
  security: 'Security log',
  security_log: 'Security log',
  auth: 'Security log',
  system: 'System record',
  sync: 'System record',
};

const SOURCE_NOUN: Record<string, string> = {
  quest: 'quest',
  task: 'quest',
  quest_task: 'quest',
  mission: 'mission',
  plan: 'mission',
  milestone: 'mission',
  habit: 'habit',
  standard: 'habit',
  protocol: 'habit',
  character: 'character',
  xp: 'XP ledger',
  level: 'character',
  achievement: 'achievement',
  workout: 'workout',
  session: 'workout',
  nutrition: 'nutrition log',
  meal: 'nutrition log',
  food: 'nutrition log',
  focus: 'focus session',
  focus_session: 'focus session',
  calendar: 'calendar',
  defense: 'defense record',
  enemy: 'defense record',
  guardrail: 'defense record',
  security: 'security log',
  security_log: 'security log',
  auth: 'security log',
  system: 'system record',
  sync: 'system record',
};

const DEFAULT_DESTINATION: Record<string, string> = {
  quest: '/quests',
  task: '/quests',
  quest_task: '/quests',
  mission: '/quests',
  plan: '/quests',
  milestone: '/quests',
  habit: '/habits',
  standard: '/habits',
  protocol: '/habits',
  character: '/character',
  xp: '/character',
  level: '/character',
  achievement: '/character',
  workout: '/workout',
  session: '/workout',
  nutrition: '/nutrition',
  meal: '/nutrition',
  food: '/nutrition',
  focus: '/calendar',
  focus_session: '/calendar',
  calendar: '/calendar',
  defense: '/habits',
  enemy: '/habits',
  guardrail: '/habits',
};

function normaliseKey(value: string | null | undefined): string {
  return (value ?? '').toLowerCase().trim().replace(/[\s-]+/g, '_');
}

export function sourceLabel(type: string | null): string {
  const key = normaliseKey(type);
  if (!key) return 'No source record';
  if (SOURCE_LABEL[key]) return SOURCE_LABEL[key];
  return key
    .split('_')
    .filter(Boolean)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function sourceNoun(type: string | null): string {
  const key = normaliseKey(type);
  return SOURCE_NOUN[key] ?? 'source record';
}

function safeInternalPath(value: string): string | null {
  if (!value.startsWith('/')) return null;
  if (value.startsWith('//')) return null;
  if (value.includes('\\')) return null;
  return value;
}

export function destinationFor(notification: Pick<Notification, 'action_destination' | 'source_entity_type'>): Destination | null {
  const raw = notification.action_destination?.trim();
  if (raw) {
    const internal = safeInternalPath(raw);
    if (internal) return { href: internal, external: false };
    if (/^https?:\/\//i.test(raw)) return { href: raw, external: true };
  }

  const key = normaliseKey(notification.source_entity_type);
  const mapped = DEFAULT_DESTINATION[key];
  return mapped ? { href: mapped, external: false } : null;
}

export function destinationLabel(notification: Pick<Notification, 'action_destination' | 'source_entity_type'>): string {
  const destination = destinationFor(notification);
  if (!destination) return 'No separate destination';
  return destination.external ? 'External source record' : `Opens ${sourceNoun(notification.source_entity_type)}`;
}

/* ── Dates and quiet hours ──────────────────────────────────────────────── */

export function formatAbsoluteTime(value: string, timeZone?: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown time';
  const options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' };
  try {
    return new Intl.DateTimeFormat('en-GB', { ...options, timeZone }).format(date);
  } catch {
    // An invalid saved timezone must not hide the timestamp.
    return new Intl.DateTimeFormat('en-GB', options).format(date);
  }
}

export function relativeTime(value: string, now = Date.now()): string {
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return 'Unknown time';

  const diffSeconds = Math.max(0, Math.round((now - timestamp) / 1000));
  if (diffSeconds < 45) return 'Just now';
  const minutes = Math.round(diffSeconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  const date = new Date(timestamp);
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(date);
}

export function timeInputValue(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  return value.slice(0, 5);
}

function minutesInTimezone(now: Date, timezone: string): number | null {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
    const hour = Number(parts.find(part => part.type === 'hour')?.value);
    const minute = Number(parts.find(part => part.type === 'minute')?.value);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
    return hour * 60 + minute;
  } catch {
    return null;
  }
}

function parseClock(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function isQuietNow(
  settings: Pick<NotificationSettings, 'quiet_hours_enabled' | 'quiet_hours_start' | 'quiet_hours_end' | 'timezone'>,
  now = new Date(),
): boolean {
  if (!settings.quiet_hours_enabled) return false;
  const start = parseClock(settings.quiet_hours_start);
  const end = parseClock(settings.quiet_hours_end);
  if (start == null || end == null || start === end) return false;

  const current = minutesInTimezone(now, settings.timezone);
  if (current == null) return false;

  // A quiet window may wrap midnight (22:30 → 07:00).
  return start < end
    ? current >= start && current < end
    : current >= start || current < end;
}

export function quietStateLabel(
  settings: Pick<NotificationSettings, 'quiet_hours_enabled' | 'quiet_hours_start' | 'quiet_hours_end' | 'timezone'>,
  now = new Date(),
): string {
  if (!settings.quiet_hours_enabled) return 'Quiet hours are off';
  return isQuietNow(settings, now)
    ? `Quiet now · resumes ${settings.quiet_hours_end}`
    : `Next quiet window · ${settings.quiet_hours_start}`;
}

export function formatClockTime(value: string): string {
  const minutes = parseClock(value);
  if (minutes == null) return value;
  const date = new Date(2020, 0, 1, Math.floor(minutes / 60), minutes % 60);
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
}

/* ── Sorting and labels ─────────────────────────────────────────────────── */

export function priorityRank(priority: NotificationPriority): number {
  return PRIORITY_META[priority]?.rank ?? PRIORITY_META.normal.rank;
}

export function isHighPriority(priority: NotificationPriority): boolean {
  return priority === 'high' || priority === 'critical';
}

export function plural(count: number, singular: string, pluralForm?: string): string {
  return count === 1 ? singular : (pluralForm ?? `${singular}s`);
}

export function channelEnabledCount(settings: NotificationSettings): number {
  return Object.values(settings.channels).filter(Boolean).length;
}
