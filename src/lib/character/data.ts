/**
 * Character data layer.
 *
 * Live mode reads Supabase; demo mode reads the seeded browser stores. The
 * screen never writes progression data — only the identity/preferences fields
 * owned by `user_profiles`.
 */

import { loadCalendarData } from '@/app/calendar/data';
import type { CalendarData } from '@/app/calendar/types';
import { buildLedger, flattenTasks } from '@/app/calendar/types';
import { getHabits } from '@/app/habits/data';
import { dateKey as habitDateKey, todayKey } from '@/app/habits/types';
import { getQuests } from '@/app/quests/data';
import { getWorkoutSnapshot } from '@/app/workout/data';
import { isDemoMode } from '@/lib/demo';
import { getDemoProfile, saveDemoProfile } from '@/lib/demo/profile';
import { supabase } from '@/lib/supabase';
import { calculateProgressionSnapshot, type CharacterProgressSnapshot } from '@/lib/progression/calculator';
import type {
  CharacterData, MealRow, ProgressionSourceKey, ProfileData, SecurityInfo, UnlockedAchievement,
} from './types';

export const PROGRESSION_UPDATED_EVENT = 'm3:progression-updated';

export interface CharacterSummary {
  snapshot: CharacterProgressSnapshot;
  lifetimeXp: number;
  todayXp: number;
  sourceKey: ProgressionSourceKey;
  sourceLabel: string;
}

function defaultProfile(displayName?: string | null): ProfileData {
  let timezone = 'UTC';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    /* keep UTC */
  }
  return {
    display_name: displayName?.trim() || null,
    bio: null,
    avatar_url: null,
    timezone,
    locale: 'en-GB',
    privacy_mode: true,
  };
}

function localDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return habitDateKey(date);
}

function rowToProfile(row: Record<string, unknown> | null): ProfileData {
  if (!row) return defaultProfile();
  return {
    display_name: row.display_name == null ? null : String(row.display_name),
    bio: row.bio == null ? null : String(row.bio),
    avatar_url: row.avatar_url == null ? null : String(row.avatar_url),
    timezone: row.timezone ? String(row.timezone) : defaultProfile().timezone,
    locale: row.locale ? String(row.locale) : 'en-GB',
    privacy_mode: row.privacy_mode !== false,
  };
}

function emptyCalendar(): CalendarData {
  return {
    blocks: [],
    reflections: [],
    quests: [],
    tasks: [],
    habits: [],
    checkIns: [],
    sessions: [],
    focusSessions: [],
    ledger: [],
    storage: 'cloud',
    ledgerAuthoritative: false,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   LOAD
   ════════════════════════════════════════════════════════════════════════ */

export async function loadCharacterData(userId: string): Promise<CharacterData> {
  if (isDemoMode()) {
    const base = await loadCalendarData(userId);
    return {
      profile: getDemoProfile(),
      base,
      meals: [],
      unlocks: [],
      security: {
        mode: 'demo',
        email: null,
        created_at: null,
        last_sign_in_at: new Date().toISOString(),
        mfa: 'demo',
      },
      cacheVectorXp: null,
    };
  }

  const [base, profileResult, mealResult, unlockResult, vectorResult, mfaResult] = await Promise.allSettled([
    loadCalendarData(userId),
    supabase.from('user_profiles').select('*').eq('user_id', userId).maybeSingle(),
    supabase
      .from('meal_entries')
      .select('id, entry_date, protein_g, calories')
      .eq('user_id', userId)
      .order('entry_date', { ascending: false })
      .limit(5000),
    supabase
      .from('user_achievements')
      .select('unlocked_at, evidence_reference, achievement:achievements(name)')
      .eq('user_id', userId),
    supabase.from('vector_progress').select('vector, xp').eq('user_id', userId),
    supabase.auth.mfa.listFactors(),
  ]);

  if (base.status === 'rejected') {
    throw base.reason instanceof Error ? base.reason : new Error('Could not load Character records.');
  }

  const profile = profileResult.status === 'fulfilled' && !profileResult.value.error
    ? rowToProfile(profileResult.value.data as Record<string, unknown> | null)
    : defaultProfile();

  const meals: MealRow[] = mealResult.status === 'fulfilled' && !mealResult.value.error
    ? (mealResult.value.data ?? []).map((row: Record<string, unknown>) => ({
        id: String(row.id),
        entry_date: String(row.entry_date ?? '').slice(0, 10),
        protein_g: row.protein_g == null ? null : Number(row.protein_g),
        calories: row.calories == null ? null : Number(row.calories),
      }))
    : [];

  const unlocks: UnlockedAchievement[] = unlockResult.status === 'fulfilled' && !unlockResult.value.error
    ? (unlockResult.value.data ?? []).flatMap((row: Record<string, unknown>) => {
        const relation = row.achievement as { name?: string } | Array<{ name?: string }> | null;
        const name = Array.isArray(relation) ? relation[0]?.name : relation?.name;
        if (!name) return [];
        return [{
          name,
          unlocked_at: String(row.unlocked_at ?? ''),
          evidence_reference: row.evidence_reference == null ? null : String(row.evidence_reference),
        }];
      })
    : [];

  let cacheVectorXp: CharacterData['cacheVectorXp'] = null;
  if (vectorResult.status === 'fulfilled' && !vectorResult.value.error && vectorResult.value.data?.length) {
    const totals = { mind: 0, muscle: 0, money: 0 };
    for (const row of vectorResult.value.data as Array<{ vector?: string; xp?: number | null }>) {
      if (row.vector === 'mind' || row.vector === 'muscle' || row.vector === 'money') {
        totals[row.vector] = Number(row.xp ?? 0);
      }
    }
    cacheVectorXp = totals;
  }

  let mfa: SecurityInfo['mfa'] = 'unknown';
  if (mfaResult.status === 'fulfilled') {
    const factors = mfaResult.value.data?.totp ?? [];
    mfa = factors.some(factor => factor.status === 'verified') ? 'enabled' : 'disabled';
  }

  return {
    profile,
    base: base.value,
    meals,
    unlocks,
    security: {
      mode: 'live',
      email: null,
      created_at: null,
      last_sign_in_at: null,
      mfa,
    },
    cacheVectorXp,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   SAVE IDENTITY
   ════════════════════════════════════════════════════════════════════════ */

export interface ProfileSaveResult {
  profile: ProfileData;
  message: string;
}

export async function saveCharacterProfile(
  userId: string,
  patch: Partial<Pick<ProfileData, 'display_name' | 'bio' | 'timezone' | 'locale' | 'privacy_mode'>>,
): Promise<ProfileSaveResult> {
  if (isDemoMode()) {
    const profile = saveDemoProfile(patch);
    return { profile, message: 'Profile saved to this browser’s demo store.' };
  }

  const { data, error } = await supabase
    .from('user_profiles')
    .update(patch)
    .eq('user_id', userId)
    .select('*')
    .maybeSingle();

  if (error) throw new Error(error.message || 'Could not save your profile.');

  if (!data) {
    const { data: inserted, error: insertError } = await supabase
      .from('user_profiles')
      .insert({ user_id: userId, ...defaultProfile(), ...patch })
      .select('*')
      .single();
    if (insertError) throw new Error(insertError.message || 'Could not create your profile.');
    return { profile: rowToProfile(inserted as Record<string, unknown>), message: 'Profile created and saved.' };
  }

  return { profile: rowToProfile(data as Record<string, unknown>), message: 'Profile changes saved.' };
}

/* ════════════════════════════════════════════════════════════════════════
   LIGHT SUMMARY (application shell)
   ════════════════════════════════════════════════════════════════════════ */

function totalsFromCalendar(base: CalendarData): { mind: number; muscle: number; money: number } {
  const totals = { mind: 0, muscle: 0, money: 0 };
  for (const entry of buildLedger(base)) totals[entry.vector] += entry.amount;
  return {
    mind: Math.max(0, totals.mind),
    muscle: Math.max(0, totals.muscle),
    money: Math.max(0, totals.money),
  };
}

async function computedTotals(userId: string): Promise<{ mind: number; muscle: number; money: number }> {
  if (isDemoMode()) {
    const [quests, habits, workouts] = await Promise.all([
      getQuests(userId),
      getHabits(userId),
      getWorkoutSnapshot(userId),
    ]);
    const base: CalendarData = {
      ...emptyCalendar(),
      quests,
      tasks: flattenTasks(quests),
      habits: habits.habits,
      checkIns: habits.checkIns,
      sessions: workouts.sessions,
      storage: 'demo',
    };
    return totalsFromCalendar(base);
  }

  const [quests, habits, workouts] = await Promise.all([
    getQuests(userId),
    getHabits(userId),
    getWorkoutSnapshot(userId),
  ]);
  const base: CalendarData = {
    ...emptyCalendar(),
    quests,
    tasks: flattenTasks(quests),
    habits: habits.habits,
    checkIns: habits.checkIns,
    sessions: workouts.sessions,
    storage: workouts.storage,
  };
  return totalsFromCalendar(base);
}

export async function getCharacterSummary(userId: string): Promise<CharacterSummary> {
  const today = todayKey();
  let totals = { mind: 0, muscle: 0, money: 0 };
  let todayXp = 0;
  let sourceKey: ProgressionSourceKey = 'empty';
  let sourceLabel = 'No XP records yet';

  if (isDemoMode()) {
    const [quests, habits, workouts] = await Promise.all([
      getQuests(userId),
      getHabits(userId),
      getWorkoutSnapshot(userId),
    ]);
    const base: CalendarData = {
      ...emptyCalendar(),
      quests,
      tasks: flattenTasks(quests),
      habits: habits.habits,
      checkIns: habits.checkIns,
      sessions: workouts.sessions,
      storage: 'demo',
    };
    const entries = buildLedger(base);
    const demoTotals = { mind: 0, muscle: 0, money: 0 };
    for (const entry of entries) demoTotals[entry.vector] += entry.amount;
    totals = {
      mind: Math.max(0, demoTotals.mind),
      muscle: Math.max(0, demoTotals.muscle),
      money: Math.max(0, demoTotals.money),
    };
    todayXp = entries
      .filter(entry => entry.date === today)
      .reduce((total, entry) => total + entry.amount, 0);
    sourceKey = totals.mind + totals.muscle + totals.money > 0 ? 'computed' : 'empty';
    sourceLabel = sourceKey === 'computed' ? 'Recomputed from completed records' : 'No XP records yet';
  } else {
    const ledgerResult = await supabase
      .from('xp_ledger')
      .select('vector, amount, created_at')
      .eq('user_id', userId)
      .limit(10000);

    if (!ledgerResult.error && ledgerResult.data?.length) {
      const ledgerTotals = { mind: 0, muscle: 0, money: 0 };
      for (const row of ledgerResult.data as Array<{ vector?: string; amount?: number | null; created_at?: string }>) {
        const amount = Number(row.amount ?? 0);
        if (row.vector === 'mind' || row.vector === 'muscle' || row.vector === 'money') {
          ledgerTotals[row.vector] += amount;
        }
        if (row.created_at && localDate(row.created_at) === today) todayXp += amount;
      }
      totals = {
        mind: Math.max(0, ledgerTotals.mind),
        muscle: Math.max(0, ledgerTotals.muscle),
        money: Math.max(0, ledgerTotals.money),
      };
      sourceKey = 'ledger';
      sourceLabel = 'Immutable XP ledger';
    } else {
      const vectorResult = await supabase
        .from('vector_progress')
        .select('vector, xp')
        .eq('user_id', userId);
      if (!vectorResult.error && vectorResult.data?.length) {
        const cached = { mind: 0, muscle: 0, money: 0 };
        for (const row of vectorResult.data as Array<{ vector?: string; xp?: number | null }>) {
          if (row.vector === 'mind' || row.vector === 'muscle' || row.vector === 'money') {
            cached[row.vector] = Number(row.xp ?? 0);
          }
        }
        if (cached.mind + cached.muscle + cached.money > 0) {
          totals = cached;
          sourceKey = 'cache';
          sourceLabel = 'Cached vector totals';
        }
      }

      if (sourceKey !== 'cache') {
        totals = await computedTotals(userId);
        sourceKey = totals.mind + totals.muscle + totals.money > 0 ? 'computed' : 'empty';
        sourceLabel = sourceKey === 'computed' ? 'Recomputed from completed records' : 'No XP records yet';
      }
    }
  }

  const snapshot = calculateProgressionSnapshot(totals.mind, totals.muscle, totals.money);
  return {
    snapshot,
    lifetimeXp: snapshot.lifetimeXp,
    todayXp,
    sourceKey,
    sourceLabel,
  };
}
