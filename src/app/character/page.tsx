'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/providers';
import AppShell from '@/components/layouts/AppShell';
import { useDialogs } from '@/components/ui/DialogProvider';
import { pushProgressionUpdate, useCharacterData } from '@/hooks/useCharacter';
import { saveCharacterProfile } from '@/lib/character/data';
import {
  buildCharacterView, buildDateRange, initials,
} from '@/lib/character/model';
import type { CharacterView, ProfileData, RangeKey, StreamFilter } from '@/lib/character/types';
import type { Vector } from '@/app/habits/types';
import { disableDemoMode } from '@/lib/demo';
import { signOut } from '@/lib/supabase';
import {
  BadgeCard, ConsistencyStrip, DistributionBar, EmptyState, ProgressBar, SectionHeader, SourceChip,
  Stat, TrendChart, VectorCard, VectorDetailModal, VectorIcon, formatNumber, formatSigned,
} from './components';
import styles from './page.module.css';

/* ════════════════════════════════════════════════════════════════════════
   CONSTANTS
   ════════════════════════════════════════════════════════════════════════ */

const RANGE_OPTIONS: Array<{ key: Exclude<RangeKey, 'custom'>; label: string }> = [
  { key: 'this_week', label: 'This week' },
  { key: 'last_week', label: 'Last week' },
  { key: 'last_30', label: '30 days' },
  { key: 'this_month', label: 'This month' },
  { key: 'last_90', label: '90 days' },
];

const STREAM_OPTIONS: Array<{ key: StreamFilter; label: string }> = [
  { key: 'all', label: 'All streams' },
  { key: 'mind', label: 'Mind' },
  { key: 'muscle', label: 'Muscle' },
  { key: 'money', label: 'Money' },
];

const RANK_LADDER = [
  { code: 'E', name: 'Novice', band: 'Starting tier' },
  { code: 'D', name: 'Apprentice', band: 'Progression tier' },
  { code: 'C', name: 'Warrior', band: 'Levels 20–29' },
  { code: 'B', name: 'Elite', band: 'Levels 30–44' },
  { code: 'A', name: 'Master', band: 'Levels 45–59' },
  { code: 'S', name: 'Grandmaster', band: 'Levels 60–74' },
  { code: 'SS', name: 'Legend', band: 'Levels 75–89' },
  { code: 'SSS', name: 'Mythic', band: 'Level 90+' },
];

const LOCALE_OPTIONS = ['en-GB', 'en-US', 'en-IN', 'de-DE', 'fr-FR', 'es-ES'];

interface FormState {
  displayName: string;
  bio: string;
  timezone: string;
  locale: string;
}

interface SaveState {
  type: 'success' | 'error';
  message: string;
}

/* ════════════════════════════════════════════════════════════════════════
   HELPERS
   ════════════════════════════════════════════════════════════════════════ */

function formFrom(profile: ProfileData): FormState {
  return {
    displayName: profile.display_name ?? '',
    bio: profile.bio ?? '',
    timezone: profile.timezone || 'UTC',
    locale: profile.locale || 'en-GB',
  };
}

function timezoneOptions(current: string): string[] {
  let values: string[] = [];
  try {
    const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
    values = intl.supportedValuesOf?.('timeZone') ?? [];
  } catch {
    values = [];
  }
  const fallback = ['UTC', 'Asia/Kolkata', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles', 'Australia/Sydney'];
  const all = values.length > 0 ? values : fallback;
  return [...new Set([current, ...all].filter(Boolean))];
}

function deviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function csvCell(value: string | number | boolean | null | undefined): string {
  const text = value == null ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function safeFileStem(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'character';
}

/* ════════════════════════════════════════════════════════════════════════
   LOADING / ERROR
   ════════════════════════════════════════════════════════════════════════ */

function LoadingSheet() {
  return (
    <div className={styles.page} aria-busy="true" aria-label="Loading character sheet">
      <div className={styles.skeletonHeader}>
        <span className={styles.skeletonLineShort} />
        <span className={styles.skeletonTitle} />
        <span className={styles.skeletonLine} />
      </div>
      <div className={styles.skeletonHero}>
        <span className={styles.skeletonBlock} />
        <span className={styles.skeletonBlock} />
      </div>
      <div className={styles.skeletonGrid}>
        <span className={styles.skeletonCard} />
        <span className={styles.skeletonCard} />
        <span className={styles.skeletonCard} />
      </div>
    </div>
  );
}

function ErrorSheet({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className={styles.page}>
      <div className={styles.errorPanel} role="alert">
        <span className={styles.errorCode}>CONNECTION / 02</span>
        <h1>Character sheet unavailable</h1>
        <p>{message}</p>
        <p className={styles.muted}>No progression data was changed. Retry when your connection is stable.</p>
        <button type="button" className="btn-primary" onClick={onRetry}>Retry load</button>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════
   PAGE
   ════════════════════════════════════════════════════════════════════════ */

export default function CharacterPage() {
  const router = useRouter();
  const { session, loading: authLoading, isDemo } = useAuth();
  const { confirm } = useDialogs();
  const { data, loading, error, refetch } = useCharacterData(session?.user.id ?? null);

  const [rangeKey, setRangeKey] = useState<RangeKey>('last_30');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [stream, setStream] = useState<StreamFilter>('all');
  const [ledgerLimit, setLedgerLimit] = useState(25);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailVector, setDetailVector] = useState<Vector | null>(null);
  const [detailOnly, setDetailOnly] = useState(false);

  const [savedProfile, setSavedProfile] = useState<ProfileData | null>(null);
  const [form, setForm] = useState<FormState>({
    displayName: '', bio: '', timezone: deviceTimezone(), locale: 'en-GB',
  });
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState<SaveState | null>(null);

  const range = useMemo(
    () => buildDateRange(rangeKey, customFrom, customTo),
    [rangeKey, customFrom, customTo],
  );

  const view: CharacterView | null = useMemo(() => {
    if (!data) return null;
    return buildCharacterView(savedProfile ? { ...data, profile: savedProfile } : data, range);
  }, [data, savedProfile, range]);

  useEffect(() => {
    if (view) pushProgressionUpdate(view);
  }, [view]);

  useEffect(() => {
    setLedgerLimit(25);
  }, [rangeKey, customFrom, customTo]);

  useEffect(() => {
    if (!data) return;
    setSavedProfile(data.profile);
    setForm(formFrom(data.profile));
  }, [data]);

  useEffect(() => {
    if (!saveState || saveState.type !== 'success') return;
    const timer = window.setTimeout(() => setSaveState(null), 6000);
    return () => window.clearTimeout(timer);
  }, [saveState]);

  useEffect(() => {
    if (!authLoading && !session) router.push('/auth/login');
  }, [authLoading, session, router]);

  const timezones = useMemo(
    () => timezoneOptions(savedProfile?.timezone ?? deviceTimezone()),
    [savedProfile?.timezone],
  );

  const profile = savedProfile ?? data?.profile ?? null;
  const heroName = profile
    ? (profile.display_name?.trim() || session?.user.user_metadata?.full_name || session?.user.email?.split('@')[0] || 'Unnamed character')
    : 'Character';

  const accountCreated = session?.user.created_at ? new Date(session.user.created_at) : null;
  const accountDays = accountCreated && !Number.isNaN(accountCreated.getTime())
    ? Math.max(1, Math.ceil((Date.now() - accountCreated.getTime()) / 86_400_000))
    : null;

  const formDirty = Boolean(profile) && (
    form.displayName.trim() !== (profile?.display_name ?? '') ||
    form.bio.trim() !== (profile?.bio ?? '') ||
    form.timezone !== profile?.timezone ||
    form.locale !== profile?.locale
  );

  const handleRange = useCallback((key: RangeKey) => {
    setRangeKey(key);
    if (key === 'custom' && (!customFrom || !customTo)) {
      const fallback = buildDateRange('last_30');
      setCustomFrom(fallback.from);
      setCustomTo(fallback.to);
    }
  }, [customFrom, customTo]);

  const openDetail = useCallback((vector: Vector | null, only = false) => {
    setDetailVector(vector);
    setDetailOnly(only);
    setDetailOpen(true);
  }, []);

  const closeDetail = useCallback(() => setDetailOpen(false), []);

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    if (!session?.user.id || !profile) return;

    const name = form.displayName.trim();
    if (!name) {
      setSaveState({ type: 'error', message: 'A display name is required.' });
      return;
    }
    if (name.length > 40) {
      setSaveState({ type: 'error', message: 'Keep the display name to 40 characters or fewer.' });
      return;
    }
    if (form.bio.length > 280) {
      setSaveState({ type: 'error', message: 'Keep the bio to 280 characters or fewer.' });
      return;
    }

    setSaving(true);
    setSaveState(null);
    try {
      const result = await saveCharacterProfile(session.user.id, {
        display_name: name,
        bio: form.bio.trim() || null,
        timezone: form.timezone,
        locale: form.locale,
      });
      setSavedProfile(result.profile);
      setForm(formFrom(result.profile));
      setSaveState({ type: 'success', message: result.message });
    } catch (caught) {
      setSaveState({
        type: 'error',
        message: caught instanceof Error ? caught.message : 'Could not save your profile.',
      });
    } finally {
      setSaving(false);
    }
  }

  function handleExportJson() {
    if (!view) return;
    const payload = {
      exported_at: new Date().toISOString(),
      mode: isDemo ? 'demo' : view.dataMode,
      account: {
        email: session?.user.email ?? null,
        created_at: session?.user.created_at ?? null,
      },
      profile: view.profile,
      range: view.range,
      progression: {
        lifetime_xp: view.lifetimeXp,
        character_level: view.snapshot.characterLevel,
        character_tier_xp: view.snapshot.characterTierXp,
        character_tier_required: view.snapshot.characterTierRequired,
        rank: view.snapshot.currentRank,
        harmony_score: view.snapshot.harmonyScore,
        harmony_status: 'provisional — normalization pending product approval',
        vector_levels: view.snapshot.vectorLevels,
        vector_totals: view.snapshot.vectorXp,
      },
      telemetry: {
        period_xp: view.periodXp,
        today_xp: view.todayXp,
        active_days: view.activeDays,
        cross_vector_days: view.crossVectorDays,
        adherence: view.adherence,
        distribution: view.distribution,
        vectors: view.vectors.map(vector => ({
          vector: vector.vector,
          level: vector.level,
          lifetime_xp: vector.lifetimeXp,
          period_xp: vector.periodXp,
          adherence: vector.adherence,
          metrics: vector.metrics.map(metric => ({
            key: metric.key,
            label: metric.label,
            value: metric.value,
            unit: metric.unit,
            source: metric.source,
          })),
        })),
      },
      ledger: view.periodLedger.map(entry => ({
        id: entry.id,
        date: entry.date,
        at: entry.at,
        vector: entry.vector,
        amount: entry.amount,
        cumulative_xp: view.ledgerCumulativeXp[entry.id] ?? null,
        label: entry.label,
        detail: entry.detail,
        source_type: entry.source_type,
        computed: entry.computed,
      })),
      badges: view.badges,
      source: view.source,
    };
    downloadFile(
      `${safeFileStem(heroName)}-character-${range.from}-to-${range.to}.json`,
      JSON.stringify(payload, null, 2),
      'application/json',
    );
    setSaveState({ type: 'success', message: 'JSON export downloaded. It contains private account data.' });
  }

  function handleExportCsv() {
    if (!view) return;
    const header = ['Date', 'Time', 'Vector', 'Amount (XP)', 'Cumulative (XP)', 'Reason', 'Detail', 'Source type', 'Computed'];
    const rows = view.periodLedger.map(entry => [
      entry.date,
      new Date(entry.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      entry.vector,
      entry.amount,
      view.ledgerCumulativeXp[entry.id] ?? '',
      entry.label,
      entry.detail ?? '',
      entry.source_type,
      entry.computed ? 'yes' : 'no',
    ]);
    const csv = [header, ...rows]
      .map(row => row.map(csvCell).join(','))
      .join('\r\n');
    downloadFile(
      `${safeFileStem(heroName)}-xp-ledger-${range.from}-to-${range.to}.csv`,
      `\uFEFF${csv}`,
      'text/csv;charset=utf-8',
    );
    setSaveState({ type: 'success', message: 'CSV ledger downloaded. It contains private account data.' });
  }

  async function handleSignOut() {
    const ok = await confirm({
      title: 'Sign out of this device?',
      message: 'Any unsaved identity changes will be discarded. Your progression records stay intact.',
      confirmLabel: 'Sign out',
      tone: 'default',
    });
    if (!ok) return;

    try {
      if (isDemo) {
        disableDemoMode();
        window.location.assign('/auth/login');
      } else {
        await signOut();
        router.push('/auth/login');
        router.refresh();
      }
    } catch (caught) {
      setSaveState({
        type: 'error',
        message: caught instanceof Error ? caught.message : 'Could not sign out.',
      });
    }
  }

  if (authLoading) {
    return <AppShell><LoadingSheet /></AppShell>;
  }
  if (!session) return null;

  if (loading && !view) {
    return <AppShell><LoadingSheet /></AppShell>;
  }

  if (error || !view) {
    return (
      <AppShell>
        <ErrorSheet
          message={error || 'No character data was returned for this account.'}
          onRetry={refetch}
        />
      </AppShell>
    );
  }

  const currentRankCode = view.snapshot.currentRank.code;
  const currentIndex = RANK_LADDER.findIndex(rank => rank.code === currentRankCode);
  const nextRankCode = view.rankProgress.nextRank?.code ?? null;
  const nextIndex = RANK_LADDER.findIndex(rank => rank.code === nextRankCode);
  const lowestVector = [...view.vectors].sort((a, b) => a.level - b.level)[0];
  const xpToNextLevel = Math.max(0, view.snapshot.characterTierRequired - view.snapshot.characterTierXp);
  const unlockedBadges = view.badges.filter(badge => badge.state === 'unlocked').length;
  const eligibleBadges = view.badges.filter(badge => badge.state === 'eligible').length;
  const selectedVector = stream === 'all' ? null : view.vectors.find(vector => vector.vector === stream) ?? null;
  const ledgerSourceLabel = view.ledgerAuthoritative
    ? 'xp_ledger rows'
    : 'recomputed from available completed records';
  const kpiPeriodXp = selectedVector?.periodXp ?? view.periodXp;
  const kpiTodayXp = selectedVector?.todayXp ?? view.todayXp;
  const kpiActiveDays = selectedVector?.activeDays ?? view.activeDays;
  const kpiAdherence = selectedVector?.adherence ?? view.adherence;
  const kpiLabel = selectedVector ? `${selectedVector.label} ` : '';
  const visibleLedger = view.periodLedger.slice(0, ledgerLimit);
  const hiddenLedgerCount = Math.max(0, view.periodLedger.length - visibleLedger.length);
  const mfaLabel = data?.security.mfa === 'enabled'
    ? 'Enabled'
    : data?.security.mfa === 'disabled'
      ? 'Not enrolled'
      : data?.security.mfa === 'demo'
        ? 'Demo session'
        : 'Unavailable';
  const modeLabel = isDemo
    ? 'Demo workspace · local records'
    : view.dataMode === 'local'
      ? 'Live account · local overlay'
      : 'Live account · cloud records';
  const harmonyScore = view.snapshot.harmonyScore;
  const harmonyStatus = harmonyScore >= 80 ? 'Excellent' : harmonyScore >= 60 ? 'Balanced' : 'Developing';

  return (
    <AppShell>
      <div className={styles.page}>
        <header className={styles.pageHeader}>
          <div className={styles.pageHeaderText}>
            <span className={styles.engineTag}>
              <span className={styles.engineDot} aria-hidden="true" /> Core RPG progression engine
            </span>
            <div className={styles.headerTitleRow}>
              <h1>Character &amp; identity matrix</h1>
              <span className={styles.headerSpec}>SPEC-PROFILE-01</span>
            </div>
            <p>
              One sheet for identity, lifetime progression, cross-vector telemetry and the records that
              earned them.
            </p>
            <div className={styles.headerStatusRow}>
              <SourceChip kind={isDemo ? 'demo' : view.dataMode === 'local' ? 'missing' : 'live'}>{modeLabel}</SourceChip>
              <span className={styles.onlineTag}><span className={styles.onlineDot} aria-hidden="true" /> Vector link online</span>
            </div>
          </div>
          <div className={styles.pageHeaderActions}>
            <a className="button btn-secondary" href="#identity-settings">Edit identity</a>
            <button type="button" className="btn-primary" onClick={handleExportJson}>Export data</button>
          </div>
        </header>

        {!view.hasAnyRecords && (
          <div className={styles.firstUse} role="status">
            <div>
              <span className={styles.eyebrow}>First use</span>
              <h2>Your character sheet is waiting for its first record.</h2>
              <p>Complete a protocol, finish a workout or ship a quest task. Progression appears here after the source record exists.</p>
            </div>
            <div className={styles.firstUseActions}>
              <Link className="button btn-primary" href="/habits">Open habits</Link>
              <Link className="button btn-secondary" href="/quests">Open quests</Link>
            </div>
          </div>
        )}

        {/* ── HERO ──────────────────────────────────────────────────────── */}
        <section className={styles.hero} aria-labelledby="identity-heading">
          <article className={styles.heroIdentity}>
            <div className={styles.identityMain}>
              <div className={styles.portrait}>
                <div className={styles.avatar} aria-hidden="true">
                  <span>{initials(heroName)}</span>
                </div>
                <i className={styles.avatarRank}>{currentRankCode}</i>
              </div>
              <div className={styles.heroText}>
                <div className={styles.heroTags}>
                  <span className={styles.rankTag}>Rank {currentRankCode} · {view.snapshot.currentRank.name}</span>
                  <SourceChip kind={view.source.key === 'computed' ? 'calc' : view.source.key === 'ledger' ? 'ledger' : 'calc'}>
                    {view.source.key === 'computed' ? 'Calculated' : view.source.key === 'ledger' ? 'Ledger-backed' : 'Cached'}
                  </SourceChip>
                </div>
                <h2 id="identity-heading">{heroName}</h2>
                <p className={styles.heroBio}>
                  {profile?.bio || 'No bio yet. Identity fields are private by default and separate from progression data.'}
                </p>
                <ul className={styles.heroChips}>
                  <li><span>Joined</span><strong>{formatDate(session.user.created_at)}</strong></li>
                  <li><span>Account age</span><strong>{accountDays == null ? '—' : `${accountDays} ${accountDays === 1 ? 'day' : 'days'}`}</strong></li>
                  <li><span>Cross-vector streak</span><strong>{view.currentCrossVectorStreak} days</strong></li>
                  <li><span>Quests cleared</span><strong>{view.questTasksCompleted}</strong></li>
                </ul>

                <div className={styles.heroBalance}>
                  <span className={styles.heroBalanceLabel}>Vector momentum</span>
                  {view.vectors.map(vector => (
                    <div className={styles.heroBalanceRow} key={vector.vector}>
                      <span className={styles.heroBalanceName}>
                        <VectorIcon vector={vector.vector} className={styles.heroBalanceIcon} />
                        {vector.label}
                      </span>
                      <span className={styles.heroBalanceTrack} aria-hidden="true">
                        <i
                          className={`${styles.heroBalanceFill} ${styles[`balance${vector.vector[0].toUpperCase()}${vector.vector.slice(1)}`]}`}
                          style={{ width: `${Math.min(100, Math.max(3, vector.tierProgress))}%` }}
                        />
                      </span>
                      <strong className="tabular-nums">LVL {vector.level}</strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className={styles.heroStatStrip}>
              <div><span>Active streak</span><strong>{view.currentCrossVectorStreak} <em>days</em></strong></div>
              <div><span>Quests cleared</span><strong>{view.questTasksCompleted}</strong></div>
              <div><span>Harmonic balance</span><strong>{harmonyScore}<em>%</em></strong></div>
            </div>
          </article>

          <article className={styles.heroLevel} aria-label="Progression telemetry">
            <header className={styles.heroLevelHead}>
              <span className={styles.heroLevelLabel}>Progression telemetry</span>
              <span className={styles.rankTag}>Rank {currentRankCode} · {view.snapshot.currentRank.name}</span>
            </header>

            <div className={styles.levelLockup}>
              <span className={styles.levelCaption}>Current status</span>
              <div className={styles.levelNumberRow}>
                <span className={styles.levelWord}>Level</span>
                <strong className="display-kpi">{view.snapshot.characterLevel}</strong>
              </div>
            </div>

            <div className={styles.lifetimeRow}>
              <span>Lifetime accumulated</span>
              <strong className="tabular-nums">{formatNumber(view.lifetimeXp)} XP</strong>
              <small><span aria-hidden="true" /> Permanent · cumulative</small>
            </div>

            <div className={styles.heroTier}>
              <div className={styles.heroTierMeta}>
                <span>Level {view.snapshot.characterLevel + 1} threshold</span>
                <span className="tabular-nums">
                  {formatNumber(view.snapshot.characterTierXp)} / {formatNumber(view.snapshot.characterTierRequired)} XP · {view.snapshot.characterTierProgress}%
                </span>
              </div>
              <ProgressBar
                value={view.snapshot.characterTierProgress}
                label={`${formatNumber(view.snapshot.characterTierXp)} / ${formatNumber(view.snapshot.characterTierRequired)} XP in level`}
              />
              <p className={styles.heroLevelHint}>
                <strong>{formatNumber(xpToNextLevel)} XP</strong> remaining to level {view.snapshot.characterLevel + 1}
              </p>
            </div>

            <div className={styles.harmonyRow}>
              <div
                className={styles.harmonyDial}
                role="img"
                aria-label={`Harmony score ${harmonyScore} out of 100, calculated from normalized vector levels`}
                style={{ background: `conic-gradient(var(--purple) ${harmonyScore}%, var(--gray-100) 0)` }}
              >
                <span className={styles.harmonyHole}>
                  <span className={styles.harmonyNumber}>
                    <strong className="display-kpi">{harmonyScore}</strong>
                    <span>%</span>
                  </span>
                </span>
              </div>
              <div className={styles.harmonyCopyBlock}>
                <span className={styles.harmonyTitle}>Tri-vector equilibrium</span>
                <strong className={styles.harmonyValue}>{harmonyScore}% · {harmonyStatus}</strong>
                <p>Lowest vector: <strong>{lowestVector.label}</strong> at level {lowestVector.level}. Balance matters more than raw total.</p>
              </div>
            </div>

            <div className={styles.nextRankBar}>
              <div>
                <span>Next rank</span>
                <strong>{view.rankProgress.nextRank ? `${view.rankProgress.nextRank.code} · ${view.rankProgress.nextRank.name}` : 'Top rank reached'}</strong>
              </div>
              <span className={styles.nextRankChip}>{view.rankProgress.nextRank ? 'In progress' : 'Max'}</span>
            </div>
          </article>
        </section>

        {/* ── TRI-VECTOR ARCHITECTURE + CROSS-VECTOR TELEMETRY ─────────── */}
        <section className={styles.section} aria-labelledby="vectors-heading">
          <SectionHeader
            index="01"
            id="vectors-heading"
            title="Tri-vector attribute architecture"
            description="Each vector levels from its own lifetime XP. Open the full telemetry for a deep read."
            actions={(
              <>
                <SourceChip kind="ledger">Text-labelled values</SourceChip>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => openDetail(null, false)}
                >
                  Show all
                </button>
              </>
            )}
          />

          <div className={styles.vectorGrid}>
            {view.vectors.map(vector => (
              <VectorCard
                key={vector.vector}
                vector={vector}
                onViewDetail={() => openDetail(vector.vector, true)}
              />
            ))}
          </div>

          <div className={styles.crossTelemetry}>
            <header className={styles.crossHead}>
              <div>
                <span className={styles.crossKicker}>
                  <VectorIcon vector="mind" className={styles.crossIcon} /> Cross-vector telemetry
                </span>
                <h3>Period aggregation</h3>
                <p>Read-only period roll-up. {view.range.detail}.</p>
              </div>
              <SourceChip kind="calc">Read-only · never awards XP</SourceChip>
            </header>

            <div className={styles.telemetryControls}>
              <div className={styles.controlGroup} role="group" aria-label="Date range">
                <span className={styles.controlLabel}>Range</span>
                <div className={styles.segmented}>
                  {RANGE_OPTIONS.map(option => (
                    <button
                      key={option.key}
                      type="button"
                      className={styles.segment}
                      aria-pressed={rangeKey === option.key}
                      onClick={() => handleRange(option.key)}
                    >
                      {option.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={styles.segment}
                    aria-pressed={rangeKey === 'custom'}
                    onClick={() => handleRange('custom')}
                  >
                    Custom
                  </button>
                </div>
              </div>

              {rangeKey === 'custom' && (
                <div className={styles.customRange}>
                  <label>
                    <span>From</span>
                    <input
                      type="date"
                      value={customFrom}
                      max={customTo || undefined}
                      onChange={event => setCustomFrom(event.target.value)}
                    />
                  </label>
                  <label>
                    <span>To</span>
                    <input
                      type="date"
                      value={customTo}
                      min={customFrom || undefined}
                      onChange={event => setCustomTo(event.target.value)}
                    />
                  </label>
                </div>
              )}

              <div className={styles.controlGroup} role="group" aria-label="Stream filter">
                <span className={styles.controlLabel}>Stream</span>
                <div className={styles.segmented}>
                  {STREAM_OPTIONS.map(option => (
                    <button
                      key={option.key}
                      type="button"
                      className={styles.segment}
                      aria-pressed={stream === option.key}
                      onClick={() => setStream(option.key)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <p className={styles.timezoneNote}>
                Period boundaries use this device’s timezone: <strong>{deviceTimezone()}</strong>.
                Stored profile timezone: <strong>{profile?.timezone || '—'}</strong>.
              </p>
            </div>

            {stream !== 'all' && (
              <p className={styles.streamNote} role="status">
                Stream filter: <strong>{selectedVector?.label}</strong>. KPI totals, the trend chart and the vector
                panel are filtered. Distribution and daily consistency remain cross-vector.
              </p>
            )}

            <div className={styles.kpiGrid}>
              <Stat
                label={`${kpiLabel}XP in range`}
                value={kpiPeriodXp}
                unit="XP"
                tone="purple"
                hint={ledgerSourceLabel}
              />
              <Stat
                label={`${kpiLabel}XP today`}
                value={kpiTodayXp}
                unit="XP"
                tone="green"
                hint="credited on today’s local date"
              />
              <Stat
                label={`${kpiLabel}active days`}
                value={kpiActiveDays}
                unit={`of ${view.daysInRange}`}
                tone="ink"
                hint="dates with at least one XP credit"
              />
              <Stat
                label="Cross-vector days"
                value={view.crossVectorDays}
                unit="days"
                tone="red"
                hint="Mind + Muscle + Money on the same day"
              />
              <Stat
                label={`${kpiLabel}protocol adherence`}
                value={kpiAdherence.rate}
                unit="%"
                tone="green"
                hint={`${kpiAdherence.completed} completed of ${kpiAdherence.due} due`}
              />
            </div>

            {view.periodLedger.length === 0 && (
              <div className={styles.notice}>
                <strong>No XP credit in this range.</strong> This is zero activity for the selected dates, not a
                missing-data state. Change the range or log a completed source record.
              </div>
            )}

            <div className={styles.analyticsGrid}>
              <article className={styles.panel} aria-labelledby="distribution-heading">
                <header className={styles.panelHead}>
                  <div>
                    <span className={styles.panelKicker}>Balance</span>
                    <h3 id="distribution-heading">Period distribution</h3>
                  </div>
                  <span className={styles.panelValue}>{formatNumber(view.distribution.total)} XP</span>
                </header>
                <DistributionBar distribution={view.distribution} />
                <p className={styles.panelNote}>
                  Distribution uses ledger entries for the selected period only. It is not lifetime XP.
                </p>
              </article>

              <article className={`${styles.panel} ${styles.trendPanel}`} aria-labelledby="trend-heading">
                <header className={styles.panelHead}>
                  <div>
                    <span className={styles.panelKicker}>Trend</span>
                    <h3 id="trend-heading">XP earned over time</h3>
                  </div>
                  <span className={styles.panelValue}>{view.range.detail}</span>
                </header>
                <TrendChart buckets={view.trend} stream={stream} rangeLabel={view.range.detail} />
              </article>

              <article className={`${styles.panel} ${styles.consistencyPanel}`} aria-labelledby="consistency-heading">
                <header className={styles.panelHead}>
                  <div>
                    <span className={styles.panelKicker}>Consistency</span>
                    <h3 id="consistency-heading">Daily vector activity</h3>
                  </div>
                  <span className={styles.panelValue}>{view.crossVectorDays} cross-vector days</span>
                </header>
                <ConsistencyStrip days={view.consistency} />
                <p className={styles.panelNote}>
                  Three marks per day: Mind, Muscle, Money. Counts credited activity only; unlogged and rest
                  days remain distinguishable from misses.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* ── PROGRESSION SYSTEMS ─────────────────────────────────────── */}
        <section className={styles.section} aria-labelledby="progression-heading">
          <SectionHeader
            index="02"
            id="progression-heading"
            title="Rank ladder & achievements"
            description="Standing, eligibility gates and verifiable accomplishments in one place."
          />

          <div className={styles.progressionGrid}>
            <article className={styles.panel} aria-labelledby="rank-heading">
              <header className={styles.panelHead}>
                <div>
                  <span className={styles.panelKicker}>Standing</span>
                  <h3 id="rank-heading">Official rank ladder</h3>
                </div>
                <span className={styles.panelValue}>Rank {currentRankCode}</span>
              </header>

              <ol className={styles.rankLadder}>
                {RANK_LADDER.map((rank, index) => {
                  const state = index < currentIndex
                    ? 'passed'
                    : index === currentIndex
                      ? 'current'
                      : index === nextIndex
                        ? 'next'
                        : 'locked';
                  return (
                    <li key={rank.code} className={`${styles.rankRow} ${styles[`rank${state[0].toUpperCase()}${state.slice(1)}`]}`}>
                      <span className={styles.rankLetter}>{rank.code}</span>
                      <span className={styles.rankName}>{rank.name}</span>
                      <span className={styles.rankBand}>{rank.band}</span>
                      <span className={styles.rankState}>
                        {state === 'current' ? 'Current' : state === 'next' ? 'Next gate' : state === 'passed' ? 'Passed' : '—'}
                      </span>
                    </li>
                  );
                })}
              </ol>

              <div className={styles.rankNextPanel}>
                {view.rankProgress.nextRank ? (
                  <>
                    <h4>Next: {view.rankProgress.nextRank.code} · {view.rankProgress.nextRank.name}</h4>
                    {view.rankProgress.unmetRequirements.length > 0 ? (
                      <ul>
                        {view.rankProgress.unmetRequirements.map(item => <li key={item}>{item}</li>)}
                      </ul>
                    ) : (
                      <p className={styles.successText}>
                        All configured conditions are met. Promotion remains server-authoritative and is not
                        applied by this screen.
                      </p>
                    )}
                  </>
                ) : <p>Top configured rank reached.</p>}
                <p className={styles.draftNote}>
                  Design-confirmed rank reward categories: equipment slots, titles and guild authority. Activation
                  is not part of this build.
                </p>
                <p className={styles.draftNote}>
                  Warrior (C) and Elite (B) level bands are design-confirmed. Other promotion gates and the
                  harmony normalization remain draft configuration pending product approval. Current level tables
                  stop at character level 40 and vector level 30, so higher ranks are preview-only until approved
                  tables are loaded.
                </p>
              </div>
            </article>

            <article className={styles.panel} aria-labelledby="badges-heading">
              <header className={styles.panelHead}>
                <div>
                  <span className={styles.panelKicker}>Achievements</span>
                  <h3 id="badges-heading">Badge catalogue</h3>
                </div>
                <span className={styles.panelValue}>{unlockedBadges} unlocked · {eligibleBadges} criteria met</span>
              </header>

              <div className={styles.titleVault}>
                <span>Equipped title</span>
                <strong>No title equipped</strong>
                <span>Title vault is not enabled in this build. Title unlocks require server-verified achievements.</span>
              </div>

              <div className={styles.badgeGrid}>
                {view.badges.map(badge => <BadgeCard key={badge.code} badge={badge} />)}
              </div>
              <p className={styles.panelNote}>
                Badge progress is computed from source records for visibility. “Unlocked” is shown only when a
                server achievement record exists; criteria met is not the same as an award.
              </p>
            </article>
          </div>
        </section>

        {/* ── CHRONICLE ────────────────────────────────────────────────── */}
        <section className={styles.section} aria-labelledby="chronicle-heading">
          <SectionHeader
            index="03"
            id="chronicle-heading"
            title="Milestone chronology & XP ledger"
            description="Level thresholds crossed from the ledger, plus an append-only view of why XP was credited."
            actions={<SourceChip kind={view.ledgerAuthoritative ? 'ledger' : 'calc'}>{ledgerSourceLabel}</SourceChip>}
          />

          <div className={styles.chronicleGrid}>
            <article className={styles.panel} aria-labelledby="milestones-heading">
              <header className={styles.panelHead}>
                <div>
                  <span className={styles.panelKicker}>Chronology</span>
                  <h3 id="milestones-heading">Threshold crossings</h3>
                </div>
              </header>

              {view.milestones.length > 0 ? (
                <ol className={styles.timeline}>
                  {view.milestones.map(milestone => (
                    <li key={milestone.id}>
                      <span className={`${styles.timelineDot} ${milestone.kind === 'character' ? styles.timelineCharacter : styles.timelineVector}`} aria-hidden="true" />
                      <div>
                        <span className={styles.timelineDate}>{formatDate(milestone.at)}</span>
                        <h4>{milestone.title}</h4>
                        <p>{milestone.detail}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <EmptyState
                  title="No thresholds crossed yet"
                  action={<Link className="button btn-secondary" href="/habits">Log a protocol</Link>}
                >
                  Level milestones appear after the first XP credit crosses a configured threshold.
                </EmptyState>
              )}
            </article>

            <article className={`${styles.panel} ${styles.ledgerPanel}`} aria-labelledby="ledger-heading">
              <header className={styles.panelHead}>
                <div>
                  <span className={styles.panelKicker}>Audit</span>
                  <h3 id="ledger-heading">XP ledger in range</h3>
                </div>
                <span className={styles.panelValue}>{formatNumber(view.periodXp)} XP · {view.periodLedger.length} entries</span>
              </header>

              {view.periodLedger.length > 0 ? (
                <>
                  <div className={styles.ledgerScroll}>
                    <table className={styles.ledgerTable}>
                      <caption>
                        Showing {Math.min(visibleLedger.length, view.periodLedger.length)} of {view.periodLedger.length} XP credits
                        from {view.range.detail}. The ledger is append-only; corrections, when supported, appear as
                        separate rows.
                      </caption>
                      <thead>
                        <tr>
                          <th scope="col">Date</th>
                          <th scope="col">Vector</th>
                          <th scope="col">Amount</th>
                          <th scope="col">Lifetime after</th>
                          <th scope="col">Reason</th>
                          <th scope="col">Source record</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleLedger.map(entry => (
                          <tr key={entry.id} className={entry.amount < 0 ? styles.negativeRow : undefined}>
                            <td data-label="Date">
                              <span className={styles.ledgerDate}>{formatDate(entry.at)}</span>
                              <span className={styles.ledgerTime}>
                                {new Date(entry.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </td>
                            <td data-label="Vector"><span className={styles.vectorChip}>{entry.vector}</span></td>
                            <td data-label="Amount" className={`${styles.amountCell} tabular-nums`}>
                              {entry.amount > 0 ? '+' : ''}{formatNumber(entry.amount)} XP
                            </td>
                            <td data-label="Lifetime after" className="tabular-nums">
                              {formatNumber(view.ledgerCumulativeXp[entry.id] ?? view.lifetimeXp)} XP
                            </td>
                            <td data-label="Reason">
                              <span className={styles.ledgerReason}>{entry.label}</span>
                              <span className={styles.ledgerDetail}>{entry.detail || entry.source_type}</span>
                            </td>
                            <td data-label="Source record">
                              <span className={styles.ledgerSource}>{entry.source_type}</span>
                              <span className={styles.ledgerDetail}>{entry.computed ? 'Computed' : 'Ledger row'}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {hiddenLedgerCount > 0 && (
                    <div className={styles.loadMoreRow}>
                      <span>{hiddenLedgerCount} more {hiddenLedgerCount === 1 ? 'entry' : 'entries'} in this range.</span>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setLedgerLimit(limit => limit + 25)}
                      >
                        Show 25 more
                      </button>
                    </div>
                  )}
                  <p className={styles.panelNote}>
                    Manual edits of the ledger are not possible here. If an award is wrong, the correct behaviour
                    is an audited correction row — not a silent edit or deleted history.
                  </p>
                </>
              ) : (
                <EmptyState
                  title="No ledger entries in this range"
                  action={<Link className="button btn-secondary" href="/quests">Open quests</Link>}
                >
                  No XP was credited between {view.range.detail}. Change the date range or complete a source record.
                </EmptyState>
              )}
            </article>
          </div>
        </section>

        {/* ── EDIT IDENTITY ────────────────────────────────────────────── */}
        <section className={styles.section} id="identity-settings" aria-labelledby="settings-heading">
          <SectionHeader
            index="04"
            id="settings-heading"
            title="Edit identity"
            description="Identity, privacy and account controls live together. Cosmetic identity stays separate from progression."
          />

          <div className={styles.identityGrid}>
            <article className={styles.panel} aria-labelledby="identity-form-heading">
              <header className={styles.panelHead}>
                <div>
                  <span className={styles.panelKicker}>Identity</span>
                  <h3 id="identity-form-heading">Character details</h3>
                </div>
                {formDirty && <span className={styles.dirtyFlag}>Unsaved changes</span>}
              </header>

              <form className={styles.form} onSubmit={handleSave} noValidate>
                <div className={styles.formRow}>
                  <label className={styles.field}>
                    <span>Display name <em>required</em></span>
                    <input
                      type="text"
                      value={form.displayName}
                      maxLength={40}
                      required
                      autoComplete="nickname"
                      onChange={event => setForm(current => ({ ...current, displayName: event.target.value }))}
                    />
                    <small>{form.displayName.trim().length}/40 characters</small>
                  </label>

                  <label className={styles.field}>
                    <span>Timezone</span>
                    <select
                      value={form.timezone}
                      onChange={event => setForm(current => ({ ...current, timezone: event.target.value }))}
                    >
                      {timezones.map(timezone => <option key={timezone} value={timezone}>{timezone}</option>)}
                    </select>
                    <small>Used for scheduling and local-date rules.</small>
                  </label>
                </div>

                <label className={styles.field}>
                  <span>Bio <em>optional</em></span>
                  <textarea
                    rows={4}
                    maxLength={280}
                    value={form.bio}
                    placeholder="What are you building across Mind, Muscle and Money?"
                    onChange={event => setForm(current => ({ ...current, bio: event.target.value }))}
                  />
                  <small>{form.bio.length}/280 characters. Private by default.</small>
                </label>

                <label className={styles.field}>
                  <span>Locale</span>
                  <select
                    value={form.locale}
                    onChange={event => setForm(current => ({ ...current, locale: event.target.value }))}
                  >
                    {LOCALE_OPTIONS.includes(form.locale) ? null : <option value={form.locale}>{form.locale}</option>}
                    {LOCALE_OPTIONS.map(locale => <option key={locale} value={locale}>{locale}</option>)}
                  </select>
                  <small>Stored as an account preference. This build formats dates in en-GB.</small>
                </label>

                <div className={styles.formNotice}>
                  <strong>Avatar:</strong> image upload is not available in this build. A monogram is generated
                  from the display name and no external image is fetched.
                </div>

                <div className={styles.formActions}>
                  <button type="submit" className="btn-primary" disabled={saving || !formDirty}>
                    {saving ? 'Saving…' : 'Save identity'}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={saving || !formDirty}
                    onClick={() => profile && setForm(formFrom(profile))}
                  >
                    Reset changes
                  </button>
                  {saveState && (
                    <span
                      className={`${styles.saveStatus} ${saveState.type === 'success' ? styles.saveSuccess : styles.saveError}`}
                      role="status"
                    >
                      {saveState.message}
                    </span>
                  )}
                </div>
              </form>
            </article>

            <div className={styles.identitySide}>
              <article className={styles.panel} aria-labelledby="privacy-heading">
                <header className={styles.panelHead}>
                  <div>
                    <span className={styles.panelKicker}>Privacy</span>
                    <h3 id="privacy-heading">Data ownership</h3>
                  </div>
                  <SourceChip kind={isDemo ? 'demo' : 'live'}>{isDemo ? 'Browser only' : 'Account scoped'}</SourceChip>
                </header>

                <fieldset className={styles.visibilityFieldset}>
                  <legend>Profile visibility</legend>
                  <div className={styles.visibilityOption}>
                    <span className={`${styles.visibilityMark} ${styles.visibilityActive}`}>Active</span>
                    <span>
                      <strong>Private — only you</strong>
                      <small>Detailed habits, workouts, nutrition, financial records and this telemetry stay private.</small>
                    </span>
                  </div>
                  <div className={`${styles.visibilityOption} ${styles.disabledOption}`}>
                    <span className={styles.visibilityMark}>Unavailable</span>
                    <span>
                      <strong>Guild / public identity</strong>
                      <small>Not shipped in this build. Only allowlisted identity fields would be shared.</small>
                    </span>
                  </div>
                </fieldset>

                <p className={styles.panelNote}>
                  {isDemo
                    ? 'Demo records are seeded in this browser and never leave it.'
                    : view.dataMode === 'local'
                      ? 'Cloud records plus a local overlay. Exports include the overlay.'
                      : 'Records are account-scoped and cloud-backed.'}
                </p>
              </article>

              <article className={styles.panel} aria-labelledby="account-heading">
                <header className={styles.panelHead}>
                  <div>
                    <span className={styles.panelKicker}>Account</span>
                    <h3 id="account-heading">Credentials &amp; clock</h3>
                  </div>
                </header>

                <dl className={styles.securityList}>
                  <div><dt>Signed in as</dt><dd>{session.user.email || '—'}</dd></div>
                  <div><dt>Account created</dt><dd>{formatDate(session.user.created_at)}</dd></div>
                  <div><dt>Last sign-in</dt><dd>{formatDateTime(session.user.last_sign_in_at)}</dd></div>
                  <div><dt>Two-factor auth</dt><dd><span className={styles.securityValue}>{mfaLabel}</span></dd></div>
                  <div><dt>Data source</dt><dd>{isDemo ? 'Local demo store' : view.dataMode === 'local' ? 'Cloud + local overlay' : 'Cloud records'}</dd></div>
                  <div><dt>Progression source</dt><dd>{view.source.label}</dd></div>
                </dl>

                <div className={styles.exportBlock}>
                  <h4>Export a copy</h4>
                  <p>Downloads are generated in your browser and contain private data. Nothing is emailed or sent to a third party.</p>
                  <div className={styles.buttonRow}>
                    <button type="button" className="btn-secondary" onClick={handleExportJson}>Export JSON</button>
                    <button type="button" className="btn-secondary" onClick={handleExportCsv}>Export ledger CSV</button>
                  </div>
                </div>

                <div className={styles.dangerZone}>
                  <h4>Account actions</h4>
                  <div className={styles.buttonRow}>
                    <button type="button" className="btn-secondary" onClick={handleSignOut}>Sign out</button>
                    <button
                      type="button"
                      className="btn-destructive"
                      disabled
                      aria-describedby="delete-disabled-note"
                    >
                      Delete account
                    </button>
                  </div>
                  <p id="delete-disabled-note" className={styles.disabledNote}>
                    Disabled: server-side account deletion is not implemented in this build. Choosing this action
                    cannot delete data; use export before contacting support.
                  </p>
                </div>
              </article>
            </div>
          </div>
        </section>

        <footer className={styles.pageFooter}>
          <div>
            <span className={styles.eyebrow}>Data provenance</span>
            <p>{view.source.detail}</p>
            <p>
              User-entered: identity fields, protocols, workouts and quest tasks. Calculated: levels, harmony,
              telemetry and distributions. No imported integration or fabricated live data is present in this build.
            </p>
          </div>
          <div className={styles.footerMeta}>
            <span>{view.range.detail}</span>
            <span>Timezone: {deviceTimezone()}</span>
            <span>{isDemo ? 'Demo records are seeded locally.' : 'Live records are account-scoped.'}</span>
          </div>
        </footer>
      </div>

      {detailOpen && (
        <VectorDetailModal
          vectors={view.vectors}
          trend={view.trend}
          rangeLabel={view.range.detail}
          initialVector={detailVector}
          onlyVector={detailOnly ? detailVector : null}
          onClose={closeDetail}
        />
      )}
    </AppShell>
  );
}
