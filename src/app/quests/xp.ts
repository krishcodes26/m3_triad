/**
 * XP reward engine for the quest roadmap.
 *
 * XP is never entered by hand: it is *earned* from finished work.
 *   - every completed task credits its priority yield
 *   - every fully completed mission (milestone/plan) credits a mission bonus
 *   - completing an entire quest credits a large quest bonus + badges
 *
 * Missions unlock sequentially: the first mission is always open and every
 * later mission opens only when the mission before it is completed. XP is a
 * reward, not a currency the user can spend or set.
 */

import type { Plan, Quest } from './types';

/** Task yield by priority (1 = high, 2 = medium, 3 = low). */
export const TASK_XP_BY_PRIORITY: Record<number, number> = {
  1: 80,
  2: 50,
  3: 25,
};

export const DEFAULT_TASK_XP = 50;

/** Bonus for completing every task in a mission (milestone/plan). */
export const MILESTONE_BONUS_XP = 120;

/** Bonus for completing an entire quest (every mission finished). */
export const QUEST_COMPLETION_XP = 500;

export function taskXp(task: { priority: number }): number {
  return TASK_XP_BY_PRIORITY[task.priority] ?? DEFAULT_TASK_XP;
}

export function taskClaimedXp(task: { status: string; priority: number }): number {
  return task.status === 'completed' ? taskXp(task) : 0;
}

export function planPotentialXp(plan: Plan): number {
  const tasks = plan.tasks ?? [];
  const taskTotal = tasks.reduce((sum, task) => sum + taskXp(task), 0);
  if (plan.is_unassigned) return taskTotal;
  return taskTotal + MILESTONE_BONUS_XP;
}

export function planEarnedXp(plan: Plan): number {
  const tasks = plan.tasks ?? [];
  const earned = tasks.reduce((sum, task) => sum + taskClaimedXp(task), 0);
  const done = tasks.length > 0
    ? tasks.every(task => task.status === 'completed')
    : plan.status === 'completed';
  if (!done || plan.is_unassigned) return earned;
  return earned + MILESTONE_BONUS_XP;
}

/** XP claimed from every quest (pass plans from all quests). */
export function questClaimedXp(plans: Plan[]): number {
  return plans.reduce((sum, plan) => sum + planEarnedXp(plan), 0);
}

/** XP earned inside one quest, including its completion bonus when finished. */
export function questEarnedXp(quest: Pick<Quest, 'status' | 'plans'>): number {
  const plans = quest.plans ?? [];
  const earned = plans.reduce((sum, plan) => sum + planEarnedXp(plan), 0);
  return earned + (quest.status === 'completed' ? QUEST_COMPLETION_XP : 0);
}

/** Total XP claimed across every quest, including quest completion bonuses. */
export function totalClaimedXp(quests: Pick<Quest, 'status' | 'plans'>[]): number {
  return quests.reduce((sum, quest) => sum + questEarnedXp(quest), 0);
}

export function planPotentialTotal(plans: Plan[]): number {
  return plans.reduce((sum, plan) => sum + planPotentialXp(plan), 0);
}

/**
 * A mission is unlocked when every mission before it is completed. The first
 * mission is always open. Unassigned tasks (no mission) are never locked.
 */
export function missionUnlocked(plans: Plan[], plan: Plan): boolean {
  if (plan.is_unassigned) return true;
  const ordered = [...plans]
    .filter(item => !item.is_unassigned)
    .sort((a, b) => a.ordering - b.ordering);
  const index = ordered.findIndex(item => item.id === plan.id);
  if (index <= 0) return true;
  return ordered[index - 1].status === 'completed';
}

/**
 * Annotate plans with their earned/potential XP, lock state and which mission
 * is the current focus. Locking is strictly sequential — never XP-gated.
 */
export function resolvePlanXp(plans: Plan[], _claimedXp = 0): Plan[] {
  const ordered = [...plans]
    .filter(plan => !plan.is_unassigned)
    .sort((a, b) => a.ordering - b.ordering);

  const unlockedIds = new Set<string>();
  ordered.forEach((plan, index) => {
    if (index === 0) {
      unlockedIds.add(plan.id);
      return;
    }
    if (ordered[index - 1].status === 'completed') unlockedIds.add(plan.id);
  });

  const withXp = plans.map(plan => {
    const completed = plan.status === 'completed';
    const unlocked = plan.is_unassigned || unlockedIds.has(plan.id) || completed;
    return {
      ...plan,
      xp_gate: 0,
      xp_earned: planEarnedXp(plan),
      xp_potential: planPotentialXp(plan),
      locked: !unlocked,
    };
  });

  // The current focus is the first unlocked, unfinished, real mission.
  const active = withXp
    .filter(plan => !plan.is_unassigned && !plan.locked && plan.status !== 'completed')
    .sort((a, b) => a.ordering - b.ordering)[0] ?? null;

  return withXp.map(plan => ({ ...plan, is_active: active ? plan.id === active.id : false }));
}

/** The mission that must be completed before `plan` can open. */
export function blockingMission(plans: Plan[], plan: Plan): Plan | null {
  if (plan.is_unassigned) return null;
  const ordered = [...plans]
    .filter(item => !item.is_unassigned)
    .sort((a, b) => a.ordering - b.ordering);
  const index = ordered.findIndex(item => item.id === plan.id);
  return index > 0 ? ordered[index - 1] : null;
}

export function formatXp(value: number): string {
  return value.toLocaleString('en-GB');
}
