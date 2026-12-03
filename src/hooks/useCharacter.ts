/**
 * Character hooks.
 *
 * `useCharacterData` loads the full sheet. `useCharacterSummary` loads only
 * what the application shell needs (level, rank, progress), and accepts a
 * pushed update from the Character page so both stay in sync.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  getCharacterSummary, loadCharacterData, PROGRESSION_UPDATED_EVENT, type CharacterSummary,
} from '@/lib/character/data';
import type { CharacterData, CharacterView } from '@/lib/character/types';
import { buildDateRange } from '@/lib/character/model';

export interface CharacterDataState {
  data: CharacterData | null;
  loading: boolean;
  error: string;
  refetch: () => Promise<void>;
}

export function useCharacterData(userId: string | null): CharacterDataState {
  const [data, setData] = useState<CharacterData | null>(null);
  const [loading, setLoading] = useState(Boolean(userId));
  const [error, setError] = useState('');

  const fetchData = useCallback(async () => {
    if (!userId) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const next = await loadCharacterData(userId);
      setData(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load your character sheet.');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return { data, loading, error, refetch: fetchData };
}

export interface CharacterSummaryState {
  summary: CharacterSummary | null;
  loading: boolean;
}

export function useCharacterSummary(userId: string | null): CharacterSummaryState {
  const [summary, setSummary] = useState<CharacterSummary | null>(null);
  const [loading, setLoading] = useState(Boolean(userId));

  const fetchSummary = useCallback(async () => {
    if (!userId) {
      setSummary(null);
      setLoading(false);
      return;
    }
    try {
      const next = await getCharacterSummary(userId);
      setSummary(next);
    } catch {
      // The shell is a secondary surface; a failure here must not break the page.
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  useEffect(() => {
    function onProgressionUpdated(event: Event) {
      const detail = (event as CustomEvent<CharacterSummary>).detail;
      if (detail?.snapshot) setSummary(detail);
    }
    window.addEventListener(PROGRESSION_UPDATED_EVENT, onProgressionUpdated);
    return () => window.removeEventListener(PROGRESSION_UPDATED_EVENT, onProgressionUpdated);
  }, []);

  return { summary, loading };
}

export function pushProgressionUpdate(view: CharacterView): void {
  if (typeof window === 'undefined') return;
  const detail: CharacterSummary = {
    snapshot: view.snapshot,
    lifetimeXp: view.lifetimeXp,
    todayXp: view.todayXp,
    sourceKey: view.source.key,
    sourceLabel: view.source.label,
  };
  window.dispatchEvent(new CustomEvent(PROGRESSION_UPDATED_EVENT, { detail }));
}

export function defaultCharacterRange() {
  return buildDateRange('last_30');
}
