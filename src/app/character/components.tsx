'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import type {
  BadgeView, ConsistencyDay, Distribution, TelemetryMetric, TrendBucket, VectorTelemetry,
} from '@/lib/character/types';
import type { Vector } from '@/app/habits/types';
import styles from './page.module.css';

/* ════════════════════════════════════════════════════════════════════════
   FORMATTING
   ════════════════════════════════════════════════════════════════════════ */

export function formatNumber(value: number | null | undefined, precision = 0): string {
  if (value == null || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat('en-GB', {
    maximumFractionDigits: precision,
    minimumFractionDigits: 0,
  }).format(value);
}

export function formatPercent(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  return `${Math.round(value)}%`;
}

export function formatSigned(value: number | null | undefined, precision = 0): string {
  if (value == null || Number.isNaN(value)) return '—';
  return `${value > 0 ? '+' : ''}${formatNumber(value, precision)}`;
}

type Tone = 'purple' | 'green' | 'red' | 'ink';

function toneClass(base: string, tone: Tone): string {
  return `${base} ${base}${tone[0].toUpperCase()}${tone.slice(1)}`;
}

/* ════════════════════════════════════════════════════════════════════════
   ICONS
   ════════════════════════════════════════════════════════════════════════ */

export function VectorIcon({ vector, className }: { vector: Vector; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {vector === 'mind' ? (
        <>
          <path d="M9.5 3.5A2.9 2.9 0 0 0 6.6 6a3 3 0 0 0-1.1 5.6A3 3 0 0 0 8 17h1.5v3h5v-3H16a3 3 0 0 0 2.5-5.4A3 3 0 0 0 17.4 6a2.9 2.9 0 0 0-2.9-2.5 2.9 2.9 0 0 0-2.5 1.4 2.9 2.9 0 0 0-2.5-1.4Z" />
          <path d="M12 4.9V20M8 8.5h2.5M8 12.5h2M16 8.5h-2.5M16 12.5h-2" />
        </>
      ) : vector === 'muscle' ? (
        <>
          <path d="M4 9v6M7.5 6.5v11M16.5 6.5v11M20 9v6M7.5 12h9" />
        </>
      ) : (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 6.8v10.4M15 9.2c0-1.4-1.3-2.5-3-2.5s-3 1-3 2.4c0 3.3 6 1.6 6 4.8 0 1.4-1.3 2.4-3 2.4s-3-1.1-3-2.5" />
        </>
      )}
    </svg>
  );
}

/* ════════════════════════════════════════════════════════════════════════
   LAYOUT PRIMITIVES
   ════════════════════════════════════════════════════════════════════════ */

export function SectionHeader({
  index, title, description, id, actions,
}: {
  index: string;
  title: string;
  description?: string;
  id?: string;
  actions?: ReactNode;
}) {
  return (
    <header className={styles.sectionHead}>
      <span className={styles.sectionIndex} aria-hidden="true">
        <i className={styles.sectionMark} />
        {index}
      </span>
      <div className={styles.sectionHeadText}>
        <h2 id={id}>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className={styles.sectionActions}>{actions}</div>}
    </header>
  );
}

export function ProgressBar({
  value, label, tone = 'purple', hideText = false,
}: {
  value: number | null;
  label: string;
  tone?: 'purple' | 'green' | 'ink' | 'mind' | 'muscle' | 'money';
  hideText?: boolean;
}) {
  const safe = value == null ? 0 : Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className={styles.progressWrap}>
      {!hideText && (
        <div className={styles.progressMeta}>
          <span>{label}</span>
          <span className="tabular-nums">{value == null ? '—' : `${safe}%`}</span>
        </div>
      )}
      <div
        className={styles.progressTrack}
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={safe}
        aria-valuetext={value == null ? 'No data' : `${safe}%`}
      >
        <span className={`${styles.progressFill} ${styles[`tone${tone[0].toUpperCase()}${tone.slice(1)}`]}`} style={{ width: `${safe}%` }} />
      </div>
      {hideText && <span className="visually-hidden">{label}: {value == null ? 'no data' : `${safe}%`}</span>}
    </div>
  );
}

export function SourceChip({ children, kind = 'calc' }: { children: ReactNode; kind?: 'ledger' | 'calc' | 'user' | 'missing' | 'demo' | 'live' }) {
  return <span className={`${styles.sourceChip} ${styles[`source${kind[0].toUpperCase()}${kind.slice(1)}`]}`}>{children}</span>;
}

export function Stat({
  label, value, unit, hint, tone = 'purple', precision = 0, missing = 'No source records',
}: {
  label: string;
  value: number | null;
  unit: string;
  hint?: string;
  tone?: Tone;
  precision?: number;
  missing?: string;
}) {
  return (
    <div className={toneClass(styles.stat, tone)}>
      <span className={styles.statLabel}>{label}</span>
      <span className={styles.statValue}>
        {value == null ? <span className={styles.statMissing}>{missing}</span> : (
          <>
            <span className="tabular-nums">{formatNumber(value, precision)}</span>
            <span className={styles.statUnit}>{unit}</span>
          </>
        )}
      </span>
      {hint && <span className={styles.statSource}>{hint}</span>}
    </div>
  );
}

export function DetailMetric({ metric }: { metric: TelemetryMetric }) {
  return (
    <div className={styles.detailMetric}>
      <span className={styles.detailMetricLabel}>{metric.label}</span>
      <span className={styles.detailMetricValue}>
        {metric.value == null ? (
          <span className={styles.detailMetricMissing}>Not recorded</span>
        ) : (
          <>
            <span className="tabular-nums">{formatNumber(metric.value, metric.precision ?? 0)}</span>
            <em className={styles.detailMetricUnit}>{metric.unit}</em>
          </>
        )}
      </span>
    </div>
  );
}

export function EmptyState({
  title, children, action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={styles.emptyState}>
      <span className={styles.emptyMark} aria-hidden="true">∅</span>
      <div>
        <h3>{title}</h3>
        <p>{children}</p>
        {action && <div className={styles.emptyAction}>{action}</div>}
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════
   CHARTS
   ════════════════════════════════════════════════════════════════════════ */

export function DistributionBar({ distribution }: { distribution: Distribution }) {
  const total = distribution.total;
  const label = total > 0
    ? `Period XP distribution: Mind ${formatNumber(distribution.mind)} XP (${distribution.mindPct}%), Muscle ${formatNumber(distribution.muscle)} XP (${distribution.musclePct}%), Money ${formatNumber(distribution.money)} XP (${distribution.moneyPct}%).`
    : 'No XP was recorded in the selected period, so there is no distribution to plot.';

  return (
    <div className={styles.distribution}>
      <div className={styles.distributionBar} role="img" aria-label={label}>
        {total > 0 ? (
          <>
            <span className={styles.distMind} style={{ width: `${distribution.mindPct}%` }} title={`Mind ${distribution.mindPct}%`} />
            <span className={styles.distMuscle} style={{ width: `${distribution.musclePct}%` }} title={`Muscle ${distribution.musclePct}%`} />
            <span className={styles.distMoney} style={{ width: `${distribution.moneyPct}%` }} title={`Money ${distribution.moneyPct}%`} />
          </>
        ) : <span className={styles.distEmpty} />}
      </div>
      <dl className={styles.distributionLegend}>
        <div><dt><span className={styles.legendMind} aria-hidden="true" />Mind</dt><dd className="tabular-nums">{formatNumber(distribution.mind)} XP <span>{distribution.mindPct}%</span></dd></div>
        <div><dt><span className={styles.legendMuscle} aria-hidden="true" />Muscle</dt><dd className="tabular-nums">{formatNumber(distribution.muscle)} XP <span>{distribution.musclePct}%</span></dd></div>
        <div><dt><span className={styles.legendMoney} aria-hidden="true" />Money</dt><dd className="tabular-nums">{formatNumber(distribution.money)} XP <span>{distribution.moneyPct}%</span></dd></div>
      </dl>
    </div>
  );
}

export function TrendChart({
  buckets, stream, rangeLabel,
}: {
  buckets: TrendBucket[];
  stream: 'all' | 'mind' | 'muscle' | 'money';
  rangeLabel: string;
}) {
  const values = buckets.map(bucket => stream === 'all' ? bucket.total : bucket[stream]);
  const max = Math.max(1, ...values);
  const total = buckets.reduce((sum, bucket) => sum + bucket.total, 0);
  const summary = buckets.length === 0
    ? 'No trend data for this range.'
    : `${rangeLabel}: ${buckets.length} buckets, ${formatNumber(total)} XP in total. Peak bucket ${Math.max(...values)} XP${stream === 'all' ? '' : ` for ${stream}`}.`;

  function series(value: number, kind: 'mind' | 'muscle' | 'money') {
    if (value <= 0) return null;
    if (stream !== 'all' && stream !== kind) return null;
    return (
      <span
        key={kind}
        className={`${styles.barSegment} ${styles[`bar${kind[0].toUpperCase()}${kind.slice(1)}`]}`}
        style={{ height: `${(value / max) * 100}%` }}
        title={`${kind[0].toUpperCase()}${kind.slice(1)}: ${formatNumber(value)} XP`}
      />
    );
  }

  return (
    <div className={styles.trend}>
      <div className={styles.trendLegend}>
        <span><i className={styles.legendMind} aria-hidden="true" />Mind</span>
        <span><i className={styles.legendMuscle} aria-hidden="true" />Muscle</span>
        <span><i className={styles.legendMoney} aria-hidden="true" />Money</span>
        <span className={styles.trendUnit}>XP per bucket</span>
      </div>

      <div className={styles.trendPlot} role="img" aria-label={summary}>
        <div className={styles.trendAxis} aria-hidden="true">
          <span>{formatNumber(max)}</span>
          <span>{formatNumber(Math.round(max / 2))}</span>
          <span>0</span>
        </div>
        <div className={styles.trendColumns}>
          {buckets.map(bucket => (
            <div className={styles.trendColumn} key={bucket.key}>
              <div className={styles.trendBar} title={`${bucket.label}: ${formatNumber(bucket.total)} XP`}>
                {series(bucket.mind, 'mind')}
                {series(bucket.muscle, 'muscle')}
                {series(bucket.money, 'money')}
              </div>
              <span className={styles.trendLabel}>{bucket.label}</span>
            </div>
          ))}
        </div>
      </div>

      <details className={styles.dataTable}>
        <summary>Data table for this chart</summary>
        <table>
          <caption>{rangeLabel} — XP by bucket and vector</caption>
          <thead>
            <tr><th scope="col">Bucket</th><th scope="col">Mind</th><th scope="col">Muscle</th><th scope="col">Money</th><th scope="col">Total</th></tr>
          </thead>
          <tbody>
            {buckets.map(bucket => (
              <tr key={bucket.key}>
                <th scope="row">{bucket.label}</th>
                <td className="tabular-nums">{formatNumber(bucket.mind)}</td>
                <td className="tabular-nums">{formatNumber(bucket.muscle)}</td>
                <td className="tabular-nums">{formatNumber(bucket.money)}</td>
                <td className="tabular-nums">{formatNumber(bucket.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

export function ConsistencyStrip({ days }: { days: ConsistencyDay[] }) {
  const complete = days.filter(day => day.mind && day.muscle && day.money).length;
  return (
    <div className={styles.consistency}>
      <div className={styles.consistencyLegend}>
        <span><i className={styles.legendMind} aria-hidden="true" />Mind</span>
        <span><i className={styles.legendMuscle} aria-hidden="true" />Muscle</span>
        <span><i className={styles.legendMoney} aria-hidden="true" />Money</span>
        <span className={styles.consistencySummary}>{complete} cross-vector {complete === 1 ? 'day' : 'days'}</span>
      </div>
      <div className={styles.consistencyGrid} role="img" aria-label={`Daily vector activity. ${complete} days had Mind, Muscle and Money activity.`}>
        {days.map(day => {
          const title = `${day.date}: ${[day.mind ? 'Mind' : null, day.muscle ? 'Muscle' : null, day.money ? 'Money' : null].filter(Boolean).join(', ') || 'no XP activity'}`;
          return (
            <span className={styles.consistencyDay} key={day.date} title={title}>
              <i className={day.mind ? styles.dayOn : styles.dayOff} aria-hidden="true" />
              <i className={day.muscle ? styles.dayOn : styles.dayOff} aria-hidden="true" />
              <i className={day.money ? styles.dayOn : styles.dayOff} aria-hidden="true" />
              <span className="visually-hidden">{title}</span>
            </span>
          );
        })}
      </div>
      {days.length === 0 && <p className={styles.muted}>No days in this range.</p>}
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════
   BADGES
   ════════════════════════════════════════════════════════════════════════ */

const BADGE_STATE_LABEL: Record<BadgeView['state'], string> = {
  unlocked: 'Unlocked',
  eligible: 'Criteria met',
  locked: 'Locked',
  untracked: 'Not tracked',
};

export function BadgeCard({ badge }: { badge: BadgeView }) {
  const progress = badge.current != null && badge.target
    ? Math.min(100, Math.round((badge.current / badge.target) * 100))
    : null;
  const vectorLabel = badge.vector === 'cross'
    ? 'Cross-vector'
    : `${badge.vector[0].toUpperCase()}${badge.vector.slice(1)}`;

  return (
    <article className={`${styles.badgeCard} ${styles[`badge${badge.state[0].toUpperCase()}${badge.state.slice(1)}`]}`}>
      <div className={styles.badgeTop}>
        <span className={styles.badgeMark} aria-hidden="true">{badge.tier}</span>
        <div>
          <h3>{badge.name}</h3>
          <p className={styles.badgeMeta}>{vectorLabel} · Tier {badge.tier}</p>
        </div>
        <span className={`${styles.badgeState} ${styles[`state${badge.state[0].toUpperCase()}${badge.state.slice(1)}`]}`}>{BADGE_STATE_LABEL[badge.state]}</span>
      </div>
      <p className={styles.badgeDescription}>{badge.description}</p>
      {badge.current != null && badge.target != null && (
        <div className={styles.badgeProgress}>
          <ProgressBar value={progress} label={`${formatNumber(badge.current, 1)} / ${formatNumber(badge.target)} ${badge.unit}`} tone={badge.state === 'unlocked' ? 'green' : 'purple'} />
        </div>
      )}
      <div className={styles.badgeFoot}>
        <span>+{formatNumber(badge.rewardXp)} XP · {badge.vector === 'cross' ? 'cross-vector' : badge.rewardVector}</span>
        {badge.unlockedAt && <span>Unlocked {new Date(badge.unlockedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
      </div>
    </article>
  );
}

/* ════════════════════════════════════════════════════════════════════════
   VECTOR CARD
   ════════════════════════════════════════════════════════════════════════ */

const CORE_METRIC_LIMIT = 3;

export function VectorCard({
  vector, onViewDetail,
}: {
  vector: VectorTelemetry;
  onViewDetail: (vector: Vector) => void;
}) {
  const recent = vector.recent;
  const coreMetrics = vector.metrics
    .filter(metric => metric.key !== `${vector.vector}-xp`)
    .slice(0, CORE_METRIC_LIMIT);

  return (
    <article className={`${styles.vectorCard} ${styles[`vectorCard${vector.vector[0].toUpperCase()}${vector.vector.slice(1)}`]}`} aria-labelledby={`vector-${vector.vector}`}>
      <header className={styles.vectorHead}>
        <span className={styles.vectorKicker}>Vector · {vector.purpose}</span>
        <span className={styles.vectorRank}>Rank {vector.level >= 20 ? 'B' : vector.level >= 10 ? 'C' : 'D'}</span>
      </header>

      <div className={styles.vectorTitleRow}>
        <span className={styles.vectorIconTile}>
          <VectorIcon vector={vector.vector} className={styles.vectorIcon} />
        </span>
        <div className={styles.vectorTitleText}>
          <h3 id={`vector-${vector.vector}`}>{vector.label}</h3>
          <span className={styles.vectorLevelLabel}>Level {vector.level}</span>
        </div>
        <span className={styles.vectorLevel}>
          <span>LVL</span>
          <strong className="display-kpi">{vector.level}</strong>
        </span>
      </div>

      <div className={styles.vectorTier}>
        <div className={styles.vectorTierMeta}>
          <span>Current tier XP</span>
          <span className="tabular-nums">{formatNumber(vector.tierXp)} / {formatNumber(vector.tierRequired)} XP</span>
        </div>
        <ProgressBar
          value={vector.tierProgress}
          label={`${formatNumber(vector.tierXp)} / ${formatNumber(vector.tierRequired)} XP in level`}
          tone={vector.vector}
        />
      </div>

      <div className={styles.vectorXpRow}>
        <span><strong className="tabular-nums">{formatNumber(vector.lifetimeXp)}</strong> lifetime XP</span>
        <span className={styles.vectorPeriod}>{formatSigned(vector.periodXp)} in range · {formatSigned(vector.todayXp)} today</span>
      </div>

      <div className={styles.vectorMetricsBlock}>
        <span className={styles.vectorMetricsLabel}>Core metrics logged</span>
        <div className={styles.vectorMetricGrid}>
          {coreMetrics.length > 0 ? coreMetrics.map(metric => (
            <div className={styles.vectorMetric} key={metric.key}>
              <strong className="tabular-nums">
                {metric.value == null ? '—' : formatNumber(metric.value, metric.precision ?? 0)}
              </strong>
              <span>{metric.label}</span>
            </div>
          )) : <p className={styles.vectorMetricEmpty}>No metric source records in range.</p>}
        </div>
      </div>

      <div className={styles.vectorRecent}>
        <span className={styles.vectorRecentLabel}>Recent action</span>
        {recent ? (
          <p>
            <strong>+{formatNumber(recent.amount)} XP</strong> · {recent.label}
            <span> · {new Date(recent.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
          </p>
        ) : <p>No credit recorded yet.</p>}
      </div>

      <button
        type="button"
        className={styles.vectorDetailBtn}
        onClick={() => onViewDetail(vector.vector)}
      >
        View in detail
      </button>
    </article>
  );
}

/* ════════════════════════════════════════════════════════════════════════
   VECTOR DETAIL MODAL
   ════════════════════════════════════════════════════════════════════════ */

export function VectorDetailModal({
  vectors, trend, rangeLabel, initialVector, onlyVector, onClose,
}: {
  vectors: VectorTelemetry[];
  trend: TrendBucket[];
  rangeLabel: string;
  initialVector?: Vector | null;
  /** When set, the modal is scoped to this single vector's stats only. */
  onlyVector?: Vector | null;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, [onClose]);

  const scopedVector = onlyVector
    ? vectors.find(vector => vector.vector === onlyVector) ?? null
    : null;
  const scope = scopedVector ? [scopedVector] : vectors;
  const ordered = initialVector
    ? [...scope].sort((a, b) => (a.vector === initialVector ? -1 : b.vector === initialVector ? 1 : 0))
    : scope;

  return (
    <div
      className={styles.detailOverlay}
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.detailPanel} role="dialog" aria-modal="true" aria-labelledby="vector-detail-title">
        <div className={styles.detailAccent} aria-hidden="true" />

        <header className={styles.detailHeader}>
          <div className={styles.detailHeaderIcons} aria-hidden="true">
            {scopedVector ? (
              <span className={styles[`detailHeaderIcon${scopedVector.vector[0].toUpperCase()}${scopedVector.vector.slice(1)}`]}>
                <VectorIcon vector={scopedVector.vector} />
              </span>
            ) : (
              <>
                <span className={styles.detailHeaderIconMind}><VectorIcon vector="mind" /></span>
                <span className={styles.detailHeaderIconMuscle}><VectorIcon vector="muscle" /></span>
                <span className={styles.detailHeaderIconMoney}><VectorIcon vector="money" /></span>
              </>
            )}
          </div>
          <div className={styles.detailHeaderText}>
            <span className={styles.detailEyebrow}>Detailed analysis · {rangeLabel}</span>
            <h2 id="vector-detail-title">
              {scopedVector ? `${scopedVector.label} vector telemetry` : 'Tri-vector telemetry'}
            </h2>
            <p>
              {scopedVector
                ? `Every recorded stat for the ${scopedVector.label} vector. Read-only — this view never awards XP.`
                : 'Mind, Muscle and Money read as one system. Read-only — this view never awards XP.'}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className={styles.detailClose}
            onClick={onClose}
            aria-label="Close detailed telemetry"
          >
            ✕
          </button>
        </header>

        <div className={styles.detailBody}>
          {ordered.map(vector => {
            const values = trend.map(bucket => bucket[vector.vector]);
            const max = Math.max(1, ...values);
            const peak = Math.max(0, ...values);
            const avg = values.length > 0
              ? values.reduce((sum, value) => sum + value, 0) / values.length
              : 0;
            const coreMetrics = vector.metrics.filter(metric => metric.key !== `${vector.vector}-xp`);

            return (
              <article
                className={`${styles.detailCard} ${styles[`detailCard${vector.vector[0].toUpperCase()}${vector.vector.slice(1)}`]}`}
                key={vector.vector}
                aria-labelledby={`detail-${vector.vector}`}
              >
                <header className={styles.detailCardHead}>
                  <span className={styles.detailIconTile}>
                    <VectorIcon vector={vector.vector} className={styles.detailIcon} />
                  </span>
                  <div className={styles.detailCardTitle}>
                    <span className={styles.detailKicker}>Vector · {vector.purpose}</span>
                    <h3 id={`detail-${vector.vector}`}>{vector.label} vector telemetry</h3>
                  </div>
                  <div className={styles.detailChips}>
                    <span className={styles.detailChip}>Level {vector.level}</span>
                    <span className={styles.detailChip}>+{formatNumber(vector.periodXp)} XP in range</span>
                  </div>
                </header>

                <div className={styles.detailChartBlock}>
                  <div className={styles.detailChartHead}>
                    <span className={styles.detailChartTitle}>Vector yield · XP per bucket</span>
                    <span className={styles.detailChartSummary}>
                      avg {formatNumber(avg, 1)} XP · peak {formatNumber(peak)} XP
                    </span>
                  </div>
                  <div
                    className={styles.detailBars}
                    role="img"
                    aria-label={`${vector.label} XP per bucket. Peak ${formatNumber(peak)} XP, average ${formatNumber(avg, 1)} XP.`}
                  >
                    {values.length > 0 ? values.map((value, index) => (
                      <span className={styles.detailBarColumn} key={trend[index].key} title={`${trend[index].label}: ${formatNumber(value)} XP`}>
                        <span
                          className={`${styles.detailBar} ${styles[`detailBar${vector.vector[0].toUpperCase()}${vector.vector.slice(1)}`]}`}
                          style={{ height: value > 0 ? `${Math.max(3, (value / max) * 100)}%` : 0 }}
                        />
                        <span className={styles.detailBarLabel}>{trend[index].label}</span>
                      </span>
                    )) : <p className={styles.muted}>No buckets in this range.</p>}
                  </div>
                </div>

                <div className={styles.detailStats}>
                  <div><span>Lifetime XP</span><strong className="tabular-nums">{formatNumber(vector.lifetimeXp)}</strong></div>
                  <div><span>In range</span><strong className="tabular-nums">{formatNumber(vector.periodXp)}</strong></div>
                  <div><span>Today</span><strong className="tabular-nums">{formatSigned(vector.todayXp)}</strong></div>
                  <div><span>Active days</span><strong className="tabular-nums">{vector.activeDays}</strong></div>
                  <div><span>Adherence</span><strong className="tabular-nums">{formatPercent(vector.adherence.rate)}</strong></div>
                </div>

                <div className={styles.detailMetricsBlock}>
                  <span className={styles.detailMetricsLabel}>Core metrics logged</span>
                  <div className={styles.detailMetricsGrid}>
                    {coreMetrics.length > 0 ? coreMetrics.map(metric => <DetailMetric key={metric.key} metric={metric} />) : (
                      <p className={styles.muted}>No connected metric sources for this vector in the selected range.</p>
                    )}
                  </div>
                </div>

                <div className={styles.detailRecent}>
                  <span className={styles.detailRecentLabel}>Recent action</span>
                  {vector.recent ? (
                    <p>
                      <strong>+{formatNumber(vector.recent.amount)} XP</strong> · {vector.recent.label}
                      {vector.recent.detail ? <span> — {vector.recent.detail}</span> : null}
                    </p>
                  ) : <p>No credit recorded yet.</p>}
                </div>
              </article>
            );
          })}
        </div>

        <footer className={styles.detailFooter}>
          <p>Values marked “Not recorded” have no connected source records. They are not zero.</p>
          <button type="button" className="btn-primary" onClick={onClose}>Close</button>
        </footer>
      </div>
    </div>
  );
}
