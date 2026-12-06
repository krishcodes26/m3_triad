'use client';

/**
 * Dashboard — the daily overview and launchpad.
 *
 * Every figure on this screen is derived from the same authoritative records
 * the feature screens own (habits, quests, workouts, focus sessions, meals and
 * the XP ledger). Actions here write back to those source records — completing
 * a habit check-in or a quest task — and never invent a parallel data store.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/providers';
import AppShell from '@/components/layouts/AppShell';
import { useCharacterData } from '@/hooks/useCharacter';
import { buildCharacterView, buildDateRange } from '@/lib/character/model';
import { buildDashboard } from '@/lib/dashboard/model';
import type { Commitment, MissionStage } from '@/lib/dashboard/model';
import { saveCheckIn } from '@/app/habits/data';
import { setTaskStatus } from '@/app/quests/data';
import { burstConfetti } from '@/components/ui/Confetti';
import type { HabitCheckIn, Vector } from '@/app/habits/types';
import type { CharacterData } from '@/lib/character/types';
import type { TaskStatus } from '@/app/quests/types';
import {
  ArrowRightIcon, BedIcon, BellIcon, BoltIcon, BookIcon, CalendarIcon, CheckIcon, CloseIcon,
  DumbbellIcon, FlagIcon, FlameIcon, HistoryIcon, InfoIcon, LockIcon, PauseIcon, PaymentsIcon,
  PlayIcon, PlusIcon, PsychologyIcon, RestaurantIcon, ScheduleIcon, ShieldIcon, TaskIcon,
  TimerIcon, TuneIcon, WaterIcon,
} from './icons';
import styles from './page.module.css';

/* ════════════════════════════════════════════════════════════════════════
   CONSTANTS
   ════════════════════════════════════════════════════════════════════════ */

type QuickAction = {
  label: string;
  href: string;
  icon: (props: { className?: string }) => JSX.Element;
  tone: 'mind' | 'muscle' | 'money' | 'neutral';
};

const QUICK_ACTIONS: QuickAction[] = [
  { label: 'Food', href: '/nutrition', icon: RestaurantIcon, tone: 'money' },
  { label: 'Workout', href: '/workout', icon: DumbbellIcon, tone: 'muscle' },
  { label: 'Focus', href: '#focus', icon: TimerIcon, tone: 'mind' },
  { label: 'Reading', href: '/habits', icon: BookIcon, tone: 'mind' },
  { label: 'Water', href: '/habits', icon: WaterIcon, tone: 'mind' },
  { label: 'Task', href: '/quests', icon: TaskIcon, tone: 'money' },
  { label: 'Sleep', href: '/habits', icon: BedIcon, tone: 'muscle' },
  { label: 'Plan block', href: '/calendar', icon: CalendarIcon, tone: 'neutral' },
];

const VECTOR_LABEL: Record<Vector, string> = { mind: 'Mind', muscle: 'Muscle', money: 'Money' };

const PRIORITY_CHIP: Record<number, { label: string; className: string }> = {
  1: { label: 'P1 · High', className: 'chipHigh' },
  2: { label: 'P2 · Medium', className: 'chipMed' },
  3: { label: 'P3 · Normal', className: 'chipNormal' },
};

const STAGE_META: Record<MissionStage['state'], { label: string; icon: (props: { className?: string }) => JSX.Element }> = {
  completed: { label: 'Completed', icon: CheckIcon },
  active: { label: 'In progress', icon: PlayIcon },
  upcoming: { label: 'Upcoming', icon: ScheduleIcon },
  locked: { label: 'Locked', icon: LockIcon },
};

/* ════════════════════════════════════════════════════════════════════════
   HELPERS
   ════════════════════════════════════════════════════════════════════════ */

function formatNumber(value: number, precision = 0): string {
  return new Intl.NumberFormat('en-GB', {
    maximumFractionDigits: precision,
    minimumFractionDigits: 0,
  }).format(value);
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function mergeOverrides(
  data: CharacterData,
  checkInOverrides: Map<string, HabitCheckIn>,
  taskOverrides: Map<string, TaskStatus>,
): CharacterData {
  if (checkInOverrides.size === 0 && taskOverrides.size === 0) return data;

  const checkIns = checkInOverrides.size === 0
    ? data.base.checkIns
    : (() => {
        const byKey = new Map(data.base.checkIns.map(item => [`${item.habit_id}|${item.scheduled_date}`, item]));
        for (const [key, value] of checkInOverrides) byKey.set(key, value);
        return [...byKey.values()];
      })();

  const tasks = taskOverrides.size === 0
    ? data.base.tasks
    : data.base.tasks.map(ref => {
        const status = taskOverrides.get(ref.task.id);
        if (!status) return ref;
        return {
          ...ref,
          task: {
            ...ref.task,
            status,
            completed_at: status === 'completed' ? new Date().toISOString() : null,
          },
        };
      });

  return { ...data, base: { ...data.base, checkIns, tasks } };
}

/* ════════════════════════════════════════════════════════════════════════
   LOADING / ERROR
   ════════════════════════════════════════════════════════════════════════ */

function LoadingBoard() {
  return (
    <div className={styles.page} aria-busy="true" aria-label="Loading dashboard">
      <div className={styles.skeletonHeader}>
        <span className={styles.skeletonLineShort} />
        <span className={styles.skeletonTitle} />
        <span className={styles.skeletonLine} />
      </div>
      <div className={styles.skeletonHero}>
        <span className={styles.skeletonBlock} />
        <span className={styles.skeletonBlock} />
        <span className={styles.skeletonBlock} />
      </div>
      <div className={styles.skeletonGrid}>
        <span className={styles.skeletonCard} />
        <span className={styles.skeletonCard} />
      </div>
    </div>
  );
}

function ErrorBoard({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className={styles.page}>
      <div className={styles.errorPanel} role="alert">
        <span className={styles.errorCode}>SYNC / 02</span>
        <h1>Command center unavailable</h1>
        <p>{message}</p>
        <p className={styles.muted}>No records were changed. Retry once your connection is stable.</p>
        <button type="button" className="btn-primary" onClick={onRetry}>Retry load</button>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════
   PAGE
   ════════════════════════════════════════════════════════════════════════ */

export default function DashboardPage() {
  const router = useRouter();
  const { session, loading: authLoading, isDemo } = useAuth();
  const userId = session?.user.id ?? null;
  const { data, loading, error, refetch } = useCharacterData(userId);

  const [checkInOverrides, setCheckInOverrides] = useState<Map<string, HabitCheckIn>>(new Map());
  const [taskOverrides, setTaskOverrides] = useState<Map<string, TaskStatus>>(new Map());
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);

  const [timerSeconds, setTimerSeconds] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerPreset, setTimerPreset] = useState(25);
  const [timerTaskId, setTimerTaskId] = useState<string | null>(null);
  const [focusFull, setFocusFull] = useState(false);

  useEffect(() => {
    if (!authLoading && !session) router.push('/auth/login');
  }, [authLoading, session, router]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const merged = useMemo(
    () => (data ? mergeOverrides(data, checkInOverrides, taskOverrides) : null),
    [data, checkInOverrides, taskOverrides],
  );

  const view = useMemo(
    () => (merged ? buildCharacterView(merged, buildDateRange('last_30')) : null),
    [merged],
  );

  const profile = merged?.profile ?? null;
  const displayName = profile
    ? (profile.display_name?.trim()
      || (session?.user.user_metadata?.full_name as string | undefined)
      || session?.user.email?.split('@')[0]
      || 'Operator')
    : 'Operator';

  const board = useMemo(
    () => (merged && view ? buildDashboard(merged, view, displayName) : null),
    [merged, view, displayName],
  );

  const isDemoBoard = isDemo || merged?.base.storage === 'demo';

  // Focus timer countdown.
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSeconds(current => {
        if (current <= 1) {
          setTimerRunning(false);
          setFocusFull(false);
          burstConfetti('large');
          setToast({ tone: 'success', message: 'Focus block complete. Log it from the Calendar to earn Mind XP.' });
          return 0;
        }
        return current - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  // Open tasks the focus timer can be attached to.
  const focusTasks = useMemo(() => {
    if (!merged) return [];
    return merged.base.tasks
      .filter(ref => ref.task.status !== 'completed' && ref.task.status !== 'skipped')
      .map(ref => ({
        id: ref.task.id,
        title: ref.task.title,
        quest: ref.quest.title,
        vector: ref.quest.vector,
      }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [merged]);

  const focusTask = focusTasks.find(task => task.id === timerTaskId) ?? null;

  const selectPreset = useCallback((minutes: number) => {
    setTimerPreset(minutes);
    setTimerSeconds(minutes * 60);
    setTimerRunning(false);
  }, []);

  const startFocus = useCallback(() => {
    if (timerSeconds === 0) return;
    setTimerRunning(true);
    setFocusFull(true);
  }, [timerSeconds]);

  const endFocus = useCallback(() => {
    setTimerRunning(false);
    setFocusFull(false);
    setTimerSeconds(timerPreset * 60);
  }, [timerPreset]);

  // Escape leaves the full-screen focus view without stopping the session.
  useEffect(() => {
    if (!focusFull) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFocusFull(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focusFull]);

  /* ── Mutations ───────────────────────────────────────────────────────── */

  const toggleHabit = useCallback(async (commitment: Commitment) => {
    if (!userId) return;
    const key = `${commitment.refId}|${board?.today ?? ''}`;
    setBusy(commitment.key);
    try {
      const existing = commitment.done ? 'completed' : 'pending';
      const nextStatus = existing === 'completed' ? 'pending' : 'completed';
      const value = nextStatus === 'completed' ? (commitment.target ?? 1) : 0;
      const saved = await saveCheckIn(userId, commitment.refId, board?.today ?? '', nextStatus, value, null);
      if (!saved) throw new Error('save failed');
      setCheckInOverrides(prev => new Map(prev).set(key, saved));
      if (nextStatus === 'completed') {
        setToast({ tone: 'success', message: `${commitment.title} checked in · +${commitment.xp} XP` });
      }
      void refetch();
    } catch {
      setToast({ tone: 'error', message: 'Could not save that check-in. Try again.' });
    } finally {
      setBusy(null);
    }
  }, [userId, board?.today, refetch]);

  const completeTask = useCallback(async (taskId: string, title: string, xp: number) => {
    setBusy(`task:${taskId}`);
    try {
      const ok = await setTaskStatus(taskId, 'completed');
      if (!ok) throw new Error('save failed');
      setTaskOverrides(prev => new Map(prev).set(taskId, 'completed'));
      burstConfetti('medium');
      setToast({ tone: 'success', message: `${title} completed · +${xp} XP` });
      void refetch();
    } catch {
      setToast({ tone: 'error', message: 'Could not complete that task. Try again.' });
    } finally {
      setBusy(null);
    }
  }, [refetch]);

  const logEnemy = useCallback(async (enemyId: string, resisted: boolean) => {
    if (!userId) return;
    const key = `${enemyId}|${board?.today ?? ''}`;
    setBusy(`enemy:${enemyId}`);
    try {
      const saved = await saveCheckIn(
        userId,
        enemyId,
        board?.today ?? '',
        resisted ? 'completed' : 'skipped',
        resisted ? 1 : 0,
        null,
      );
      if (!saved) throw new Error('save failed');
      setCheckInOverrides(prev => new Map(prev).set(key, saved));
      if (resisted) burstConfetti('small');
      setToast({
        tone: 'success',
        message: resisted ? 'Resisted. Momentum holds.' : 'Logged honestly. No XP is lost — reset tomorrow.',
      });
      void refetch();
    } catch {
      setToast({ tone: 'error', message: 'Could not log that enemy. Try again.' });
    } finally {
      setBusy(null);
    }
  }, [userId, board?.today, refetch]);

  /* ── Render guards ───────────────────────────────────────────────────── */

  if (authLoading) {
    return <AppShell><LoadingBoard /></AppShell>;
  }
  if (!session) return null;

  if ((loading && !board) || !board || !view) {
    if (error && !board) {
      return <AppShell><ErrorBoard message={error} onRetry={refetch} /></AppShell>;
    }
    return <AppShell><LoadingBoard /></AppShell>;
  }

  const timerTotal = timerPreset * 60;
  const timerProgress = timerTotal > 0 ? ((timerTotal - timerSeconds) / timerTotal) * 100 : 0;
  const segmentCount = Math.min(14, Math.max(7, board.commitmentsTotal));
  const segmentDone = board.commitmentsDone;

  return (
    <AppShell>
      <div className={styles.page}>
        {/* ── 1. COMMAND BAR ──────────────────────────────────────────── */}
        <section className={styles.command} aria-labelledby="command-heading">
          <div className={styles.commandCopy}>
            <div className={styles.commandMeta}>
              <span className={styles.commandTag}>Daily command center</span>
              <span className={styles.commandDot} aria-hidden="true" />
              <span className={styles.commandDate}>{board.todayLabel}</span>
            </div>
            <h1 id="command-heading" className={styles.commandTitle}>
              {board.greeting}, {displayName}
            </h1>
            <p className={styles.commandSubtitle}>
              Ready to move Mind, Muscle and Money forward today?
            </p>
          </div>

          <div className={styles.quickActions} role="group" aria-label="Quick actions">
            {QUICK_ACTIONS.map(action => {
              const Icon = action.icon;
              const inner = (
                <>
                  <Icon className={`${styles.quickIcon} ${styles[`quickIcon${cap(action.tone)}`]}`} />
                  <span>{action.label}</span>
                </>
              );
              return action.href.startsWith('#') ? (
                <a key={action.label} href={action.href} className={`${styles.quickBtn} ${styles[`quick${cap(action.tone)}`]}`}>
                  {inner}
                </a>
              ) : (
                <Link key={action.label} href={action.href} className={`${styles.quickBtn} ${styles[`quick${cap(action.tone)}`]}`}>
                  {inner}
                </Link>
              );
            })}
          </div>
        </section>

        {!view.hasAnyRecords && (
          <div className={styles.firstUse} role="status">
            <InfoIcon className={styles.firstUseIcon} />
            <div>
              <strong>Your command center is empty.</strong> Log a protocol, finish a workout or ship a
              quest task and today&apos;s board fills in from those records.
            </div>
            <div className={styles.firstUseActions}>
              <Link className="button btn-primary" href="/habits">Open habits</Link>
              <Link className="button btn-secondary" href="/quests">Open quests</Link>
            </div>
          </div>
        )}

        {/* ── 2. CHARACTER HERO ───────────────────────────────────────── */}
        <section className={styles.hero} aria-labelledby="hero-heading">
          <header className={styles.heroHead}>
            <div className={styles.heroIdentity}>
              <span className={styles.levelBadge}>
                <span className={styles.levelBadgeLabel}>LVL</span>
                <strong className="display-kpi">{board.characterLevel}</strong>
              </span>
              <div className={styles.heroIdentityText}>
                <div className={styles.heroNameRow}>
                  <h2 id="hero-heading">{board.rankName}</h2>
                  <span className={styles.rankTag}>Rank {board.rankCode}</span>
                </div>
                <span className={styles.heroLifetime}>
                  <span className="tabular-nums">{formatNumber(board.lifetimeXp)}</span> lifetime XP gained
                </span>
              </div>
            </div>

            <div className={styles.heroHeadRight}>
              <div className={styles.heroNext}>
                <span>XP to level {board.characterLevel + 1}</span>
                <strong className="tabular-nums">{formatNumber(board.xpToNextLevel)} XP remaining</strong>
              </div>
              <Link className={`button btn-secondary ${styles.heroLink}`} href="/character">
                Character sheet <ArrowRightIcon className={styles.btnIcon} />
              </Link>
            </div>
          </header>

          <div className={styles.heroProgress}>
            <div className={styles.heroProgressMeta}>
              <span>Overall progress · {formatNumber(board.tierXp)} / {formatNumber(board.tierRequired)} XP</span>
              <span className={`${styles.heroProgressPct} tabular-nums`}>{board.tierProgress}% complete</span>
            </div>
            <div
              className={styles.heroTrack}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={board.tierProgress}
              aria-label={`Character level ${board.characterLevel} progress, ${board.tierProgress}%`}
            >
              <span className={styles.heroFill} style={{ width: `${board.tierProgress}%` }} />
            </div>
          </div>

          <div className={styles.vectorGrid}>
            {view.vectors.map(vector => (
              <article key={vector.vector} className={`${styles.vectorCard} ${styles[`vectorCard${cap(vector.vector)}`]}`}>
                <span className={styles.vectorStripe} aria-hidden="true" />
                <div className={styles.vectorCardTop}>
                  <div className={styles.vectorTitleRow}>
                    <VectorGlyph vector={vector.vector} className={styles.vectorGlyph} />
                    <span className={styles.vectorName}>{vector.label}</span>
                  </div>
                  <span className={`${styles.vectorLevelChip} ${styles[`vectorLevel${cap(vector.vector)}`]}`}>
                    LVL {vector.level}
                  </span>
                </div>
                <div className={styles.vectorCardMid}>
                  <span className={styles.vectorPurpose}>{vector.purpose}</span>
                  <span className={`${styles.vectorXp} tabular-nums`}>{formatNumber(vector.lifetimeXp)} XP</span>
                </div>
                <div className={styles.vectorTier}>
                  <div className={styles.vectorTrack} aria-hidden="true">
                    <span className={`${styles.vectorFill} ${styles[`fill${cap(vector.vector)}`]}`} style={{ width: `${vector.tierProgress}%` }} />
                  </div>
                  <span className={styles.vectorTierLabel}>{vector.tierProgress}% to Lvl {vector.level + 1}</span>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* ── 3. MAIN COCKPIT ─────────────────────────────────────────── */}
        <div className={styles.cockpit}>
          <div className={styles.mainCol}>
            {/* A. TODAY'S COMMITMENTS */}
            <section className={styles.panel} aria-labelledby="today-heading">
              <header className={styles.panelHead}>
                <div className={styles.panelTitleWrap}>
                  <TaskIcon className={styles.panelIcon} />
                  <h2 id="today-heading" className={styles.panelTitle}>Today&apos;s commitments</h2>
                </div>
                <div className={styles.panelStats}>
                  <span className={styles.statChip}>{board.commitmentsDone} of {board.commitmentsTotal} completed</span>
                  <span className={`${styles.statChipXp} tabular-nums`}>+{board.commitmentsXp} XP</span>
                </div>
              </header>

              <div className={styles.panelBody}>
                <div className={styles.segmented} aria-hidden="true">
                  {Array.from({ length: segmentCount }).map((_, index) => (
                    <span
                      key={index}
                      className={index < segmentDone ? styles.segmentOn : styles.segmentOff}
                    />
                  ))}
                </div>

                {board.commitments.length > 0 ? (
                  <ul className={styles.commitList}>
                    {board.commitments.map(item => {
                      const busyHere = busy === item.key;
                      return (
                        <li
                          key={item.key}
                          className={`${styles.commitRow} ${item.done ? styles.commitRowDone : ''} ${item.state === 'overdue' ? styles.commitRowOverdue : ''}`}
                        >
                          <div className={styles.commitLead}>
                            {item.actionable ? (
                              <button
                                type="button"
                                className={`${styles.checkBtn} ${item.done ? styles.checkBtnDone : ''}`}
                                aria-pressed={item.done}
                                aria-label={`${item.done ? 'Reopen' : 'Complete'} ${item.title}`}
                                disabled={busyHere}
                                onClick={() => (item.kind === 'habit'
                                  ? toggleHabit(item)
                                  : completeTask(item.refId, item.title, item.xp))}
                              >
                                {item.done ? <CheckIcon className={styles.checkIcon} /> : null}
                              </button>
                            ) : (
                              <span className={`${styles.checkBtn} ${styles.checkBtnStatic}`} aria-hidden="true">
                                {item.done ? <CheckIcon className={styles.checkIcon} /> : null}
                              </span>
                            )}
                            <div className={styles.commitText}>
                              <span className={`${styles.commitTitle} ${item.done ? styles.commitTitleDone : ''}`}>
                                {item.title}
                              </span>
                              <span className={styles.commitMeta}>{item.meta}</span>
                              {item.target != null && item.value != null && (
                                <span className={styles.commitProgress}>
                                  <span className={styles.commitTrack} aria-hidden="true">
                                    <span
                                      className={styles.commitFill}
                                      style={{ width: `${Math.min(100, Math.round((item.value / item.target) * 100))}%` }}
                                    />
                                  </span>
                                  <span className="tabular-nums">{item.value} / {item.target} {item.unit}</span>
                                </span>
                              )}
                            </div>
                          </div>
                          <div className={styles.commitTags}>
                            <span className={`${styles.tag} ${styles[`tag${cap(item.vector)}`]}`}>{VECTOR_LABEL[item.vector]}</span>
                            <span className={`${styles.tagXp} tabular-nums`}>+{item.xp} XP</span>
                            <span className={`${styles.tag} ${item.done ? styles.tagDone : item.state === 'overdue' ? styles.tagOverdue : styles.tagOpen}`}>
                              {item.done ? 'Done' : item.state === 'overdue' ? 'Overdue' : item.state === 'blocked' ? 'Blocked' : 'To do'}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <EmptyRow
                    title="Nothing is due today"
                    body="No active protocols or tasks are scheduled for today. Add a commitment to keep momentum."
                    action={<Link className="button btn-secondary" href="/habits">Add a protocol</Link>}
                  />
                )}
              </div>

              <footer className={styles.panelFoot}>
                <span>{board.remainingLabel}</span>
                <Link className={styles.footLink} href="/habits">
                  View all habits &amp; commitments <ArrowRightIcon className={styles.footIcon} />
                </Link>
              </footer>
            </section>

            {/* B. PRIORITY 3 */}
            <section className={styles.panel} aria-labelledby="priority-heading">
              <header className={styles.panelHead}>
                <div className={styles.panelTitleWrap}>
                  <BoltIcon className={`${styles.panelIcon} ${styles.panelIconRed}`} />
                  <div>
                    <h2 id="priority-heading" className={styles.panelTitle}>Priority three</h2>
                    <p className={styles.panelKicker}>Your highest-leverage actions today</p>
                  </div>
                </div>
                <Link className={styles.ghostLink} href="/quests">
                  <TuneIcon className={styles.footIcon} /> Manage
                </Link>
              </header>

              <div className={styles.panelBody}>
                {board.priorities.length > 0 ? (
                  <div className={styles.priorityGrid}>
                    {board.priorities.map(item => {
                      const chip = PRIORITY_CHIP[item.priority] ?? PRIORITY_CHIP[3];
                      return (
                        <article key={item.taskId} className={styles.priorityCard}>
                          <div className={styles.priorityTop}>
                            <span className={`${styles.priorityChip} ${styles[chip.className]}`}>{chip.label}</span>
                            <span className={`${styles.tag} ${styles[`tag${cap(item.vector)}`]}`}>{VECTOR_LABEL[item.vector]}</span>
                          </div>
                          <h3 className={styles.priorityTitle}>{item.title}</h3>
                          <span className={styles.priorityContext}>{item.questTitle}</span>
                          <div className={styles.priorityFoot}>
                            <span className={`${styles.priorityDue} ${item.overdue ? styles.priorityDueLate : ''} tabular-nums`}>
                              {item.dueLabel ?? 'No due date'}
                            </span>
                            <button
                              type="button"
                              className={styles.priorityBtn}
                              disabled={busy === `task:${item.taskId}`}
                              onClick={() => completeTask(item.taskId, item.title, item.xp)}
                            >
                              Complete
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <EmptyRow
                    title="No open tasks"
                    body="Every quest task is complete or skipped. Plan the next move in Quests."
                    action={<Link className="button btn-secondary" href="/quests">Open quests</Link>}
                  />
                )}
              </div>
            </section>

            {/* C. ACTIVE MISSION */}
            <section className={styles.panel} aria-labelledby="mission-heading">
              <header className={styles.panelHead}>
                <div className={styles.panelTitleWrap}>
                  {board.mission ? (
                    <>
                      <span className={styles.missionChip}>Active mission</span>
                      <div>
                        <h2 id="mission-heading" className={styles.panelTitle}>{board.mission.title}</h2>
                        <p className={styles.panelKicker}>
                          {board.mission.deadlineLabel ? `Deadline ${board.mission.deadlineLabel}` : 'No deadline set'}
                          {board.mission.atRisk ? ' · At risk' : ' · On track'}
                        </p>
                      </div>
                    </>
                  ) : (
                    <h2 id="mission-heading" className={styles.panelTitle}>Active mission</h2>
                  )}
                </div>
                {board.mission && (
                  <div className={styles.panelStats}>
                    <span className={`${styles.statChipXp} tabular-nums`}>{board.mission.progress}% overall</span>
                    <Link className={styles.footLink} href="/quests">Full roadmap <ArrowRightIcon className={styles.footIcon} /></Link>
                  </div>
                )}
              </header>

              <div className={styles.panelBody}>
                {board.mission ? (
                  <>
                    <div className={styles.stageGrid}>
                      {board.mission.stages.map(stage => {
                        const meta = STAGE_META[stage.state];
                        const StageIcon = meta.icon;
                        return (
                          <div key={stage.id} className={`${styles.stage} ${styles[`stage${cap(stage.state)}`]}`}>
                            <div className={styles.stageTop}>
                              <span className={styles.stageIndex}>{pad(stage.index)}. {stage.title}</span>
                              <StageIcon className={styles.stageIcon} />
                            </div>
                            <div className={styles.stageTrack} aria-hidden="true">
                              <span className={styles.stageFill} style={{ width: `${stage.state === 'completed' ? 100 : stage.progress}%` }} />
                            </div>
                            <span className={styles.stageLabel}>
                              {stage.state === 'completed'
                                ? 'Completed'
                                : stage.state === 'locked'
                                  ? 'Locked'
                                  : stage.tasksTotal > 0
                                    ? `${stage.progress}% (${stage.tasksDone}/${stage.tasksTotal} tasks)`
                                    : meta.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {board.mission.nextAction ? (
                      <div className={styles.nextAction}>
                        <span className={styles.nextActionIcon}><FlagIcon className={styles.nextIcon} /></span>
                        <div className={styles.nextActionCopy}>
                          <span className={styles.nextActionKicker}>Next action</span>
                          <span className={styles.nextActionTitle}>{board.mission.nextAction.title}</span>
                          <span className={styles.nextActionMeta}>
                            {board.mission.nextAction.dueLabel ?? 'No due date'} · +{board.mission.nextAction.xp} XP
                          </span>
                        </div>
                        <button
                          type="button"
                          className={styles.nextActionBtn}
                          disabled={busy === `task:${board.mission.nextAction.taskId}`}
                          onClick={() => completeTask(
                            board.mission!.nextAction!.taskId,
                            board.mission!.nextAction!.title,
                            board.mission!.nextAction!.xp,
                          )}
                        >
                          Start task <ArrowRightIcon className={styles.btnIcon} />
                        </button>
                      </div>
                    ) : (
                      <div className={styles.nextAction}>
                        <span className={styles.nextActionIcon}><CheckIcon className={styles.nextIcon} /></span>
                        <div className={styles.nextActionCopy}>
                          <span className={styles.nextActionKicker}>Mission clear</span>
                          <span className={styles.nextActionTitle}>Every task in this mission is complete.</span>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <EmptyRow
                    title="No active mission"
                    body="Create a quest to give today's work a destination and a deadline."
                    action={<Link className="button btn-primary" href="/quests">Create a quest</Link>}
                  />
                )}
              </div>
            </section>

            {/* D. FOCUS SESSION */}
            <section className={styles.panel} id="focus" aria-labelledby="focus-heading">
              <header className={styles.panelHead}>
                <div className={styles.panelTitleWrap}>
                  <TimerIcon className={styles.panelIcon} />
                  <h2 id="focus-heading" className={styles.panelTitle}>Focus session</h2>
                </div>
                <div className={styles.panelStats}>
                  <span className={styles.panelKicker}>Deep work today</span>
                  <span className={`${styles.statChipXp} tabular-nums`}>
                    {formatNumber(board.focus.loggedMinutes)}m
                    {board.focus.targetMinutes ? ` / ${formatNumber(board.focus.targetMinutes)}m` : ''}
                  </span>
                </div>
              </header>

              <div className={styles.panelBody}>
                <div className={styles.focusGrid}>
                  <div className={styles.timerHud}>
                    <span className={styles.timerPreset}>Preset · {timerPreset}/{Math.max(1, Math.round(timerPreset / 5))} pomodoro</span>
                    <span className={`${styles.timerValue} display-kpi`}>
                      {pad(Math.floor(timerSeconds / 60))}:{pad(timerSeconds % 60)}
                    </span>
                    <span className={styles.timerState}>
                      {timerRunning ? 'In session' : timerSeconds === 0 ? 'Block complete' : 'Ready'}
                    </span>
                    <span className={styles.timerProgress} aria-hidden="true">
                      <span className={styles.timerProgressFill} style={{ width: `${timerProgress}%` }} />
                    </span>
                  </div>

                  <div className={styles.focusControls}>
                    <div className={styles.focusField}>
                      <span className={styles.focusLabel}>Focus task</span>
                      <select
                        className={styles.focusSelect}
                        value={timerTaskId ?? ''}
                        onChange={event => setTimerTaskId(event.target.value || null)}
                      >
                        <option value="">No task selected — timer only</option>
                        {focusTasks.map(task => (
                          <option key={task.id} value={task.id}>
                            {task.title} — {task.quest}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className={styles.focusField}>
                      <span className={styles.focusLabel}>Session preset</span>
                      <div className={styles.presetRow}>
                        {[25, 50].map(minutes => (
                          <button
                            key={minutes}
                            type="button"
                            className={`${styles.presetBtn} ${timerPreset === minutes ? styles.presetBtnActive : ''}`}
                            onClick={() => selectPreset(minutes)}
                          >
                            {minutes} / {Math.round(minutes / 5)}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className={styles.focusField}>
                      <span className={styles.focusLabel}>Today logged</span>
                      <div className={styles.focusLogged}>
                        <span><strong className="tabular-nums">{formatNumber(board.focus.protocolMinutes)}m</strong> protocols</span>
                        <span><strong className="tabular-nums">{board.focus.sessionsToday}</strong> sessions</span>
                      </div>
                    </div>

                    <div className={styles.focusActions}>
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={startFocus}
                        disabled={timerSeconds === 0}
                      >
                        {timerRunning
                          ? <><TimerIcon className={styles.btnIcon} /> Open timer</>
                          : <><PlayIcon className={styles.btnIcon} /> Start {timerPreset}m focus</>}
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => selectPreset(timerPreset)}
                      >
                        Reset
                      </button>
                    </div>

                    <p className={styles.focusNote}>
                      {board.focus.hasSource
                        ? 'Pick a task, then start the timer. The full screen shows only your focus timer. Logged minutes come from focus sessions and completed Mind duration protocols.'
                        : 'Pick a task, then start the timer. The full screen shows only your focus timer. Plan a focus block in the Calendar or add a Mind duration protocol to log deep work.'}
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* ── RIGHT RAIL ──────────────────────────────────────────────── */}
          <div className={styles.rail}>
            {/* E. CHALLENGE */}
            <section className={`${styles.railCard} ${styles.challengeCard}`} aria-labelledby="challenge-heading">
              <div className={styles.challengeHead}>
                <span className={styles.challengeChip}>
                  <ShieldIcon className={styles.challengeIcon} /> Triad streak
                </span>
                <span className={`${styles.challengeDay} tabular-nums`}>
                  {board.challenge.currentStreak} / {board.challenge.targetStreak} days
                </span>
              </div>
              <h2 id="challenge-heading" className={styles.challengeTitle}>Cross-vector consistency</h2>
              <p className={styles.challengeBody}>
                Keep Mind, Muscle and Money active on the same day to extend the streak. A missed day
                pauses momentum — it never removes earned XP.
              </p>
              <div className={styles.challengeBar}>
                <div className={styles.challengeBarMeta}>
                  <span>Streak progress</span>
                  <span className="tabular-nums">{board.challenge.progress}%</span>
                </div>
                <div
                  className={styles.challengeTrack}
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={board.challenge.progress}
                  aria-label={`Streak ${board.challenge.currentStreak} of ${board.challenge.targetStreak} days`}
                >
                  <span className={styles.challengeFill} style={{ width: `${board.challenge.progress}%` }} />
                </div>
              </div>
              <div className={styles.challengeFoot}>
                <span>{board.challenge.remaining === 0 ? 'Target reached' : `${board.challenge.remaining} days to target`}</span>
                <span className={styles.challengeBest}>Best {board.challenge.bestStreak}d</span>
              </div>
            </section>

            {/* F. MOMENTUM */}
            <section className={styles.railCard} aria-labelledby="momentum-heading">
              <header className={styles.railHead}>
                <div className={styles.panelTitleWrap}>
                  <FlameIcon className={`${styles.railIcon} ${styles.railIconRed}`} />
                  <h2 id="momentum-heading" className={styles.railTitle}>Momentum</h2>
                </div>
                <span className={`${styles.railChip} tabular-nums`}>{board.momentum.currentStreak} day streak</span>
              </header>

              <div className={styles.punchGrid}>
                {board.momentum.days.map(day => (
                  <div key={day.date} className={styles.punchCell}>
                    <span className={`${styles.punchLabel} ${day.isToday ? styles.punchLabelToday : ''}`}>
                      {day.isToday ? 'Today' : day.label}
                    </span>
                    <div className={`${styles.punchBox} ${day.isToday ? styles.punchBoxToday : ''} ${day.mind && day.muscle && day.money ? styles.punchBoxFull : day.mind || day.muscle || day.money ? styles.punchBoxPartial : ''}`}>
                      {day.mind && day.muscle && day.money
                        ? <CheckIcon className={styles.punchCheck} />
                        : day.isToday
                          ? <ScheduleIcon className={styles.punchPending} />
                          : null}
                    </div>
                  </div>
                ))}
              </div>

              <div className={styles.momentumStats}>
                <div><span>Best streak</span><strong className="tabular-nums">{board.momentum.bestStreak}d</strong></div>
                <div><span>Success days</span><strong className="tabular-nums">{board.momentum.successDays}d</strong></div>
                <div><span>Consistency</span><strong className={`${styles.momentumAccent} tabular-nums`}>{board.momentum.consistency == null ? '—' : `${board.momentum.consistency}%`}</strong></div>
              </div>

              <p className={styles.railNote}>
                <InfoIcon className={styles.railNoteIcon} /> Missed days pause momentum but never reduce earned XP or stats.
              </p>
            </section>

            {/* F2. ENEMIES */}
            <section className={styles.railCard} aria-labelledby="enemies-heading">
              <header className={styles.railHead}>
                <div className={styles.panelTitleWrap}>
                  <ShieldIcon className={`${styles.railIcon} ${styles.railIconRed}`} />
                  <h2 id="enemies-heading" className={styles.railTitle}>Enemies</h2>
                </div>
                <Link className={styles.railFootLink} href="/habits">Manage <ArrowRightIcon className={styles.footIcon} /></Link>
              </header>

              {board.enemies.length > 0 ? (
                <ul className={styles.enemyList}>
                  {board.enemies.map(enemy => {
                    const busyHere = busy === `enemy:${enemy.id}`;
                    return (
                      <li key={enemy.id} className={styles.enemyCard}>
                        <div className={styles.enemyHead}>
                          <span className={styles.enemyName}>
                            <VectorGlyph vector={enemy.vector} className={styles.enemyGlyph} /> {enemy.name}
                          </span>
                          <span className={`${styles.enemyState} ${enemy.today === 'resisted' ? styles.enemyStateWon : enemy.today === 'gave' ? styles.enemyStateGave : styles.enemyStateOpen}`}>
                            {enemy.today === 'resisted' ? 'Resisted today' : enemy.today === 'gave' ? 'Gave in today' : 'Not logged'}
                          </span>
                        </div>
                        {enemy.counter && <p className={styles.enemyCounter}>{enemy.counter}</p>}
                        <div className={styles.enemyMeta}>
                          <span><FlameIcon className={styles.enemyFlame} /> {enemy.resistStreak}d resist streak</span>
                          <span>{enemy.daysWon} won · {enemy.daysLost} lost</span>
                        </div>
                        <div className={styles.enemyActions}>
                          <button
                            type="button"
                            className={`${styles.enemyBtn} ${styles.enemyBtnWin} ${enemy.today === 'resisted' ? styles.enemyBtnActive : ''}`}
                            disabled={busyHere}
                            onClick={() => logEnemy(enemy.id, true)}
                          >
                            Resisted
                          </button>
                          <button
                            type="button"
                            className={`${styles.enemyBtn} ${styles.enemyBtnLose} ${enemy.today === 'gave' ? styles.enemyBtnActive : ''}`}
                            disabled={busyHere}
                            onClick={() => logEnemy(enemy.id, false)}
                          >
                            Gave in
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className={styles.railEmpty}>
                  No enemies tracked yet. Name the temptations you are fighting in Habits.
                </p>
              )}

              <p className={styles.railNote}>
                <InfoIcon className={styles.railNoteIcon} /> Enemies are tracked, never rewarded. Logging honestly costs no XP.
              </p>
            </section>

            {/* G. SNAPSHOTS */}
            <section className={styles.railCard} aria-labelledby="snapshots-heading">
              <header className={styles.railHead}>
                <h2 id="snapshots-heading" className={styles.railTitle}>Daily snapshots</h2>
                <span className={styles.railChip}>Today</span>
              </header>

              <div className={styles.snapshotList}>
                {board.snapshots.map(snapshot => (
                  <article key={snapshot.vector} className={`${styles.snapshot} ${styles[`snapshot${cap(snapshot.vector)}`]}`}>
                    <div className={styles.snapshotHead}>
                      <span className={styles.snapshotTitle}>
                        <VectorGlyph vector={snapshot.vector} className={styles.snapshotGlyph} /> {snapshot.title}
                      </span>
                    </div>
                    <div className={styles.snapshotTiles}>
                      {snapshot.tiles.map(tile => (
                        <div key={tile.label} className={styles.snapshotTile}>
                          <span className={styles.snapshotTileLabel}>{tile.label}</span>
                          <span className={`${styles.snapshotTileValue} tabular-nums`}>
                            {tile.value}{tile.unit ? <em>{tile.unit}</em> : null}
                          </span>
                        </div>
                      ))}
                    </div>
                    {snapshot.note && <p className={styles.snapshotNote}>{snapshot.note}</p>}
                  </article>
                ))}
              </div>
            </section>

            {/* H. LEDGER */}
            <section className={styles.railCard} aria-labelledby="ledger-heading">
              <header className={styles.railHead}>
                <div className={styles.panelTitleWrap}>
                  <HistoryIcon className={styles.railIcon} />
                  <h2 id="ledger-heading" className={styles.railTitle}>Recent XP ledger</h2>
                </div>
                <span className={`${styles.railChipGreen} tabular-nums`}>+{formatNumber(board.todayXp)} XP today</span>
              </header>

              {board.ledger.length > 0 ? (
                <ul className={styles.ledgerList}>
                  {board.ledger.map(entry => (
                    <li key={entry.id} className={styles.ledgerRow}>
                      <span className={`${styles.ledgerAmount} ${styles[`ledger${cap(entry.vector)}`]} tabular-nums`}>
                        {entry.amount > 0 ? '+' : ''}{formatNumber(entry.amount)} XP
                      </span>
                      <div className={styles.ledgerText}>
                        <span className={styles.ledgerTitle}>{entry.label}</span>
                        <span className={styles.ledgerMeta}>
                          {VECTOR_LABEL[entry.vector]} · {new Date(entry.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                          {entry.date === board.today ? ', today' : ''}
                        </span>
                      </div>
                      <CheckIcon className={styles.ledgerCheck} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.railEmpty}>No XP credited yet. Complete a source record to open the ledger.</p>
              )}

              <Link className={styles.railFootLink} href="/character">View full XP history <ArrowRightIcon className={styles.footIcon} /></Link>
            </section>

            {/* I. DEADLINES */}
            <section className={styles.railCard} aria-labelledby="deadlines-heading">
              <header className={styles.railHead}>
                <h2 id="deadlines-heading" className={styles.railTitle}>Approaching deadlines</h2>
                <BellIcon className={`${styles.railIcon} ${styles.railIconRed}`} />
              </header>

              {board.deadlines.length > 0 ? (
                <ul className={styles.deadlineList}>
                  {board.deadlines.map(item => (
                    <li key={item.id} className={`${styles.deadlineRow} ${item.atRisk ? styles.deadlineRowRisk : ''}`}>
                      <div className={styles.deadlineText}>
                        <span className={styles.deadlineTitle}>{item.title}</span>
                        <span className={styles.deadlineMeta}>
                          {item.context} · {item.daysLeft < 0 ? `${Math.abs(item.daysLeft)}d overdue` : item.daysLeft === 0 ? 'Today' : `In ${item.daysLeft} ${item.daysLeft === 1 ? 'day' : 'days'}`}
                        </span>
                      </div>
                      <span className={`${styles.deadlineTag} ${item.atRisk ? styles.deadlineTagRisk : styles.deadlineTagOk}`}>
                        {item.atRisk ? 'At risk' : 'On track'}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.railEmpty}>No upcoming deadlines in the next three weeks.</p>
              )}
            </section>

            {isDemoBoard && (
              <p className={styles.demoNote}>
                <PlusIcon className={styles.railNoteIcon} /> Demo workspace · records are stored in this browser only.
              </p>
            )}
          </div>
        </div>
      </div>

      {focusFull && (
        <div
          className={styles.focusOverlay}
          role="dialog"
          aria-modal="true"
          aria-label="Focus session timer"
        >
          <button
            type="button"
            className={styles.focusOverlayClose}
            onClick={() => setFocusFull(false)}
            aria-label="Exit full-screen timer"
          >
            <CloseIcon className={styles.focusOverlayCloseIcon} />
          </button>

          <div className={styles.focusOverlayInner}>
            <span className={styles.focusOverlayKicker}>
              <TimerIcon className={styles.focusOverlayKickerIcon} />
              Focus session · {timerPreset}/{Math.max(1, Math.round(timerPreset / 5))} pomodoro
            </span>

            <span className={`${styles.focusOverlayTimer} display-kpi tabular-nums`}>
              {pad(Math.floor(timerSeconds / 60))}:{pad(timerSeconds % 60)}
            </span>

            <span className={styles.focusOverlayState}>
              {timerRunning ? 'In session — stay with it' : timerSeconds === 0 ? 'Block complete' : 'Paused'}
            </span>

            <span className={styles.focusOverlayProgress} aria-hidden="true">
              <span className={styles.focusOverlayProgressFill} style={{ width: `${timerProgress}%` }} />
            </span>

            <div className={styles.focusOverlayTask}>
              <span className={styles.focusOverlayTaskLabel}>Focusing on</span>
              <strong className={styles.focusOverlayTaskTitle}>
                {focusTask ? focusTask.title : 'No task selected'}
              </strong>
              <span className={styles.focusOverlayTaskMeta}>
                {focusTask ? `${VECTOR_LABEL[focusTask.vector]} · ${focusTask.quest}` : 'Pick a task from the dashboard to label this block.'}
              </span>
            </div>

            <div className={styles.focusOverlayActions}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setTimerRunning(running => !running)}
                disabled={timerSeconds === 0}
              >
                {timerRunning
                  ? <><PauseIcon className={styles.btnIcon} /> Pause</>
                  : <><PlayIcon className={styles.btnIcon} /> Resume</>}
              </button>
              <button
                type="button"
                className={styles.focusOverlayEnd}
                onClick={endFocus}
              >
                End session
              </button>
            </div>

            <p className={styles.focusOverlayNote}>
              The whole screen shows only your timer. Press Escape to step out — the session keeps running.
            </p>
          </div>
        </div>
      )}

      {toast && (
        <div className={`${styles.toast} ${toast.tone === 'success' ? styles.toastSuccess : styles.toastError}`} role="status">
          {toast.tone === 'success' ? <CheckIcon className={styles.toastIcon} /> : <InfoIcon className={styles.toastIcon} />}
          {toast.message}
        </div>
      )}
    </AppShell>
  );
}

/* ════════════════════════════════════════════════════════════════════════
   SMALL COMPONENTS
   ════════════════════════════════════════════════════════════════════════ */

function cap(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function VectorGlyph({ vector, className }: { vector: Vector; className?: string }) {
  if (vector === 'mind') return <PsychologyIcon className={className} />;
  if (vector === 'muscle') return <DumbbellIcon className={className} />;
  return <PaymentsIcon className={className} />;
}

function EmptyRow({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className={styles.emptyRow}>
      <div>
        <h3>{title}</h3>
        <p>{body}</p>
      </div>
      {action}
    </div>
  );
}
