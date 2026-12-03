/**
 * Local demo profile.
 *
 * Demo mode never writes to Supabase. Identity changes made while inspecting
 * the design are persisted in this browser only, alongside the other demo
 * stores.
 */

import type { ProfileData } from '@/lib/character/types';

const STORAGE_KEY = 'm3triad:demo-profile';

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function defaultTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function seed(): ProfileData {
  return {
    display_name: 'Demo User',
    bio: null,
    avatar_url: null,
    timezone: defaultTimezone(),
    locale: 'en-GB',
    privacy_mode: true,
  };
}

export function getDemoProfile(): ProfileData {
  if (!isBrowser()) return seed();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ProfileData>;
      return { ...seed(), ...parsed };
    }
  } catch {
    /* corrupt or blocked storage — reseed */
  }
  const profile = seed();
  saveDemoProfile(profile);
  return profile;
}

export function saveDemoProfile(patch: Partial<ProfileData>): ProfileData {
  let current = seed();
  if (isBrowser()) {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) current = { ...current, ...(JSON.parse(raw) as Partial<ProfileData>) };
    } catch {
      /* corrupt storage — start from the seed */
    }
  }
  const next = { ...current, ...patch };
  if (isBrowser()) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* storage blocked — in-memory view still updates */
    }
  }
  return next;
}

export function resetDemoProfile(): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
