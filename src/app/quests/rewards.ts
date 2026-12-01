/**
 * Achievement badges for quests and missions.
 *
 * Badges are derived from the same completed work that earns XP — they are
 * never stored or toggled by hand. Completing a whole quest always awards a
 * vector badge plus the Quest Legend badge, and finishing quests in all three
 * vectors unlocks Tri-Vector.
 */

import type { Quest, Vector } from './types';

export type BadgeAccent = Vector | 'neutral';

export interface BadgeDef {
  id: string;
  label: string;
  description: string;
  icon: string;
  accent: BadgeAccent;
}

export const VECTOR_BADGE: Record<Vector, BadgeDef> = {
  mind: {
    id: 'quest-mind',
    label: 'Mind Ascendant',
    description: 'Complete a full Mind quest.',
    icon: '◆',
    accent: 'mind',
  },
  muscle: {
    id: 'quest-muscle',
    label: 'Muscle Ascendant',
    description: 'Complete a full Muscle quest.',
    icon: '▲',
    accent: 'muscle',
  },
  money: {
    id: 'quest-money',
    label: 'Money Ascendant',
    description: 'Complete a full Money quest.',
    icon: '●',
    accent: 'money',
  },
};

export const BADGES: BadgeDef[] = [
  {
    id: 'first-task',
    label: 'First Strike',
    description: 'Complete your first task.',
    icon: '⚡',
    accent: 'neutral',
  },
  {
    id: 'task-machine',
    label: 'Task Machine',
    description: 'Complete 25 tasks.',
    icon: '⚙',
    accent: 'neutral',
  },
  {
    id: 'first-mission',
    label: 'Mission Runner',
    description: 'Complete your first mission.',
    icon: '◈',
    accent: 'neutral',
  },
  {
    id: 'mission-master',
    label: 'Mission Master',
    description: 'Complete 10 missions.',
    icon: '✦',
    accent: 'neutral',
  },
  {
    id: 'quest-legend',
    label: 'Quest Legend',
    description: 'Complete a full quest.',
    icon: '♛',
    accent: 'neutral',
  },
  {
    id: 'tri-vector',
    label: 'Tri-Vector',
    description: 'Complete a quest in Mind, Muscle and Money.',
    icon: '✶',
    accent: 'neutral',
  },
  VECTOR_BADGE.mind,
  VECTOR_BADGE.muscle,
  VECTOR_BADGE.money,
];

export const BADGE_BY_ID = new Map(BADGES.map(badge => [badge.id, badge]));

export interface ProgressCounts {
  completedTasks: number;
  completedMissions: number;
  completedQuests: number;
  completedVectors: Set<Vector>;
}

export function countProgress(quests: Quest[]): ProgressCounts {
  const completedVectors = new Set<Vector>();
  let completedTasks = 0;
  let completedMissions = 0;
  let completedQuests = 0;

  for (const quest of quests) {
    if (quest.status === 'completed') {
      completedQuests += 1;
      completedVectors.add(quest.vector);
    }
    for (const plan of quest.plans ?? []) {
      if (plan.is_unassigned) {
        completedTasks += (plan.tasks ?? []).filter(task => task.status === 'completed').length;
        continue;
      }
      if (plan.status === 'completed') completedMissions += 1;
      completedTasks += (plan.tasks ?? []).filter(task => task.status === 'completed').length;
    }
  }

  return { completedTasks, completedMissions, completedQuests, completedVectors };
}

export function earnedBadgeIds(quests: Quest[]): Set<string> {
  const counts = countProgress(quests);
  const earned = new Set<string>();

  if (counts.completedTasks >= 1) earned.add('first-task');
  if (counts.completedTasks >= 25) earned.add('task-machine');
  if (counts.completedMissions >= 1) earned.add('first-mission');
  if (counts.completedMissions >= 10) earned.add('mission-master');
  if (counts.completedQuests >= 1) earned.add('quest-legend');
  if (counts.completedVectors.size === 3) earned.add('tri-vector');

  for (const vector of counts.completedVectors) {
    earned.add(VECTOR_BADGE[vector].id);
  }

  return earned;
}

export function badgeList(ids: Set<string>): BadgeDef[] {
  return BADGES.filter(badge => ids.has(badge.id));
}

export function badgesGained(before: Set<string>, after: Set<string>): BadgeDef[] {
  return BADGES.filter(badge => after.has(badge.id) && !before.has(badge.id));
}

/** The badges a quest's own completion awards (used by the celebration card). */
export function questCompletionBadges(quest: Quest): BadgeDef[] {
  return [VECTOR_BADGE[quest.vector], BADGE_BY_ID.get('quest-legend')!];
}
