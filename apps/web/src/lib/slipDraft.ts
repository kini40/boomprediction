'use client';
/** The slip being built, kept in this browser so it works without an account and survives a reload. */
import { useSyncExternalStore } from 'react';

export interface DraftPick { matchId: string; market: string }
export interface Draft {
  picks: DraftPick[];
  stake: string;
  /** Set while changing a slip that is already saved. */
  editing: { id: string; name: string } | null;
}

const KEY = 'premierpredictz.slip.v1';
const EMPTY: Draft = { picks: [], stake: '', editing: null };
const listeners = new Set<() => void>();
let draft: Draft | null = null;

function read(): Draft {
  if (typeof window === 'undefined') return EMPTY;
  if (draft) return draft;
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    draft = Array.isArray(stored?.picks) ? { ...EMPTY, ...stored } : EMPTY;
  } catch { draft = EMPTY; }
  return draft!;
}
export function setDraft(next: Draft | ((d: Draft) => Draft)) {
  draft = typeof next === 'function' ? next(read()) : next;
  try { localStorage.setItem(KEY, JSON.stringify(draft)); } catch { /* private browsing: kept for this visit only */ }
  listeners.forEach((l) => l());
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  // Another tab changed it.
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) { draft = null; fn(); } };
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(fn); window.removeEventListener('storage', onStorage); };
}

export const MAX_PICKS = 20;
export const useDraft = () => useSyncExternalStore(subscribe, read, () => EMPTY);
export const hasPick = (d: Draft, p: DraftPick) => d.picks.some((x) => x.matchId === p.matchId && x.market === p.market);
export const togglePick = (p: DraftPick) => setDraft((d) => hasPick(d, p)
  ? { ...d, picks: d.picks.filter((x) => !(x.matchId === p.matchId && x.market === p.market)) }
  : d.picks.length >= MAX_PICKS ? d : { ...d, picks: [...d.picks, { matchId: p.matchId, market: p.market }] });
export const clearDraft = () => setDraft(EMPTY);
