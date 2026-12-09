'use client';

/**
 * Notifications — source-linked inbox, priority dispatch and delivery
 * preferences.
 *
 * The screen never invents a second record store. Every card points at the
 * feature that owns it, and every count is derived from the records currently
 * loaded. Demo content is labelled as demo; live content only shows what the
 * account actually contains.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/providers';
import AppShell from '@/components/layouts/AppShell';
import { useDialogs } from '@/components/ui/DialogProvider';
import type { Notification } from '@/types/database';
import {
  getInbox, savePreferences, saveSubscriptions, setArchived, setRead,
} from './data';
import type { PreferenceMode } from './data';
import {
  CATEGORY_META, CATEGORY_ORDER, CHANNEL_META, PRIORITY_META,
  categoryLabel, channelEnabledCount, classifyNotification, destinationFor,
  destinationLabel, formatAbsoluteTime, formatClockTime, isHighPriority, isQuietNow,
  localTimezone, plural, priorityRank, quietStateLabel, relativeTime, sourceLabel,
  type ChannelKey, type NotificationCategory, type NotificationSettings,
  type SubscriptionState,
} from './types';
import {
  IconAlert, IconArchive, IconBell, IconBolt, IconBrain, IconCheck, IconCheckCheck,
  IconCheckCircle, IconClock, IconExternal, IconEye, IconFilter, IconFlag, IconInbox,
  IconInfo, IconLink, IconLock, IconMail, IconMonitor, IconMoon, IconRepeat, IconRotate,
  IconShield, IconSliders, IconTarget, IconX, IconWifiOff,
} from './icons';
import styles from './notifications.module.css';

type TabId = 'all' | 'unread' | 'archived';
type SortId = 'newest' | 'priority';
type PermissionState = NotificationPermission | 'unsupported';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'archived', label: 'Archived' },
];

const CATEGORY_ICON: Record<NotificationCategory, (props: { className?: string }) => JSX.Element> = {
  quests: IconFlag,
  missions: IconTarget,
  standards: IconRepeat,
  progression: IconBolt,
  focus: IconBrain,
  defense: IconShield,
  security: IconLock,
  system: IconInfo,
};

function permissionState(): PermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function cloneSettings(settings: NotificationSettings): NotificationSettings {
  return {
    ...settings,
    channels: { ...settings.channels },
  };
}

function cloneSubscriptions(subscriptions: SubscriptionState): SubscriptionState {
  return {
    categories: { ...subscriptions.categories },
  };
}

function categoryTone(category: NotificationCategory): string {
  return `cat_${category}`;
}

export default function NotificationsPage() {
  const router = useRouter();
  const { session, loading: authLoading, isDemo } = useAuth();
  const { confirm } = useDialogs();

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [savedSettings, setSavedSettings] = useState<NotificationSettings | null>(null);
  const [subscriptions, setSubscriptions] = useState<SubscriptionState | null>(null);
  const [savedSubscriptions, setSavedSubscriptions] = useState<SubscriptionState | null>(null);
  const [preferenceMode, setPreferenceMode] = useState<PreferenceMode>('cloud');
  const [dataSource, setDataSource] = useState<'demo' | 'cloud'>('cloud');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [online, setOnline] = useState(() => !isOffline());
  const [tab, setTab] = useState<TabId>('all');
  const [category, setCategory] = useState<'all' | NotificationCategory>('all');
  const [sortBy, setSortBy] = useState<SortId>('newest');
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [detail, setDetail] = useState<Notification | null>(null);
  const [toast, setToast] = useState<{ id: number; type: 'success' | 'error'; message: string } | null>(null);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [permission, setPermission] = useState<PermissionState>('default');
  const [testSent, setTestSent] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const preferencesRef = useRef<HTMLElement | null>(null);
  const detailCloseRef = useRef<HTMLButtonElement | null>(null);
  const detailTriggerRef = useRef<HTMLElement | null>(null);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ id: Date.now(), type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3600);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!authLoading && !session) router.push('/auth/login');
  }, [authLoading, session, router]);

  useEffect(() => {
    setPermission(permissionState());
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  const load = useCallback(async () => {
    if (!session?.user.id) return;
    setLoading(true);
    setError('');
    try {
      const snapshot = await getInbox(session.user.id);
      setNotifications(snapshot.notifications);
      setSettings(cloneSettings(snapshot.settings));
      setSavedSettings(cloneSettings(snapshot.settings));
      setSubscriptions(cloneSubscriptions(snapshot.subscriptions));
      setSavedSubscriptions(cloneSubscriptions(snapshot.subscriptions));
      setPreferenceMode(snapshot.preferenceMode);
      setDataSource(snapshot.source);
      setSelected(new Set());
    } catch (loadError) {
      console.error(loadError);
      setError(isOffline()
        ? 'You are offline and this inbox has not been cached yet. Reconnect, then retry.'
        : 'Could not load the notification inbox. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [session?.user.id]);

  useEffect(() => {
    if (session) void load();
  }, [session, load]);

  useEffect(() => {
    if (!detail) return;
    const trigger = detailTriggerRef.current;
    const timer = setTimeout(() => detailCloseRef.current?.focus(), 30);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setDetail(null);
      }
    };
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = originalOverflow;
      if (trigger && document.contains(trigger)) trigger.focus();
    };
  }, [detail?.id]);

  /* ── Derived collections ─────────────────────────────────────────────── */

  const active = useMemo(() => notifications.filter(item => !item.archived), [notifications]);
  const unread = useMemo(() => active.filter(item => !item.read), [active]);
  const archived = useMemo(() => notifications.filter(item => item.archived), [notifications]);

  const statusPool = tab === 'all' ? active : tab === 'unread' ? unread : archived;

  const categoryCounts = useMemo(() => {
    const counts = CATEGORY_ORDER.reduce((acc, key) => {
      acc[key] = 0;
      return acc;
    }, {} as Record<NotificationCategory, number>);
    for (const item of statusPool) counts[classifyNotification(item)] += 1;
    return counts;
  }, [statusPool]);

  // Subscription counts describe the whole loaded inbox, not the status tab:
  // the preference applies to future records in that category.
  const totalCategoryCounts = useMemo(() => {
    const counts = CATEGORY_ORDER.reduce((acc, key) => {
      acc[key] = 0;
      return acc;
    }, {} as Record<NotificationCategory, number>);
    for (const item of notifications) counts[classifyNotification(item)] += 1;
    return counts;
  }, [notifications]);

  const visible = useMemo(() => {
    const filtered = category === 'all'
      ? statusPool
      : statusPool.filter(item => classifyNotification(item) === category);

    return [...filtered].sort((a, b) => {
      if (sortBy === 'priority') {
        const priorityDelta = priorityRank(a.priority) - priorityRank(b.priority);
        if (priorityDelta !== 0) return priorityDelta;
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [statusPool, category, sortBy]);

  const allVisibleSelected = visible.length > 0 && visible.every(item => selected.has(item.id));
  const someVisibleSelected = visible.some(item => selected.has(item.id));
  const visibleKey = visible.map(item => item.id).join('|');

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected && !allVisibleSelected;
    }
  }, [visibleKey, someVisibleSelected, allVisibleSelected]);

  // Never carry a hidden selection into another status tab or category: bulk
  // actions always operate on what the user can currently see.
  useEffect(() => {
    setSelected(new Set());
  }, [tab, category]);

  const readCount = active.filter(item => item.read).length;
  const archivedUnread = archived.filter(item => !item.read).length;
  const readPct = active.length ? Math.round((readCount / active.length) * 100) : null;
  const activeChannels = settings ? channelEnabledCount(settings) : 0;
  const enabledSubscriptions = subscriptions
    ? CATEGORY_ORDER.filter(key => subscriptions.categories[key]).length
    : 0;
  const detectedTimezone = localTimezone();
  const quietNow = settings ? isQuietNow(settings, now) : false;

  const dirty = Boolean(
    settings
    && savedSettings
    && subscriptions
    && savedSubscriptions
    && (
      JSON.stringify(settings) !== JSON.stringify(savedSettings)
      || JSON.stringify(subscriptions) !== JSON.stringify(savedSubscriptions)
    ),
  );

  const mutationsDisabled = !isDemo && !online;

  /* ── Mutations ───────────────────────────────────────────────────────── */

  const changeRead = useCallback(async (
    ids: string[],
    read: boolean,
    successMessage?: string,
  ): Promise<boolean> => {
    if (!session?.user.id || ids.length === 0) return false;
    if (!isDemo && !online) {
      showToast('error', 'You are offline. Read state will be editable when you reconnect.');
      return false;
    }

    const busyKey = ids.length === 1 ? `read:${ids[0]}` : 'read:bulk';
    setBusy(busyKey);
    try {
      const updated = await setRead(session.user.id, ids, read);
      if (updated.length === 0 && !isDemo) throw new Error('No notification rows were updated.');
      const byId = new Map(updated.map(item => [item.id, item]));
      setNotifications(current => current.map(item => byId.get(item.id) ?? item));
      if (successMessage) showToast('success', successMessage);
      return true;
    } catch (mutationError) {
      console.error(mutationError);
      showToast('error', 'Could not save that change. Try again.');
      return false;
    } finally {
      setBusy(null);
    }
  }, [session?.user.id, isDemo, online, showToast]);

  const changeArchived = useCallback(async (
    ids: string[],
    nextArchived: boolean,
  ): Promise<boolean> => {
    if (!session?.user.id || ids.length === 0) return false;
    if (!isDemo && !online) {
      showToast('error', 'You are offline. Archiving will be available when you reconnect.');
      return false;
    }

    const busyKey = ids.length === 1 ? `archive:${ids[0]}` : 'archive:bulk';
    setBusy(busyKey);
    try {
      const updated = await setArchived(session.user.id, ids, nextArchived);
      if (updated.length === 0 && !isDemo) throw new Error('No notification rows were updated.');
      const byId = new Map(updated.map(item => [item.id, item]));
      setNotifications(current => current.map(item => byId.get(item.id) ?? item));
      return true;
    } catch (mutationError) {
      console.error(mutationError);
      showToast('error', 'Could not archive that record. Try again.');
      return false;
    } finally {
      setBusy(null);
    }
  }, [session?.user.id, isDemo, online, showToast]);

  async function markAllRead() {
    const ids = unread.map(item => item.id);
    if (ids.length === 0) return;
    const ok = await changeRead(ids, true);
    if (ok) {
      showToast('success', `${ids.length} ${plural(ids.length, 'notification')} marked as read.`);
    }
  }

  async function archiveSelected() {
    const ids = [...selected];
    if (ids.length === 0) return;
    const restoring = tab === 'archived';

    const confirmed = await confirm({
      title: restoring ? 'Restore selected records?' : 'Archive selected records?',
      message: restoring
        ? <>Returning {ids.length} {plural(ids.length, 'record')} puts them back in the active inbox. Their read state is unchanged.</>
        : <>Archiving {ids.length} {plural(ids.length, 'record')} removes them from the active inbox. This is reversible from the Archived tab; nothing is deleted.</>,
      confirmLabel: restoring ? 'Restore records' : 'Archive records',
      tone: 'default',
    });
    if (!confirmed) return;

    const ok = await changeArchived(ids, !restoring);
    if (ok) {
      setSelected(new Set());
      showToast(
        'success',
        restoring
          ? `${ids.length} ${plural(ids.length, 'record')} restored to the inbox.`
          : `${ids.length} ${plural(ids.length, 'record')} archived. You can restore them from the Archived tab.`,
      );
    }
  }

  async function toggleRead(item: Notification) {
    const next = !item.read;
    const ok = await changeRead([item.id], next, next ? 'Marked as read.' : 'Marked as unread.');
    if (ok) {
      setDetail(current => current && current.id === item.id ? { ...current, read: next } : current);
    }
  }

  async function toggleArchive(item: Notification) {
    const next = !item.archived;
    const ok = await changeArchived([item.id], next);
    if (!ok) return;
    setDetail(current => current && current.id === item.id ? { ...current, archived: next } : current);
    showToast(
      'success',
      next
        ? 'Archived. You can restore it from the Archived tab.'
        : 'Restored to the active inbox.',
    );
  }

  async function ensureRead(item: Notification) {
    if (item.read) return true;
    const ok = await changeRead([item.id], true);
    if (ok) {
      setDetail(current => current && current.id === item.id ? { ...current, read: true } : current);
    }
    return ok;
  }

  async function openNotification(item: Notification) {
    const destination = destinationFor(item);
    if (!destination) {
      detailTriggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const markedRead = await ensureRead(item);
      setDetail({ ...item, read: item.read || markedRead });
      return;
    }
    setDetail(null);
    if (destination.external) {
      // Open from the click itself so the browser does not treat the new tab as
      // a blocked popup; the read update continues in this tab.
      window.open(destination.href, '_blank', 'noopener,noreferrer');
      void ensureRead(item);
      return;
    }
    await ensureRead(item);
    router.push(destination.href);
  }

  async function showDetails(item: Notification) {
    detailTriggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    await ensureRead(item);
    setDetail({ ...item, read: true });
  }

  function toggleSelectAll() {
    setSelected(current => {
      const next = new Set(current);
      if (allVisibleSelected) {
        visible.forEach(item => next.delete(item.id));
      } else {
        visible.forEach(item => next.add(item.id));
      }
      return next;
    });
  }

  function toggleSelected(id: string) {
    setSelected(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /* ── Preferences ─────────────────────────────────────────────────────── */

  function updateChannel(channel: ChannelKey, enabled: boolean) {
    setSettings(current => current
      ? { ...current, channels: { ...current.channels, [channel]: enabled } }
      : current);
  }

  function updateSubscription(key: NotificationCategory) {
    setSubscriptions(current => current
      ? {
          ...current,
          categories: { ...current.categories, [key]: !current.categories[key] },
        }
      : current);
  }

  async function requestPermission() {
    if (!('Notification' in window)) {
      setPermission('unsupported');
      showToast('error', 'This browser does not support alert permissions.');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === 'granted') {
        showToast('success', 'Browser alerts allowed. Turn on the channel, then save the configuration.');
      } else if (result === 'denied') {
        showToast('error', 'Browser alerts were blocked. Enable them for this site in browser settings.');
      }
    } catch {
      showToast('error', 'The browser could not request alert permission.');
    }
  }

  function sendTestAlert() {
    if (permission !== 'granted') return;
    try {
      new Notification('M3 Triad — browser alert test', {
        body: 'This alert came from the open M3 Triad tab. No email or background push is configured.',
        tag: 'm3-triad-alert-test',
      });
      setTestSent(true);
      showToast('success', 'Test alert sent to this browser.');
    } catch {
      showToast('error', 'The browser could not show a test alert.');
    }
  }

  async function saveConfiguration() {
    if (!session?.user.id || !settings || !subscriptions) return;

    if (settings.quiet_hours_enabled && settings.quiet_hours_start === settings.quiet_hours_end) {
      setSettingsError('Quiet hours need a different start and end time.');
      showToast('error', 'Quiet hours need a different start and end time.');
      return;
    }
    setSettingsError('');
    setSavingPreferences(true);

    try {
      const result = await savePreferences(session.user.id, settings);
      const subscriptionsSaved = saveSubscriptions(session.user.id, subscriptions);
      setPreferenceMode(result.mode);
      setSavedSettings(cloneSettings(settings));
      setSavedSubscriptions(cloneSubscriptions(subscriptions));

      if (!subscriptionsSaved) {
        showToast('error', 'Channel preferences saved, but category choices could not be stored on this device.');
        return;
      }

      if (result.mode === 'cloud') {
        showToast('success', 'Notification configuration saved to your account.');
      } else if (result.mode === 'demo') {
        showToast('success', 'Demo configuration saved on this device.');
      } else if (result.reason === 'offline') {
        showToast('success', 'Configuration saved on this device. Cloud preferences were not updated while offline.');
      } else {
        showToast('success', 'Configuration saved on this device. Cloud preference sync is unavailable.');
      }
    } finally {
      setSavingPreferences(false);
    }
  }

  function focusPreferences() {
    preferencesRef.current?.scrollIntoView({ block: 'start' });
    window.setTimeout(() => preferencesRef.current?.focus(), 40);
  }

  /* ── Render helpers ──────────────────────────────────────────────────── */

  const tabCount = (id: TabId): number => {
    if (id === 'all') return active.length;
    if (id === 'unread') return unread.length;
    return archived.length;
  };

  const settingsReady = Boolean(settings && subscriptions);
  const statusDescription = tab === 'all'
    ? 'Active inbox'
    : tab === 'unread'
      ? 'Unread only'
      : 'Archived records';

  if (authLoading) return null;
  if (!session) return null;

  return (
    <AppShell>
      <div className={styles.page}>
        {!online && (
          <div className={styles.offlineBanner} role="status">
            <IconWifiOff className={styles.offlineIcon} />
            <div>
              <strong>You are offline.</strong>{' '}
              {isDemo
                ? 'The demo inbox is stored on this device, so it remains fully usable.'
                : 'The inbox stays readable. Read and archive changes are paused until you reconnect.'}
            </div>
            <button type="button" className="btn-secondary" onClick={() => void load()} disabled={loading}>
              {loading ? 'Retrying…' : 'Retry'}
            </button>
          </div>
        )}

        {/* ── Header ────────────────────────────────────────────────────── */}
        <header className={styles.headerCard}>
          <div className={styles.headerTop}>
            <div className={styles.headerCopy}>
              <span className={styles.eyebrow}>
                <span className={styles.eyebrowDot} aria-hidden />
                Transmission hub <span className={styles.eyebrowSep}>//</span> source-linked inbox
              </span>
              <h1 className={styles.pageTitle}>Notifications</h1>
              <p className={styles.pageSubtitle}>
                One chronological record of what needs your attention. Every item keeps its source,
                timestamp and destination, so you can act without guessing where the record lives.
              </p>
              <div className={styles.headerMeta}>
                <span className={styles.metaChip}><IconClock /> {settings?.timezone ?? detectedTimezone}</span>
                <span className={styles.metaChip}><IconLink /> {active.length} active {plural(active.length, 'record')}</span>
                <span className={styles.metaChip}><IconShield /> Source records stay in their owning feature</span>
              </div>
            </div>

            <div className={styles.headerActions}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void markAllRead()}
                disabled={unread.length === 0 || busy !== null || mutationsDisabled}
                title="Marks every unread notification in the active inbox as read."
              >
                <IconCheckCheck /> Mark all as read
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void archiveSelected()}
                disabled={selected.size === 0 || busy !== null || mutationsDisabled}
              >
                {tab === 'archived' ? <IconRotate /> : <IconArchive />}
                {tab === 'archived' ? 'Restore selected' : 'Archive selected'}
                {selected.size > 0 ? ` (${selected.size})` : ''}
              </button>
              <button type="button" className="btn-primary" onClick={focusPreferences}>
                <IconSliders /> Preferences
              </button>
            </div>
          </div>

          <section className={styles.kpiGrid} aria-label="Inbox summary">
            <article className={styles.kpi}>
              <div className={styles.kpiTop}>
                <span className={styles.kpiLabel}>Unread transmissions</span>
                <span className={styles.kpiIcon}><IconInbox /></span>
              </div>
              <div className={styles.kpiValueRow}>
                <span className={`${styles.kpiValue} display-kpi`}>{loading ? '—' : unread.length}</span>
                <span className={styles.kpiDivider}>/</span>
                <span className={styles.kpiTotal}>{loading ? '—' : active.length}</span>
                <span className={styles.kpiUnit}>{plural(active.length, 'record')}</span>
              </div>
              <div
                className={styles.kpiTrack}
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={active.length || 1}
                aria-valuenow={unread.length}
                aria-label={loading ? 'Unread count loading' : `${unread.length} unread of ${active.length} active notifications`}
              >
                <span
                  className={styles.kpiFillPurple}
                  style={{ width: `${active.length ? Math.round((unread.length / active.length) * 100) : 0}%` }}
                />
              </div>
              <div className={styles.kpiFoot}>
                <span>Pending attention</span>
                <span className={styles.kpiFootAccent}>active inbox only</span>
              </div>
            </article>

            <article className={styles.kpi}>
              <div className={styles.kpiTop}>
                <span className={styles.kpiLabel}>Read rate</span>
                <span className={styles.kpiIcon}><IconCheckCircle /></span>
              </div>
              <div className={styles.kpiValueRow}>
                <span className={`${styles.kpiValue} display-kpi`}>{loading || readPct == null ? '—' : readPct}</span>
                {readPct != null && <span className={styles.kpiUnitLarge}>%</span>}
              </div>
              <div
                className={styles.kpiTrack}
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={readPct ?? 0}
                aria-label={readPct == null ? 'Read rate unavailable' : `${readPct}% of active notifications are read`}
              >
                <span className={styles.kpiFillGreen} style={{ width: `${readPct ?? 0}%` }} />
              </div>
              <div className={styles.kpiFoot}>
                <span>Read ÷ active records</span>
                <span className={styles.kpiFootAccent}>{archived.length} archived</span>
              </div>
            </article>

            <article className={styles.kpi}>
              <div className={styles.kpiTop}>
                <span className={styles.kpiLabel}>Quiet hours</span>
                <span className={styles.kpiIcon}><IconMoon /></span>
              </div>
              <div className={styles.kpiValueRow}>
                <span className={`${styles.kpiValue} display-kpi`}>
                  {settings?.quiet_hours_enabled
                    ? `${settings.quiet_hours_start}–${settings.quiet_hours_end}`
                    : 'Off'}
                </span>
              </div>
              <div className={styles.kpiFoot}>
                <span>{settings?.timezone ?? detectedTimezone}</span>
                <span className={quietNow ? styles.kpiFootAmber : styles.kpiFootAccent}>
                  {settings ? quietStateLabel(settings, now) : '—'}
                </span>
              </div>
              <div className={styles.kpiChipRow}>
                <span className={quietNow ? styles.kpiChipAmber : styles.kpiChipNeutral}>
                  {quietNow ? 'Quiet now' : settings?.quiet_hours_enabled ? 'Scheduled' : 'Disabled'}
                </span>
                <span className={styles.kpiChipNeutral}>{activeChannels} {plural(activeChannels, 'channel')} on</span>
              </div>
            </article>

            <article className={styles.kpi}>
              <div className={styles.kpiTop}>
                <span className={styles.kpiLabel}>Archived records</span>
                <span className={styles.kpiIcon}><IconArchive /></span>
              </div>
              <div className={styles.kpiValueRow}>
                <span className={`${styles.kpiValue} display-kpi`}>{loading ? '—' : archived.length}</span>
                <span className={styles.kpiUnitLarge}>{plural(archived.length, 'record')}</span>
              </div>
              <div className={styles.kpiFoot}>
                <span>Restorable · not deleted</span>
                <span className={styles.kpiFootAccent}>{archivedUnread} unread</span>
              </div>
              <div className={styles.kpiChipRow}>
                <span className={styles.kpiChipGreen}><IconShield /> Zero-shame archive</span>
              </div>
            </article>
          </section>
        </header>

        <div className={styles.layout}>
          {/* ── Primary workflow ─────────────────────────────────────────── */}
          <main className={styles.mainCol}>
            <section className={styles.inboxPanel} aria-labelledby="inbox-heading">
              <h2 id="inbox-heading" className="visually-hidden">Notification inbox</h2>

              <div className={styles.inboxTop}>
                <div
                  className={styles.tabs}
                  role="tablist"
                  aria-label="Notification status"
                  onKeyDown={event => {
                    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
                    event.preventDefault();
                    const currentIndex = TABS.findIndex(item => item.id === tab);
                    const delta = event.key === 'ArrowRight' ? 1 : -1;
                    const nextIndex = (currentIndex + delta + TABS.length) % TABS.length;
                    const nextTab = TABS[nextIndex];
                    setTab(nextTab.id);
                    document.getElementById(`notif-tab-${nextTab.id}`)?.focus();
                  }}
                >
                  {TABS.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      id={`notif-tab-${item.id}`}
                      aria-selected={tab === item.id}
                      aria-controls="notification-list"
                      tabIndex={tab === item.id ? 0 : -1}
                      className={`${styles.tab} ${tab === item.id ? styles.tabActive : ''}`}
                      onClick={() => setTab(item.id)}
                    >
                      {item.label}
                      <span className={styles.tabCount}>{loading ? '—' : tabCount(item.id)}</span>
                    </button>
                  ))}
                </div>

                <label className={styles.selectAll}>
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    className={styles.checkbox}
                    checked={allVisibleSelected}
                    onChange={toggleSelectAll}
                    disabled={visible.length === 0}
                  />
                  <span>Select all</span>
                </label>
              </div>

              <div className={styles.filterBar}>
                <div className={styles.filterGroup} role="group" aria-label="Filter by notification category">
                  <button
                    type="button"
                    className={`${styles.filterChip} ${category === 'all' ? styles.filterChipActive : ''}`}
                    onClick={() => setCategory('all')}
                    aria-pressed={category === 'all'}
                  >
                    <IconFilter className={styles.filterIcon} />
                    All types
                    <span className={styles.filterCount}>{statusPool.length}</span>
                  </button>
                  {CATEGORY_ORDER.map(key => {
                    const Icon = CATEGORY_ICON[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        className={`${styles.filterChip} ${category === key ? styles.filterChipActive : ''} ${styles[categoryTone(key)]}`}
                        onClick={() => setCategory(key)}
                        aria-pressed={category === key}
                      >
                        <Icon className={styles.filterIcon} />
                        {CATEGORY_META[key].short}
                        <span className={styles.filterCount}>{categoryCounts[key]}</span>
                      </button>
                    );
                  })}
                </div>

                <label className={styles.sortWrap}>
                  <span className={styles.sortLabel}>Sort</span>
                  <select
                    className={styles.sortSelect}
                    value={sortBy}
                    onChange={event => setSortBy(event.target.value as SortId)}
                    aria-label="Sort notifications"
                  >
                    <option value="newest">Newest first</option>
                    <option value="priority">Priority first</option>
                  </select>
                </label>
              </div>

              <div className={styles.listMeta}>
                <span className={styles.listMetaText}>
                  {error
                    ? 'Inbox unavailable'
                    : loading
                      ? 'Loading inbox…'
                      : `${visible.length} ${plural(visible.length, 'record')} · ${statusDescription}${category === 'all' ? '' : ` · ${categoryLabel(category)}`}`}
                </span>
                <span className={styles.dataBadge}>
                  {dataSource === 'demo' ? 'Demo inbox · local data' : 'Live inbox · your account'}
                </span>
              </div>

              {error && (
                <div className={styles.errorState} role="alert">
                  <span className={styles.errorIcon}><IconAlert /></span>
                  <div>
                    <strong>Inbox unavailable</strong>
                    <p>{error}</p>
                  </div>
                  <button type="button" className="btn-secondary" onClick={() => void load()} disabled={loading}>
                    {loading ? 'Retrying…' : 'Retry'}
                  </button>
                </div>
              )}

              <div id="notification-list" role="tabpanel" aria-labelledby={`notif-tab-${tab}`}>
              {error ? null : loading ? (
                <div className={styles.skeletonList} aria-label="Loading notifications" aria-busy="true">
                  {[1, 2, 3].map(index => (
                    <div className={styles.skeletonCard} key={index}>
                      <span className={styles.skeletonLine} style={{ width: '34%' }} />
                      <span className={styles.skeletonLine} style={{ width: '72%', height: 18 }} />
                      <span className={styles.skeletonLine} style={{ width: '88%' }} />
                      <span className={styles.skeletonLine} style={{ width: '45%' }} />
                    </div>
                  ))}
                </div>
              ) : visible.length === 0 ? (
                <div className={styles.emptyState}>
                  <span className={styles.emptyIcon}>
                    {tab === 'archived' ? <IconArchive /> : <IconBell />}
                  </span>
                  <h3>
                    {notifications.length === 0
                      ? 'No notifications yet'
                      : category !== 'all'
                        ? 'No records in this category'
                        : tab === 'archived'
                          ? 'No archived records'
                          : tab === 'unread'
                            ? 'Nothing is waiting on you'
                            : 'This view is clear'}
                  </h3>
                  <p>
                    {notifications.length === 0
                      ? 'Nothing has been recorded for this account yet. This inbox only shows notification records that a feature writes; it does not generate sample activity in live mode.'
                      : category !== 'all'
                        ? 'Switch back to all types, or pick another category. Counts only include records in the current status tab.'
                        : tab === 'archived'
                          ? 'Archived records stay restorable. Nothing in this inbox is permanently deleted by archiving.'
                          : 'Every record in this tab has been read or archived. New activity will appear here with its source and timestamp.'}
                  </p>
                  <div className={styles.emptyActions}>
                    {category !== 'all' && notifications.length > 0 ? (
                      <button type="button" className="btn-primary" onClick={() => setCategory('all')}>
                        Clear category filter
                      </button>
                    ) : (
                      <button type="button" className="btn-primary" onClick={focusPreferences}>
                        <IconSliders /> Open preferences
                      </button>
                    )}
                    {notifications.length === 0 && (
                      <Link href="/dashboard" className="btn-secondary">
                        Go to dashboard
                      </Link>
                    )}
                  </div>
                </div>
              ) : (
                <ul className={styles.list}>
                  {visible.map(item => {
                    const itemCategory = classifyNotification(item);
                    const CategoryIcon = CATEGORY_ICON[itemCategory];
                    const priority = PRIORITY_META[item.priority];
                    const high = isHighPriority(item.priority);
                    const destination = destinationFor(item);
                    const itemSelected = selected.has(item.id);
                    const isBusy = busy === `read:${item.id}` || busy === `archive:${item.id}`;

                    return (
                      <li
                        key={item.id}
                        className={[
                          styles.notif,
                          item.read ? styles.notifRead : styles.notifUnread,
                          high ? styles.notifHigh : '',
                          itemSelected ? styles.notifSelected : '',
                        ].filter(Boolean).join(' ')}
                        data-category={itemCategory}
                      >
                        <div className={styles.notifTop}>
                          <label className={styles.checkLabel}>
                            <input
                              type="checkbox"
                              className={styles.checkbox}
                              checked={itemSelected}
                              onChange={() => toggleSelected(item.id)}
                              aria-label={`Select notification: ${item.title}`}
                            />
                          </label>

                          <div className={styles.chips}>
                            <span className={styles.categoryChip}>
                              <CategoryIcon className={styles.chipIcon} />
                              {CATEGORY_META[itemCategory].label}
                            </span>
                            <span className={styles.sourceChip}>{sourceLabel(item.source_entity_type)}</span>
                            {high && (
                              <span className={`${styles.priorityChip} ${item.priority === 'critical' ? styles.priorityCritical : styles.priorityHigh}`}>
                                <IconAlert className={styles.chipIcon} />
                                {priority.label}
                              </span>
                            )}
                            <span className={item.read ? styles.readChip : styles.unreadChip}>
                              {item.read ? 'Read' : 'Unread'}
                            </span>
                          </div>

                          <time className={styles.time} dateTime={item.created_at} title={formatAbsoluteTime(item.created_at, settings?.timezone)}>
                            {relativeTime(item.created_at, now.getTime())}
                          </time>
                        </div>

                        <div className={styles.notifMain}>
                          <span className={styles.iconBox} aria-hidden>
                            <CategoryIcon />
                          </span>
                          <div className={styles.notifContent}>
                            <h3 className={styles.notifTitle}>
                              <button
                                type="button"
                                className={styles.titleButton}
                                onClick={() => void openNotification(item)}
                                disabled={isBusy}
                              >
                                {item.title}
                              </button>
                            </h3>
                            <p className={styles.body}>{item.body ?? 'No preview text was attached to this record.'}</p>
                            <div className={styles.sourceLine}>
                              <span className={styles.sourceItem}>
                                <IconLink /> Source: {sourceLabel(item.source_entity_type)}
                              </span>
                              <span className={styles.sourceItem}>
                                <IconClock /> {formatAbsoluteTime(item.created_at, settings?.timezone)}
                              </span>
                              <span className={styles.sourceItem}>
                                <IconExternal /> {destinationLabel(item)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className={styles.actions}>
                          <button
                            type="button"
                            className={`btn-primary ${styles.actionPrimary}`}
                            onClick={() => void openNotification(item)}
                            disabled={isBusy}
                          >
                            {destination ? <IconExternal /> : <IconEye />}
                            {destination ? `Open ${sourceLabel(item.source_entity_type).replace(/ record| log| session/i, '').toLowerCase()}` : 'View details'}
                          </button>
                          <button
                            type="button"
                            className={`btn-secondary ${styles.actionSecondary}`}
                            onClick={() => void showDetails(item)}
                          >
                            <IconInfo /> Details
                          </button>
                          <button
                            type="button"
                            className={`btn-secondary ${styles.actionSecondary}`}
                            onClick={() => void toggleRead(item)}
                            disabled={isBusy}
                          >
                            {item.read ? <IconMail /> : <IconCheck />}
                            {item.read ? 'Mark unread' : 'Mark read'}
                          </button>
                          <button
                            type="button"
                            className={`btn-secondary ${styles.actionSecondary}`}
                            onClick={() => void toggleArchive(item)}
                            disabled={isBusy}
                          >
                            {item.archived ? <IconRotate /> : <IconArchive />}
                            {item.archived ? 'Restore' : 'Archive'}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              </div>

              <footer className={styles.inboxFoot}>
                <span><IconInfo /> Counts describe the records loaded in this session, not lifetime totals.</span>
                <span>{archived.length} archived · archive is reversible</span>
              </footer>
            </section>
          </main>

          {/* ── Delivery preferences ─────────────────────────────────────── */}
          <aside
            className={styles.rail}
            aria-label="Notification preferences"
            ref={preferencesRef}
            tabIndex={-1}
          >
            <section className={styles.railPanel} aria-labelledby="channels-heading">
              <div className={styles.panelHeader}>
                <span id="channels-heading" className={styles.panelLabel}>
                  <IconBell /> Channels &amp; delivery
                </span>
                <span className={styles.panelStatus}>
                  {activeChannels} {plural(activeChannels, 'channel')} on
                </span>
              </div>
              <div className={styles.panelBody}>
                <div className={styles.channelRow}>
                  <span className={styles.channelIcon}><IconMonitor /></span>
                  <div className={styles.channelInfo}>
                    <span className={styles.channelName}>{CHANNEL_META.in_app.label}</span>
                    <p className={styles.channelMeta}>{CHANNEL_META.in_app.description}</p>
                    <span className={styles.alwaysOn}>Always on while signed in</span>
                  </div>
                  <span className={styles.alwaysOnChip}>On</span>
                </div>

                <div className={styles.channelRow}>
                  <span className={styles.channelIcon}><IconBell /></span>
                  <div className={styles.channelInfo}>
                    <span className={styles.channelName}>{CHANNEL_META.push.label}</span>
                    <p className={styles.channelMeta}>{CHANNEL_META.push.description}</p>
                    <span className={styles.channelState}>
                      {permission === 'unsupported'
                        ? 'This browser does not support alerts.'
                        : permission === 'denied'
                          ? 'Blocked in browser settings.'
                          : permission === 'granted'
                            ? testSent ? 'Test alert delivered this session.' : 'Permission granted.'
                            : 'Permission not requested.'}
                    </span>
                    {permission === 'default' && (
                      <button type="button" className={styles.inlineBtn} onClick={() => void requestPermission()}>
                        Request permission
                      </button>
                    )}
                    {permission === 'denied' && (
                      <span className={styles.channelHelp}>
                        Allow notifications for this site in browser settings, then reload.
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings?.channels.push ?? false}
                    aria-label="Browser alerts"
                    className={`${styles.switch} ${settings?.channels.push ? styles.switchOn : ''}`}
                    onClick={() => updateChannel('push', !(settings?.channels.push ?? false))}
                    disabled={!settingsReady || permission !== 'granted'}
                  >
                    <span className={styles.switchThumb} aria-hidden />
                  </button>
                </div>

                <div className={styles.channelActions}>
                  <button
                    type="button"
                    className={`btn-secondary ${styles.compactBtn}`}
                    onClick={sendTestAlert}
                    disabled={permission !== 'granted' || !settings?.channels.push}
                  >
                    <IconBell /> Send test alert
                  </button>
                  <span className={styles.channelHelp}>
                    Delivered by this open tab only; no background push is configured.
                  </span>
                </div>

                <div className={`${styles.channelRow} ${styles.channelRowMuted}`}>
                  <span className={styles.channelIcon}><IconMail /></span>
                  <div className={styles.channelInfo}>
                    <span className={styles.channelName}>{CHANNEL_META.email.label}</span>
                    <p className={styles.channelMeta}>{CHANNEL_META.email.description}</p>
                    <span className={styles.channelStateRed}>
                      Not connected · no email provider is configured in this build.
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={false}
                    aria-label="Daily email brief (not available)"
                    className={styles.switch}
                    disabled
                  >
                    <span className={styles.switchThumb} aria-hidden />
                  </button>
                </div>
              </div>
              <div className={styles.panelFoot}>
                <span><IconInfo /> Status reflects this browser and account only.</span>
              </div>
            </section>

            <section className={styles.railPanel} aria-labelledby="quiet-heading">
              <div className={styles.panelHeader}>
                <span id="quiet-heading" className={styles.panelLabel}>
                  <IconMoon /> Quiet hours
                </span>
                <span className={quietNow ? styles.panelStatusAmber : styles.panelStatus}>
                  {quietNow ? 'Active now' : settings?.quiet_hours_enabled ? 'Scheduled' : 'Off'}
                </span>
              </div>
              <div className={styles.panelBody}>
                <div className={styles.safeRow}>
                  <div>
                    <span className={styles.channelName}>Suppress non-critical alerts</span>
                    <p className={styles.channelMeta}>
                      Inbox records are never delayed or deleted. This window only applies when a channel
                      can deliver an alert.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings?.quiet_hours_enabled ?? false}
                    aria-label="Quiet hours"
                    className={`${styles.switch} ${settings?.quiet_hours_enabled ? styles.switchOn : ''}`}
                    onClick={() => setSettings(current => current
                      ? { ...current, quiet_hours_enabled: !current.quiet_hours_enabled }
                      : current)}
                    disabled={!settingsReady}
                  >
                    <span className={styles.switchThumb} aria-hidden />
                  </button>
                </div>

                <div className={styles.fieldGrid}>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Start sleep</span>
                    <input
                      type="time"
                      className={styles.fieldInput}
                      value={settings?.quiet_hours_start ?? '22:30'}
                      onChange={event => setSettings(current => current
                        ? { ...current, quiet_hours_start: event.target.value }
                        : current)}
                      disabled={!settingsReady || !settings?.quiet_hours_enabled}
                    />
                  </label>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Wake time</span>
                    <input
                      type="time"
                      className={styles.fieldInput}
                      value={settings?.quiet_hours_end ?? '07:00'}
                      onChange={event => setSettings(current => current
                        ? { ...current, quiet_hours_end: event.target.value }
                        : current)}
                      disabled={!settingsReady || !settings?.quiet_hours_enabled}
                    />
                  </label>
                </div>

                <div className={styles.quietStatus}>
                  <span className={styles.quietIcon}>{quietNow ? <IconMoon /> : <IconClock />}</span>
                  <div>
                    <strong>{settings ? quietStateLabel(settings, now) : '—'}</strong>
                    <span>
                      {settings
                        ? `${formatClockTime(settings.quiet_hours_start)}–${formatClockTime(settings.quiet_hours_end)} · ${settings.timezone}`
                        : 'Preferences are loading.'}
                    </span>
                  </div>
                </div>

                {settings && settings.timezone !== detectedTimezone && (
                  <button
                    type="button"
                    className={styles.inlineBtn}
                    onClick={() => setSettings(current => current
                      ? { ...current, timezone: detectedTimezone }
                      : current)}
                  >
                    Use this device’s timezone ({detectedTimezone})
                  </button>
                )}

                <label className={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    className={styles.checkbox}
                    checked={settings?.critical_bypass ?? true}
                    onChange={event => setSettings(current => current
                      ? { ...current, critical_bypass: event.target.checked }
                      : current)}
                    disabled={!settingsReady}
                  />
                  <span>
                    Let critical security alerts through
                    <small>Account and sign-in alerts bypass the quiet window when a channel is connected.</small>
                  </span>
                </label>

                {settingsError && <p className={styles.fieldError} role="alert">{settingsError}</p>}
              </div>
              <div className={styles.panelFoot}>
                <span><IconShield /> Quiet hours respect the saved timezone.</span>
              </div>
            </section>

            <section className={styles.railPanel} aria-labelledby="subscriptions-heading">
              <div className={styles.panelHeader}>
                <span id="subscriptions-heading" className={styles.panelLabel}>
                  <IconFilter /> Subscriptions
                </span>
                <span className={styles.panelStatus}>
                  {enabledSubscriptions}/{CATEGORY_ORDER.length} active
                </span>
              </div>
              <div className={styles.panelBody}>
                <p className={styles.panelIntro}>
                  Choose which record types can create notifications. Turning a category off does not
                  delete existing records.
                </p>

                <div className={styles.subList}>
                  {CATEGORY_ORDER.map(key => {
                    const Icon = CATEGORY_ICON[key];
                    return (
                      <label key={key} className={styles.subRow}>
                        <input
                          type="checkbox"
                          className={styles.checkbox}
                          checked={subscriptions?.categories[key] ?? false}
                          onChange={() => updateSubscription(key)}
                          disabled={!settingsReady}
                        />
                        <span className={styles.subIcon}><Icon /></span>
                        <span className={styles.subText}>
                          <strong>{CATEGORY_META[key].label}</strong>
                          <small>{CATEGORY_META[key].description}</small>
                        </span>
                        <span className={styles.subCount}>{totalCategoryCounts[key]}</span>
                      </label>
                    );
                  })}
                </div>

                <div className={styles.privacyBox}>
                  <span className={styles.privacyIcon}><IconShield /></span>
                  <div>
                    <strong>Privacy shield</strong>
                    <p>
                      Previews come from records you already own. Opening a notification takes you to its
                      source record; no data is copied to another service.
                    </p>
                  </div>
                </div>

                <div className={styles.saveRow}>
                  <span className={dirty ? styles.unsaved : styles.saved}>
                    {dirty ? 'Unsaved changes' : 'Configuration in sync'}
                  </span>
                  <button
                    type="button"
                    className={`btn-primary ${styles.saveBtn}`}
                    onClick={() => void saveConfiguration()}
                    disabled={!settingsReady || savingPreferences || busy !== null}
                  >
                    {savingPreferences ? 'Saving…' : 'Save configuration'}
                  </button>
                </div>
              </div>
              <div className={styles.panelFoot}>
                <span>
                  {preferenceMode === 'cloud'
                    ? 'Channels and quiet hours sync to your account · categories and critical bypass stay on this device'
                    : preferenceMode === 'demo'
                      ? 'Demo preferences are stored on this device'
                      : 'Preferences are stored on this device; cloud sync is unavailable'}
                </span>
              </div>
            </section>
          </aside>
        </div>
      </div>

      {/* ── Detail dialog ────────────────────────────────────────────────── */}
      {detail && (
        <div
          className={styles.modalBackdrop}
          onMouseDown={event => {
            if (event.target === event.currentTarget) setDetail(null);
          }}
        >
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="notification-detail-title"
            onKeyDown={event => {
              if (event.key !== 'Tab') return;
              const focusable = Array.from(
                event.currentTarget.querySelectorAll<HTMLElement>(
                  'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]',
                ),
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
            }}
          >
            <div className={styles.modalTop}>
              <span className={styles.panelLabel}><IconBell /> Notification record</span>
              <button
                ref={detailCloseRef}
                type="button"
                className={styles.iconBtn}
                onClick={() => setDetail(null)}
                aria-label="Close notification details"
              >
                <IconX />
              </button>
            </div>

            <div className={styles.modalChips}>
              <span className={styles.categoryChip}>
                {(() => {
                  const Icon = CATEGORY_ICON[classifyNotification(detail)];
                  return <Icon className={styles.chipIcon} />;
                })()}
                {categoryLabel(classifyNotification(detail))}
              </span>
              <span className={`${styles.priorityChip} ${detail.priority === 'critical' ? styles.priorityCritical : detail.priority === 'high' ? styles.priorityHigh : styles.priorityNeutral}`}>
                {PRIORITY_META[detail.priority].label}
              </span>
              <span className={detail.read ? styles.readChip : styles.unreadChip}>
                {detail.read ? 'Read' : 'Unread'}
              </span>
              {detail.archived && <span className={styles.readChip}>Archived</span>}
            </div>

            <h2 id="notification-detail-title" className={styles.modalTitle}>{detail.title}</h2>
            <p className={styles.modalBody}>{detail.body ?? 'No preview text was attached to this record.'}</p>

            <dl className={styles.detailGrid}>
              <div>
                <dt>Source record</dt>
                <dd>{sourceLabel(detail.source_entity_type)}</dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>{formatAbsoluteTime(detail.created_at, settings?.timezone)} · {settings?.timezone ?? detectedTimezone}</dd>
              </div>
              <div>
                <dt>Priority</dt>
                <dd>{PRIORITY_META[detail.priority].label}</dd>
              </div>
              <div>
                <dt>Destination</dt>
                <dd>{destinationLabel(detail)}</dd>
              </div>
              <div>
                <dt>Record state</dt>
                <dd>{detail.read ? 'Read' : 'Unread'} · {detail.archived ? 'Archived' : 'Active'}</dd>
              </div>
              <div>
                <dt>Source record ID</dt>
                <dd className={styles.recordId}>{detail.source_entity_id ?? 'Not attached'}</dd>
              </div>
            </dl>

            <p className={styles.modalNote}>
              <IconInfo /> Opening a notification marks it as read and takes you to the feature that
              owns the record. No values are recalculated here.
            </p>

            <div className={styles.modalActions}>
              {destinationFor(detail) ? (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void openNotification(detail)}
                >
                  <IconExternal /> {destinationLabel(detail)}
                </button>
              ) : (
                <span className={styles.noDestination}>This record has no separate destination page.</span>
              )}
              <button type="button" className="btn-secondary" onClick={() => void toggleRead(detail)}>
                {detail.read ? <IconMail /> : <IconCheck />}
                {detail.read ? 'Mark unread' : 'Mark read'}
              </button>
              <button type="button" className="btn-secondary" onClick={() => void toggleArchive(detail)}>
                {detail.archived ? <IconRotate /> : <IconArchive />}
                {detail.archived ? 'Restore' : 'Archive'}
              </button>
              <button type="button" className="btn-secondary" onClick={() => setDetail(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`${styles.toast} ${toast.type === 'error' ? styles.toastError : styles.toastSuccess}`}
          role={toast.type === 'error' ? 'alert' : 'status'}
        >
          {toast.type === 'success' ? <IconCheck /> : <IconAlert />}
          {toast.message}
        </div>
      )}
    </AppShell>
  );
}
