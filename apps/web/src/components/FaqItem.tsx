'use client';
import { useRef, useState, type ReactNode } from 'react';
import { useCloseOnOutsideClick } from '@/lib/hooks';

/** One question, which closes again when anything outside it is clicked. */
export function FaqItem({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  useCloseOnOutsideClick(ref, open, () => { if (ref.current) ref.current.open = false; });
  return (
    <details ref={ref} onToggle={(e) => setOpen(e.currentTarget.open)} className="group rounded-lg bg-dark-surface-container border border-dark-outline open:border-dark-primary transition-colors">
      {children}
    </details>
  );
}
