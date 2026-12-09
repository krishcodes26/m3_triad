/**
 * Notification data layer — Supabase in live mode, local demo store in demo mode.
 *
 * Read/archive state is written to `notifications`. Channel and quiet-hours
 * preferences use `notification_preferences`, with a device-local fallback when
 * the hosted project is offline or has not applied that table yet. Subscription
 * categories are device-local by design: the current schema has no category
 * preference column, so the UI says so instead of implying cloud sync.
 */

import { supabase } from '@/lib/supabase';
import { isDemoMode } from '@/lib/demo';
import * as demo from '@/lib/demo/notifications';
import type { Notification, NotificationPreference } from '@/types/database';
import {
  defaultSettings, defaultSubscriptions, localTimezone,
  timeInputValue,
  type ChannelKey, type NotificationSettings, type SubscriptionState,
} from './types';

const CHANNELS: ChannelKey[] = ['in_app', 'push', 'email'];

export type PreferenceMode = 'demo' | 'cloud' | 'local';

export interface InboxSnapshot {
  notifications: Notification[];
  settings: NotificationSettings;
  subscriptions: SubscriptionState;
  source: 'demo' | 'cloud';
  preferenceMode: PreferenceMode;
}

export interface SavePreferencesResult {
  mode: 'demo' | 'cloud' | 'local';
  reason?: 'offline' | 'storage' | 'unsupported';
}

/* ── Device-local fallbacks ─────────────────────────────────────────────── */

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function settingsKey(userId: string): string {
  return `m3triad:notification-settings:${userId}`;
}

function subscriptionsKey(userId: string): string {
  return `m3triad:notification-subscriptions:${userId}`;
}

function readJson<T>(key: string): T | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): boolean {
  if (!isBrowser()) return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function writeLocalSettings(userId: string, settings: NotificationSettings): void {
  writeJson(settingsKey(userId), settings);
}

function readLocalSettings(userId: string): NotificationSettings | null {
  const saved = readJson<NotificationSettings>(settingsKey(userId));
  if (!saved) return null;
  const fallback = defaultSettings();
  return {
    channels: {
      in_app: saved.channels?.in_app ?? true,
      push: saved.channels?.push ?? false,
      email: saved.channels?.email ?? false,
    },
    quiet_hours_enabled: saved.quiet_hours_enabled ?? fallback.quiet_hours_enabled,
    quiet_hours_start: timeInputValue(saved.quiet_hours_start, fallback.quiet_hours_start),
    quiet_hours_end: timeInputValue(saved.quiet_hours_end, fallback.quiet_hours_end),
    timezone: saved.timezone || fallback.timezone,
    critical_bypass: saved.critical_bypass ?? true,
  };
}

function readLocalSubscriptions(userId: string): SubscriptionState {
  const fallback = defaultSubscriptions();
  const saved = readJson<SubscriptionState>(subscriptionsKey(userId));
  if (!saved?.categories) return fallback;

  const categories = { ...fallback.categories };
  for (const key of Object.keys(categories) as Array<keyof typeof categories>) {
    categories[key] = saved.categories[key] ?? true;
  }

  return {
    categories,
  };
}

/* ── Preferences ────────────────────────────────────────────────────────── */

type PreferenceRow = Pick<
  NotificationPreference,
  'channel' | 'enabled' | 'quiet_hours_start' | 'quiet_hours_end' | 'timezone'
>;

function settingsFromRows(rows: PreferenceRow[], fallback: NotificationSettings): NotificationSettings {
  const channels: Record<ChannelKey, boolean> = {
    in_app: true,
    push: false,
    email: false,
  };
  let quietStart: string | null = null;
  let quietEnd: string | null = null;
  let timezone = fallback.timezone;

  for (const row of rows) {
    const channel = row.channel as ChannelKey;
    if (CHANNELS.includes(channel)) channels[channel] = Boolean(row.enabled);
    if (row.quiet_hours_start) quietStart = timeInputValue(row.quiet_hours_start, fallback.quiet_hours_start);
    if (row.quiet_hours_end) quietEnd = timeInputValue(row.quiet_hours_end, fallback.quiet_hours_end);
    if (row.timezone) timezone = row.timezone;
  }

  const quietProvided = Boolean(quietStart || quietEnd);

  return {
    channels,
    quiet_hours_enabled: quietProvided,
    quiet_hours_start: quietStart ?? fallback.quiet_hours_start,
    quiet_hours_end: quietEnd ?? fallback.quiet_hours_end,
    timezone,
    critical_bypass: fallback.critical_bypass,
  };
}

async function loadPreferences(userId: string): Promise<{ settings: NotificationSettings; mode: 'cloud' | 'local' }> {
  const fallback = defaultSettings();
  const local = readLocalSettings(userId);

  try {
    const { data, error } = await supabase
      .from('notification_preferences')
      .select('channel, enabled, quiet_hours_start, quiet_hours_end, timezone')
      .eq('user_id', userId);

    if (error) throw error;

    if (!data || data.length === 0) {
      // No cloud rows yet. A device-local preference set is still a real user
      // preference and should not silently disappear.
      if (local) return { settings: local, mode: 'local' };
      return { settings: fallback, mode: 'cloud' };
    }

    const settings = settingsFromRows(data, { ...fallback, critical_bypass: local?.critical_bypass ?? true });
    return { settings, mode: 'cloud' };
  } catch {
    return { settings: local ?? fallback, mode: 'local' };
  }
}

/* ── Inbox ──────────────────────────────────────────────────────────────── */

export async function getInbox(userId: string): Promise<InboxSnapshot> {
  if (isDemoMode()) {
    const snapshot = demo.getInbox(userId);
    return {
      ...snapshot,
      source: 'demo',
      preferenceMode: 'demo',
    };
  }

  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('getInbox:', error);
    throw new Error(error.message || 'Could not load notifications.');
  }

  const { settings, mode } = await loadPreferences(userId);

  return {
    notifications: (data ?? []) as Notification[],
    settings,
    subscriptions: readLocalSubscriptions(userId),
    source: 'cloud',
    preferenceMode: mode,
  };
}

/* ── Read / archive state ───────────────────────────────────────────────── */

async function writeState(
  userId: string,
  ids: string[],
  patch: Partial<Pick<Notification, 'read' | 'archived'>>,
): Promise<Notification[]> {
  if (ids.length === 0) return [];

  if (isDemoMode()) {
    return 'read' in patch
      ? demo.setReadMany(userId, ids, Boolean(patch.read))
      : demo.setArchivedMany(userId, ids, Boolean(patch.archived));
  }

  const { data, error } = await supabase
    .from('notifications')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('user_id', userId)
    .in('id', ids)
    .select('*');

  if (error) {
    console.error('writeState:', error);
    throw new Error(error.message || 'Could not save that notification.');
  }

  return (data ?? []) as Notification[];
}

export function setRead(userId: string, ids: string[], read: boolean): Promise<Notification[]> {
  return writeState(userId, ids, { read });
}

export function setArchived(userId: string, ids: string[], archived: boolean): Promise<Notification[]> {
  return writeState(userId, ids, { archived });
}

/* ── Preferences and subscriptions ──────────────────────────────────────── */

function preferenceRows(userId: string, settings: NotificationSettings) {
  const start = settings.quiet_hours_enabled ? `${settings.quiet_hours_start}:00` : null;
  const end = settings.quiet_hours_enabled ? `${settings.quiet_hours_end}:00` : null;

  return CHANNELS.map(channel => ({
    user_id: userId,
    channel,
    enabled: settings.channels[channel],
    quiet_hours_start: start,
    quiet_hours_end: end,
    timezone: settings.timezone || localTimezone(),
    updated_at: new Date().toISOString(),
  }));
}

export async function savePreferences(
  userId: string,
  settings: NotificationSettings,
): Promise<SavePreferencesResult> {
  writeLocalSettings(userId, settings);

  if (isDemoMode()) {
    demo.saveSettings(userId, settings);
    return { mode: 'demo' };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { mode: 'local', reason: 'offline' };
  }

  try {
    const { error } = await supabase
      .from('notification_preferences')
      .upsert(preferenceRows(userId, settings), { onConflict: 'user_id,channel' });

    if (error) throw error;
    return { mode: 'cloud' };
  } catch (error) {
    console.error('savePreferences (saved on this device):', error);
    return { mode: 'local', reason: 'storage' };
  }
}

export function saveSubscriptions(userId: string, subscriptions: SubscriptionState): boolean {
  if (isDemoMode()) {
    demo.saveSubscriptions(userId, subscriptions);
    return true;
  }
  return writeJson(subscriptionsKey(userId), subscriptions);
}
