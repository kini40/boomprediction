'use client';
import { useEffect, useRef, useState, type RefObject } from 'react';

/** Matches Tailwind's `lg` breakpoint. Returns null on the server / first paint so callers can avoid a flash of the wrong layout. */
export function useIsDesktop(): boolean | null {
  const [v, setV] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setV(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return v;
}

/**
 * While `open`, a click anywhere outside `ref` calls `close`, so opening one card also closes the one already open.
 * Whatever was clicked stays where it was on screen, even when the card that closes is above it.
 */
export function useCloseOnOutsideClick(ref: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    const on = (e: MouseEvent) => {
      const target = e.target as Element;
      if (ref.current?.contains(target)) return;
      const top = target.getBoundingClientRect().top;
      latest.current();
      requestAnimationFrame(() => {
        if (target.isConnected) window.scrollBy({ top: target.getBoundingClientRect().top - top, behavior: 'instant' });
      });
    };
    // iOS Safari sends no click for a tap on plain content unless it looks clickable.
    const touch = window.matchMedia('(hover: none)').matches;
    if (touch) document.body.style.cursor = 'pointer';
    document.addEventListener('click', on, true);
    return () => {
      document.removeEventListener('click', on, true);
      if (touch) document.body.style.cursor = '';
    };
  }, [ref, open]);
}

/** The value once it has stopped changing for `ms`, for search boxes. */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}
