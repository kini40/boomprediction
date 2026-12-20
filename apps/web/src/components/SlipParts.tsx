'use client';
import Link from 'next/link';
import { togglePick, useDraft, hasPick, type DraftPick } from '@/lib/slipDraft';
import type { SlipFigures, SlipSelection } from '@/lib/types';
import { fmtDate, fmtTime, Icon } from './ui';

export function AddToSlip({ pick, label }: { pick: DraftPick; label: string }) {
  const added = hasPick(useDraft(), pick);
  return (
    <button type="button" aria-pressed={added} onClick={() => togglePick(pick)}
      aria-label={added ? `Remove ${label} from your slip` : `Add ${label} to your slip`}
      className={`inline-flex items-center gap-1 rounded-full border px-gutter-sm py-0.5 font-label text-label-sm shrink-0 transition-colors ${added ? 'bg-dark-primary text-dark-on-primary border-dark-primary' : 'border-dark-outline text-dark-on-surface-variant hover:text-dark-on-surface hover:border-dark-primary'}`}>
      <Icon name={added ? 'check' : 'add'} className="text-body-sm" />{added ? 'On slip' : 'Slip'}
    </button>
  );
}

const OUTCOME = {
  pending: { text: 'Open', cls: 'bg-dark-surface-container-high text-dark-on-surface-variant' },
  won: { text: 'Won', cls: 'bg-dark-success-container text-dark-on-success-container' },
  lost: { text: 'Lost', cls: 'bg-dark-error-container text-dark-on-error-container' },
  void: { text: 'Void', cls: 'bg-dark-surface-container-high text-dark-on-surface-variant' },
} as const;
export function StatusChip({ status }: { status: keyof typeof OUTCOME }) {
  return <span className={`rounded-full px-gutter-sm py-0.5 font-label text-label-sm ${OUTCOME[status].cls}`}>{OUTCOME[status].text}</span>;
}

export function Selection({ s, children, showOutcome }: { s: SlipSelection; children?: React.ReactNode; showOutcome?: boolean }) {
  const title = `${s.home} v ${s.away}`;
  return (
    <li className="p-gutter-md flex flex-col gap-gutter-xs">
      <div className="flex items-start justify-between gap-gutter-md">
        <div className="min-w-0">
          {s.matchId ? <Link href={`/matches/${s.matchId}`} className="block font-label text-label-md text-dark-on-surface hover:underline">{title}</Link>
            : <span className="block font-label text-label-md text-dark-on-surface">{title}</span>}
          <span className="block font-body text-body-sm text-dark-on-surface-variant">{s.league} · {fmtDate(s.kickoffAt)} {fmtTime(s.kickoffAt)}{s.score ? ` · finished ${s.score}` : ''}</span>
        </div>
        {showOutcome && <StatusChip status={s.outcome} />}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm font-label text-label-sm tabular-nums">
        <span className="text-dark-on-surface">{s.label}</span>
        <span className="text-dark-on-surface-variant">{s.probability}%{s.odds ? ` · odds ${s.odds.toFixed(2)}` : ' · no odds'}</span>
      </div>
      {children}
    </li>
  );
}

/** The combined figures and what they leave out. */
export function Figures({ q }: { q: SlipFigures }) {
  const row = (label: string, value: string) => (
    <div className="flex justify-between gap-gutter-md font-body text-body-sm py-1"><span className="text-dark-on-surface-variant">{label}</span><span className="text-dark-on-surface tabular-nums">{value}</span></div>
  );
  return (
    <div className="flex flex-col gap-gutter-xs">
      {row('Combined probability (estimate)', q.combinedProbability == null ? 'Not available' : `${q.combinedProbability}%`)}
      {row('Combined odds', q.combinedOdds == null ? 'Not available' : q.combinedOdds.toFixed(2))}
      {q.returns && row(`A ${q.returns.stake} stake would have returned`, `${q.returns.payout.toFixed(2)} (profit ${q.returns.profit.toFixed(2)})`)}
      {q.warnings.map((w) => (
        <p key={w.text} className="flex items-start gap-gutter-sm rounded-DEFAULT bg-dark-surface-container-low border border-dark-outline px-gutter-md py-gutter-sm font-body text-body-sm text-dark-on-surface-variant">
          <Icon name={w.kind === 'contradiction' ? 'error' : w.kind === 'no_odds' ? 'info' : 'warning'} className={`text-body-md ${w.kind === 'contradiction' ? 'text-dark-error' : 'text-dark-primary'}`} />{w.text}
        </p>
      ))}
    </div>
  );
}
