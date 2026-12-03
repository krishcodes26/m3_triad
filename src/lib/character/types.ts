/**
 * Character sheet + telemetry types.
 *
 * The Character screen is a read-only projection of authoritative records
 * (`xp_ledger` when present, otherwise completed domain records) plus a small
 * identity/settings surface. Nothing here writes XP.
 */

import type { CalendarData, LedgerEntry } from '@/app/calendar/types';
import type { Vector } from '@/app/habits/types';
import type { CharacterProgressSnapshot } from '@/lib/progression/calculator';
import type { RankConfig } from '@/lib/progression/config';

export type RangeKey = 'this_week' | 'last_week' | 'last_30' | 'this_month' | 'last_90' | 'custom';
export type StreamFilter = 'all' | Vector;

export interface DateRange {
  key: RangeKey;
  from: string;
  to: string;
  label: string;
  detail: string;
  days: number;
}

export interface ProfileData {
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  timezone: string;
  locale: string;
  privacy_mode: boolean;
}

export interface MealRow {
  id: string;
  entry_date: string;
  protein_g: number | null;
  calories: number | null;
}

export interface UnlockedAchievement {
  name: string;
  unlocked_at: string;
  evidence_reference: string | null;
}

export type DataMode = 'demo' | 'cloud' | 'local';

export interface SecurityInfo {
  mode: 'demo' | 'live';
  email: string | null;
  created_at: string | null;
  last_sign_in_at: string | null;
  mfa: 'enabled' | 'disabled' | 'unknown' | 'demo';
}

export interface CharacterData {
  profile: ProfileData;
  base: CalendarData;
  meals: MealRow[];
  unlocks: UnlockedAchievement[];
  security: SecurityInfo;
  /** Cached vector totals from `vector_progress`, used only when no ledger exists. */
  cacheVectorXp: { mind: number; muscle: number; money: number } | null;
}

export type ProgressionSourceKey = 'ledger' | 'cache' | 'computed' | 'empty';

export interface ProgressionSource {
  key: ProgressionSourceKey;
  label: string;
  detail: string;
}

export interface TelemetryMetric {
  key: string;
  label: string;
  value: number | null;
  unit: string;
  source: string;
  definition: string;
  precision?: number;
}

export interface ProtocolAdherence {
  completed: number;
  due: number;
  rate: number | null;
}

export interface VectorTelemetry {
  vector: Vector;
  label: string;
  purpose: string;
  periodXp: number;
  lifetimeXp: number;
  todayXp: number;
  level: number;
  tierXp: number;
  tierRequired: number;
  tierProgress: number;
  activeDays: number;
  adherence: ProtocolAdherence;
  metrics: TelemetryMetric[];
  recent: LedgerEntry | null;
}

export interface TrendBucket {
  key: string;
  label: string;
  from: string;
  to: string;
  mind: number;
  muscle: number;
  money: number;
  total: number;
}

export interface Distribution {
  mind: number;
  muscle: number;
  money: number;
  total: number;
  mindPct: number;
  musclePct: number;
  moneyPct: number;
}

export interface ConsistencyDay {
  date: string;
  mind: boolean;
  muscle: boolean;
  money: boolean;
}

export interface Milestone {
  id: string;
  at: string;
  date: string;
  kind: 'character' | 'vector';
  title: string;
  detail: string;
}

export type BadgeState = 'unlocked' | 'eligible' | 'locked' | 'untracked';

export interface BadgeView {
  code: string;
  name: string;
  description: string;
  vector: Vector | 'cross';
  tier: number;
  rewardXp: number;
  rewardVector: Vector;
  state: BadgeState;
  current: number | null;
  target: number | null;
  unit: string;
  source: string;
  unlockedAt: string | null;
  evidence: string | null;
}

export interface CharacterView {
  profile: ProfileData;
  range: DateRange;
  snapshot: CharacterProgressSnapshot;
  rankProgress: {
    currentRank: RankConfig;
    nextRank: RankConfig | null;
    unmetRequirements: string[];
  };
  source: ProgressionSource;
  dataMode: DataMode;
  ledgerAuthoritative: boolean;
  lifetimeXp: number;
  periodXp: number;
  todayXp: number;
  activeDays: number;
  daysInRange: number;
  crossVectorDays: number;
  currentCrossVectorStreak: number;
  bestCrossVectorStreak: number;
  questTasksCompleted: number;
  adherence: ProtocolAdherence;
  distribution: Distribution;
  trend: TrendBucket[];
  consistency: ConsistencyDay[];
  vectors: VectorTelemetry[];
  milestones: Milestone[];
  badges: BadgeView[];
  ledger: LedgerEntry[];
  periodLedger: LedgerEntry[];
  ledgerCumulativeXp: Record<string, number>;
  hasAnyRecords: boolean;
}
