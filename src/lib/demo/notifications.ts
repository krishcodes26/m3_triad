/**
 * Local demo inbox for design review.
 *
 * Demo mode is explicitly labelled in the shell and in the inbox. The records
 * below are realistic examples, not production notifications, and every one is
 * owned by the demo user and linked to an existing feature page.
 */

import type { Notification } from '@/types/database';
import {
  defaultSettings, defaultSubscriptions, localTimezone,
  type NotificationSettings, type SubscriptionState,
} from '@/app/notifications/types';

interface DemoDb {
  version: number;
  notifications: Notification[];
  settings: NotificationSettings;
  subscriptions: SubscriptionState;
}

const SCHEMA_VERSION = 1;
const STORAGE_KEY = 'm3triad:demo-notifications-v1';

let cache: DemoDb | null = null;

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function ago(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

function isoString(): string {
  return new Date().toISOString();
}

function seed(userId: string): DemoDb {
  const now = isoString();

  const rows: Notification[] = [
    {
      id: 'demo-notification-level-up',
      user_id: userId,
      type: 'xp_level_up',
      title: 'Attribute level-up: Muscle rank advancement',
      body: 'You earned +120 XP from a completed workout. Muscle reached Level 12 (Novice III). The next tier unlocks at the next rank requirement.',
      priority: 'normal',
      source_entity_type: 'character',
      source_entity_id: 'demo-character-record',
      read: false,
      archived: false,
      action_destination: '/character',
      created_at: ago(12),
      updated_at: now,
    },
    {
      id: 'demo-notification-quest-cutoff',
      user_id: userId,
      type: 'quest_priority',
      title: 'Top priority approaching end-of-day cutoff',
      body: 'A high-priority task on “Build Oldwood” is still open today. Open the quest board to review the task, its due date and its source records before the day closes.',
      priority: 'high',
      source_entity_type: 'quest',
      source_entity_id: 'demo-quest-build-oldwood',
      read: false,
      archived: false,
      action_destination: '/quests',
      created_at: ago(38),
      updated_at: now,
    },
    {
      id: 'demo-notification-hydration',
      user_id: userId,
      type: 'habit_check_in',
      title: 'Evening hydration check-in',
      body: 'A hydration practice is scheduled for today and has not been logged yet. Open the habit record to check in or adjust the target. Your streak is calculated only from dated check-ins.',
      priority: 'high',
      source_entity_type: 'habit',
      source_entity_id: 'demo-habit-evening-hydration',
      read: false,
      archived: false,
      action_destination: '/habits',
      created_at: ago(45),
      updated_at: now,
    },
    {
      id: 'demo-notification-defense',
      user_id: userId,
      type: 'defense_check_in',
      title: 'Encrypted check-in // personal guardian',
      body: 'A private defense record is ready for review. Preview text is deliberately generic; the full record opens only when you choose. Nothing is shared outside your account.',
      priority: 'high',
      source_entity_type: 'defense',
      source_entity_id: 'demo-defense-record',
      read: false,
      archived: false,
      action_destination: '/habits',
      created_at: ago(66),
      updated_at: now,
    },
    {
      id: 'demo-notification-milestone',
      user_id: userId,
      type: 'mission_milestone',
      title: 'Mission milestone completed',
      body: 'A milestone on the “Build Oldwood” mission was marked complete. Quest progress is calculated from its tasks, so the parent quest has moved forward.',
      priority: 'normal',
      source_entity_type: 'mission',
      source_entity_id: 'demo-mission-backend',
      read: true,
      archived: false,
      action_destination: '/quests',
      created_at: ago(240),
      updated_at: now,
    },
    {
      id: 'demo-notification-focus',
      user_id: userId,
      type: 'focus_session',
      title: 'Deep work session logged',
      body: 'A 120-minute focus sprint was recorded in your calendar. The session remains editable from its source record; no XP is applied twice.',
      priority: 'low',
      source_entity_type: 'focus_session',
      source_entity_id: 'demo-focus-session',
      read: true,
      archived: false,
      action_destination: '/calendar',
      created_at: ago(1_440),
      updated_at: now,
    },
    {
      id: 'demo-notification-security',
      user_id: userId,
      type: 'security_session',
      title: 'Operator session authenticated',
      body: 'A sign-in to your account was verified. If this was not you, open the security record and review the session details and your account settings.',
      priority: 'critical',
      source_entity_type: 'security_log',
      source_entity_id: 'demo-security-session',
      read: true,
      archived: false,
      action_destination: null,
      created_at: ago(1_500),
      updated_at: now,
    },
    {
      id: 'demo-notification-sync',
      user_id: userId,
      type: 'system_sync',
      title: 'Device sync completed',
      body: 'Records saved on this device were uploaded. Existing records were matched before writing, so no duplicate entries were created.',
      priority: 'low',
      source_entity_type: 'system',
      source_entity_id: 'demo-sync-record',
      read: true,
      archived: false,
      action_destination: null,
      created_at: ago(2_880),
      updated_at: now,
    },
    {
      id: 'demo-notification-archived-review',
      user_id: userId,
      type: 'system_reminder',
      title: 'Weekly review is ready',
      body: 'Your weekly review window has opened. The review pulls from the records you already own; nothing is generated from external accounts.',
      priority: 'normal',
      source_entity_type: 'system',
      source_entity_id: 'demo-weekly-review',
      read: true,
      archived: true,
      action_destination: '/dashboard',
      created_at: ago(4_320),
      updated_at: now,
    },
    {
      id: 'demo-notification-archived-pr',
      user_id: userId,
      type: 'workout_record',
      title: 'Workout record saved',
      body: 'A completed workout was saved with its sets, loads and timestamps. Personal records are recalculated from the saved sets.',
      priority: 'normal',
      source_entity_type: 'workout',
      source_entity_id: 'demo-workout-session',
      read: true,
      archived: true,
      action_destination: '/workout',
      created_at: ago(7_200),
      updated_at: now,
    },
    {
      id: 'demo-notification-archived-habit',
      user_id: userId,
      type: 'habit_archive',
      title: 'A paused protocol was archived',
      body: 'The protocol and its check-in history remain available. Archiving removes it from active schedules without deleting past records.',
      priority: 'low',
      source_entity_type: 'habit',
      source_entity_id: 'demo-habit-archived',
      read: true,
      archived: true,
      action_destination: '/habits',
      created_at: ago(8_640),
      updated_at: now,
    },
  ];

  const settings = {
    ...defaultSettings(),
    timezone: localTimezone(),
  };

  return {
    version: SCHEMA_VERSION,
    notifications: rows,
    settings,
    subscriptions: defaultSubscriptions(),
  };
}

function load(userId: string): DemoDb {
  if (cache) return cache;
  if (isBrowser()) {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as DemoDb;
        if (parsed?.version === SCHEMA_VERSION && Array.isArray(parsed.notifications)) {
          cache = parsed;
          return cache;
        }
      }
    } catch {
      /* corrupt or blocked storage — reseed */
    }
  }
  cache = seed(userId);
  persist(cache);
  return cache;
}

function persist(db: DemoDb): void {
  cache = db;
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    /* storage full or blocked — in-memory still works */
  }
}

export function resetDemoNotifications(): void {
  cache = null;
  if (isBrowser()) {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }
}

export function getInbox(userId: string): {
  notifications: Notification[];
  settings: NotificationSettings;
  subscriptions: SubscriptionState;
} {
  const db = load(userId);
  return {
    notifications: db.notifications.filter(notification => notification.user_id === userId),
    settings: db.settings,
    subscriptions: db.subscriptions,
  };
}

function updateRows(
  userId: string,
  ids: string[],
  patch: Partial<Pick<Notification, 'read' | 'archived'>>,
): Notification[] {
  const db = load(userId);
  const idSet = new Set(ids);
  const updated: Notification[] = [];
  db.notifications = db.notifications.map(notification => {
    if (notification.user_id !== userId || !idSet.has(notification.id)) return notification;
    const next = { ...notification, ...patch, updated_at: isoString() };
    updated.push(next);
    return next;
  });
  persist(db);
  return updated;
}

export function setRead(userId: string, id: string, read: boolean): Notification | null {
  return updateRows(userId, [id], { read })[0] ?? null;
}

export function setReadMany(userId: string, ids: string[], read: boolean): Notification[] {
  return updateRows(userId, ids, { read });
}

export function setArchived(userId: string, id: string, archived: boolean): Notification | null {
  return updateRows(userId, [id], { archived })[0] ?? null;
}

export function setArchivedMany(userId: string, ids: string[], archived: boolean): Notification[] {
  return updateRows(userId, ids, { archived });
}

export function saveSettings(userId: string, settings: NotificationSettings): void {
  const db = load(userId);
  db.settings = settings;
  persist(db);
}

export function saveSubscriptions(userId: string, subscriptions: SubscriptionState): void {
  const db = load(userId);
  db.subscriptions = subscriptions;
  persist(db);
}
