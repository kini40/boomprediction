'use client';
import { useEffect, useState } from 'react';
import useSWR from 'swr';
import { api, ApiError, fetcher } from '@/lib/api';
import { useDebounced } from '@/lib/hooks';
import type { Match, Report, TeamHit } from '@/lib/types';
import { useAuth } from './AuthProvider';
import { ProLock } from './ProLock';
import { ReportView } from './ReportView';
import { Button, Empty, ErrorBox, fmtDate, fmtTime, Icon, LinkButton, Spinner } from './ui';

export const FIELD = 'w-full rounded-DEFAULT bg-dark-surface-container-low border border-dark-outline px-gutter-lg py-2.5 font-body text-body-md text-dark-on-surface placeholder:text-dark-on-surface-variant focus:border-dark-primary focus:ring-0';

/** "3 of 50 AI requests used today", refreshed by the `stamp` that changes after each request. */
function Allowance({ stamp }: { stamp: number }) {
  const { user } = useAuth();
  const { data, mutate } = useSWR<{ used: number; limit: number }>(user?.isPro ? '/ai/usage' : null, fetcher);
  useEffect(() => { void mutate(); }, [stamp, mutate]);
  if (!data) return null;
  return <p className="font-label text-label-sm text-dark-on-surface-variant tabular-nums">{data.used} of {data.limit} AI requests used today.</p>;
}

/** Makes a report and shows it. Shared by the analyst and the comparison. */
function useReport() {
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stamp, setStamp] = useState(0);
  async function make(body: Record<string, unknown>) {
    setBusy(true); setError(null); setReport(null);
    try { setReport((await api<{ report: Report }>('/ai/reports', { body })).report); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'The report could not be made. Try again.'); }
    finally { setBusy(false); setStamp((s) => s + 1); }
  }
  return { report, busy, error, stamp, make };
}

function Result({ busy, error, report }: { busy: boolean; error: string | null; report: Report | null }) {
  return (
    <div aria-live="polite" className="flex flex-col gap-gutter-md">
      {busy && <Spinner label="Gathering the figures" />}
      {error && <ErrorBox message={error} />}
      {report && <><ReportView {...report} /><ReportActions report={report} /></>}
    </div>
  );
}

export function Analyst({ matchId }: { matchId?: string }) {
  const { user, ready } = useAuth();
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim());
  const [picked, setPicked] = useState<Match | null>(null);
  const r = useReport();
  const pro = !!user?.isPro;

  const linked = useSWR<{ match: Match }>(matchId ? `/matches/${matchId}` : null, fetcher);
  useEffect(() => { if (linked.data) setPicked(linked.data.match); }, [linked.data]);
  const list = useSWR<{ items: Match[] }>(pro && !picked ? `/matches?sport=football&status=upcoming&limit=12${dq ? `&q=${encodeURIComponent(dq)}` : '&order=picks'}` : null, fetcher, { keepPreviousData: true });

  if (ready && !pro) {
    return <ProLock title="AI Match Analyst" returnTo="/ai?tab=analyst" points={[
      'A written assessment of any fixture, using only the stored figures', 'Form, head to head, bookmakers, table and team news in one report',
      'How similar predictions have turned out', 'Save reports and share them by link']} />;
  }
  return (
    <div className="flex flex-col gap-gutter-md">
      {picked ? (
        <div className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-md">
            <div className="min-w-0">
              <p className="font-label text-label-lg text-dark-on-surface truncate">{picked.home.name} v {picked.away.name}</p>
              <p className="font-body text-body-sm text-dark-on-surface-variant truncate">{picked.league.name} · {fmtDate(picked.kickoffAt)} {fmtTime(picked.kickoffAt)}</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setPicked(null)}>Change</Button>
          </div>
          <Button variant="ai" disabled={r.busy} onClick={() => void r.make({ kind: 'analysis', matchId: picked.id })}>
            <Icon name="auto_awesome" className="text-body-md" />{r.busy ? 'Writing…' : 'Write the match report'}
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-gutter-sm">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a fixture by team" aria-label="Find a fixture by team" className={FIELD} />
          {!list.data ? <Spinner label="Loading fixtures" /> : list.data.items.length === 0 ? <Empty icon="sports_soccer">No upcoming fixtures match that.</Empty> : (
            <ul className="rounded-lg bg-dark-surface-container border border-dark-outline divide-y divide-dark-outline-variant overflow-hidden">
              {list.data.items.map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={() => setPicked(m)} className="w-full text-left px-gutter-lg py-gutter-md hover:bg-dark-surface-container-high">
                    <span className="block font-label text-label-md text-dark-on-surface">{m.home.name} v {m.away.name}</span>
                    <span className="block font-body text-body-sm text-dark-on-surface-variant">{m.league.name} · {fmtDate(m.kickoffAt)} {fmtTime(m.kickoffAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <Allowance stamp={r.stamp} />
      <Result {...r} />
    </div>
  );
}

function TeamPicker({ label, value, onChange }: { label: string; value: TeamHit | null; onChange: (t: TeamHit | null) => void }) {
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim());
  const { data } = useSWR<{ items: TeamHit[] }>(!value && dq.length >= 2 ? `/teams?q=${encodeURIComponent(dq)}` : null, fetcher);
  return (
    <div className="flex flex-col gap-gutter-xs">
      <span className="font-label text-label-sm text-dark-on-surface-variant">{label}</span>
      {value ? (
        <div className={`${FIELD} flex items-center justify-between gap-gutter-sm`}>
          <span className="truncate">{value.name}</span>
          <button type="button" aria-label={`Remove ${value.name}`} onClick={() => { onChange(null); setQ(''); }}><Icon name="close" className="text-body-md text-dark-on-surface-variant" /></button>
        </div>
      ) : (
        <>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a team name" aria-label={label} className={FIELD} />
          {data && (
            <ul className="rounded-DEFAULT bg-dark-surface-container border border-dark-outline divide-y divide-dark-outline-variant overflow-hidden">
              {data.items.length === 0 && <li className="px-gutter-lg py-gutter-sm font-body text-body-sm text-dark-on-surface-variant">No team found.</li>}
              {data.items.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => onChange(t)} className="w-full text-left px-gutter-lg py-gutter-sm hover:bg-dark-surface-container-high font-label text-label-md text-dark-on-surface">
                    {t.name}{t.league && <span className="text-dark-on-surface-variant"> · {t.league}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

export function Compare() {
  const { user, ready } = useAuth();
  const [a, setA] = useState<TeamHit | null>(null);
  const [b, setB] = useState<TeamHit | null>(null);
  const r = useReport();

  if (ready && !user?.isPro) {
    return <ProLock title="Team comparison" returnTo="/ai?tab=compare" points={[
      'Form, league position, leading scorers and past meetings side by side', 'A written comparison that uses only those figures', 'Save and share comparisons']} />;
  }
  return (
    <div className="flex flex-col gap-gutter-md">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md items-start">
        <TeamPicker label="First team" value={a} onChange={setA} />
        <TeamPicker label="Second team" value={b} onChange={setB} />
      </div>
      <Button variant="ai" disabled={r.busy || !a || !b || a.id === b.id} onClick={() => void r.make({ kind: 'comparison', homeTeamId: a!.id, awayTeamId: b!.id })}>
        <Icon name="auto_awesome" className="text-body-md" />{r.busy ? 'Comparing…' : 'Compare teams'}
      </Button>
      <Allowance stamp={r.stamp} />
      <Result {...r} />
    </div>
  );
}

/** Share by link, stop sharing, delete. */
function ReportActions({ report, onDeleted }: { report: Report; onDeleted?: () => void }) {
  const [token, setToken] = useState(report.shareToken);
  const [note, setNote] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => { setToken(report.shareToken); setNote(null); setConfirming(false); }, [report.id, report.shareToken]);
  const run = async (fn: () => Promise<void>) => { setNote(null); try { await fn(); } catch (e) { setNote(e instanceof ApiError ? e.message : 'That did not work.'); } };
  const url = token ? `${window.location.origin}/shared/${token}` : null;

  return (
    <div className="flex flex-col gap-gutter-sm">
      <div className="flex flex-wrap items-center gap-gutter-sm">
        {!token ? (
          <Button variant="secondary" size="sm" onClick={() => void run(async () => setToken((await api<{ token: string }>(`/ai/reports/${report.id}/share`, { method: 'POST' })).token))}>
            <Icon name="link" className="text-body-md" />Create share link
          </Button>
        ) : (
          <>
            <Button variant="secondary" size="sm" onClick={() => void run(async () => { await navigator.clipboard.writeText(url!); setNote('Link copied.'); })}>
              <Icon name="content_copy" className="text-body-md" />Copy link
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void run(async () => { await api(`/ai/reports/${report.id}/share`, { method: 'DELETE' }); setToken(null); setNote('The link no longer works.'); })}>Stop sharing</Button>
          </>
        )}
        {onDeleted && (confirming
          ? <Button variant="danger" size="sm" onClick={() => void run(async () => { await api(`/ai/reports/${report.id}`, { method: 'DELETE' }); onDeleted(); })}>Delete this report</Button>
          : <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>Delete</Button>)}
      </div>
      {url && <p className="font-body text-body-sm text-dark-on-surface-variant break-all">Anyone with this link can read the report: {url}</p>}
      {note && <p role="status" className="font-label text-label-sm text-dark-on-surface-variant">{note}</p>}
    </div>
  );
}

export function SavedReports() {
  const { user, ready } = useAuth();
  const { data, error, mutate } = useSWR<{ items: Report[] }>(user ? '/ai/reports' : null, fetcher);
  const [open, setOpen] = useState<string | null>(null);
  if (ready && !user) return <div className="flex flex-col items-center gap-gutter-md"><Empty icon="description">Log in to see your saved reports.</Empty><LinkButton href="/auth?next=/ai?tab=reports">Log in</LinkButton></div>;
  if (error) return <ErrorBox message={error.message} onRetry={() => void mutate()} />;
  if (!data) return <Spinner label="Loading reports" />;
  if (!data.items.length) return <Empty icon="description">No saved reports yet. Reports you make are kept here.</Empty>;
  return (
    <ul className="flex flex-col gap-gutter-sm">
      {data.items.map((r) => (
        <li key={r.id} className="flex flex-col gap-gutter-sm">
          <button type="button" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}
            className="w-full rounded-lg bg-dark-surface-container border border-dark-outline px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md text-left hover:border-dark-primary">
            <span className="min-w-0">
              <span className="block font-label text-label-lg text-dark-on-surface truncate">{r.title}</span>
              <span className="block font-body text-body-sm text-dark-on-surface-variant">{r.kind === 'analysis' ? 'Match report' : 'Team comparison'} · {fmtDate(r.createdAt)}</span>
            </span>
            <Icon name={open === r.id ? 'expand_more' : 'chevron_right'} className="text-title-md text-dark-on-surface-variant" />
          </button>
          {open === r.id && <><ReportView {...r} /><ReportActions report={r} onDeleted={() => { setOpen(null); void mutate(); }} /></>}
        </li>
      ))}
    </ul>
  );
}
