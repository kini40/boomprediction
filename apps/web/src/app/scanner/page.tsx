'use client';
import Link from 'next/link';
import { useState, type FormEvent, type ReactNode } from 'react';
import useSWR from 'swr';
import { api, ApiError, fetcher } from '@/lib/api';
import { ADVANCED_FILTERS, cleanFilters, type ScanFilters } from '@/lib/scanner';
import type { SavedSearch, ScanResponse, ScanRow } from '@/lib/types';
import { MARKET_LABELS, MARKETS } from '@/server/lib/markets';
import { AppShell, PageHeader } from '@/components/AppShell';
import { FIELD } from '@/components/AiReports';
import { useAuth } from '@/components/AuthProvider';
import { ProLock } from '@/components/ProLock';
import { AddToSlip } from '@/components/SlipParts';
import { Button, Empty, ErrorBox, fmtDate, fmtTime, Icon, Spinner } from '@/components/ui';

type Draft = Partial<Record<keyof ScanFilters, string>>;

const NUMBERS: { key: keyof ScanFilters; label: string; step?: string }[] = [
  { key: 'minXg', label: 'Min expected goals', step: '0.1' }, { key: 'maxXg', label: 'Max expected goals', step: '0.1' },
  { key: 'minHomeWins', label: 'Home wins in last 5 (min)' }, { key: 'minAwayWins', label: 'Away wins in last 5 (min)' },
  { key: 'minHomeVenue', label: 'Home side’s home win % (min)' }, { key: 'minAwayVenue', label: 'Away side’s away win % (min)' },
  { key: 'minBtts', label: 'Both scored % (min)' }, { key: 'minScored', label: 'Goals scored a game, each team (min)', step: '0.1' },
  { key: 'minOver25', label: 'Over 2.5 goals % (min)' }, { key: 'maxOver25', label: 'Over 2.5 goals % (max)' },
  { key: 'minOdds', label: 'Odds from', step: '0.01' }, { key: 'maxOdds', label: 'Odds up to', step: '0.01' },
];

const toQuery = (f: ScanFilters) => {
  const p = new URLSearchParams(Object.entries(f).map(([k, v]) => [k, String(v)]));
  p.set('tz', String(new Date().getTimezoneOffset()));
  return p.toString();
};
const asDraft = (f: ScanFilters): Draft => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, String(v)]));

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex flex-col gap-gutter-xs font-label text-label-sm text-dark-on-surface-variant">{label}{children}</label>;
}

/** A spreadsheet of what is on screen. Cells that start like a formula are quoted so a spreadsheet will not run them. */
function downloadCsv(rows: ScanRow[]) {
  const cell = (v: unknown) => {
    const s = v == null ? '' : String(v);
    return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  const head = ['Kickoff (UTC)', 'Competition', 'Home', 'Away', 'Market', 'Probability %', 'Home xG', 'Away xG', 'Best odds', 'Bookmaker', 'Data quality'];
  const body = rows.map((r) => [r.kickoffAt, r.league.name, r.home, r.away, r.label, r.probability,
    r.xg?.home.toFixed(2), r.xg?.away.toFixed(2), r.odds?.price, r.odds?.bookmaker, r.quality]);
  const url = URL.createObjectURL(new Blob([[head, ...body].map((l) => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `premierpredictz-scan-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function Result({ r }: { r: ScanRow }) {
  const stat = (name: string, s: ScanRow['form']['home']) => s && (
    <p className="font-body text-body-sm text-dark-on-surface-variant">
      <span className="text-dark-on-surface">{name}</span>: {s.wins5} wins in last 5 · {s.gfAvg} scored, {s.gaAvg} conceded · over 2.5 in {s.over25Pct}% · both scored in {s.bttsPct}%
    </p>
  );
  return (
    <li className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-sm">
      <div className="flex items-start justify-between gap-gutter-md">
        <Link href={`/matches/${r.matchId}`} className="min-w-0 hover:underline">
          <span className="block font-label text-label-lg text-dark-on-surface">{r.home} v {r.away}</span>
          <span className="block font-body text-body-sm text-dark-on-surface-variant">{r.league.name} · {fmtDate(r.kickoffAt)} {fmtTime(r.kickoffAt)}</span>
        </Link>
        <span className="rounded-full bg-dark-primary-container text-dark-on-primary-container px-gutter-md py-1 font-label text-label-md tabular-nums shrink-0">{r.probability}%</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-gutter-md gap-y-gutter-xs font-label text-label-sm text-dark-on-surface-variant tabular-nums">
        <span className="text-dark-on-surface">{r.label}{r.isTip ? ' · AI tip' : ''}</span>
        {r.xg && <span>xG {r.xg.home.toFixed(2)} – {r.xg.away.toFixed(2)}</span>}
        {r.odds && <span title={`Bookmakers put the chance at ${Math.round(r.odds.implied)}%`}>Best odds {r.odds.price.toFixed(2)} ({r.odds.bookmaker})</span>}
        <span>Data: {r.quality}</span>
        <span className="ml-auto"><AddToSlip pick={{ matchId: r.matchId, market: r.market }} label={`${r.label}, ${r.home} v ${r.away}`} /></span>
      </div>
      {stat(r.home, r.form.home)}
      {stat(r.away, r.form.away)}
      {r.predictedAt && <p className="font-label text-label-sm text-dark-on-surface-variant">Predicted {fmtDate(r.predictedAt)} {fmtTime(r.predictedAt)}{r.odds ? ` · odds as of ${fmtTime(r.odds.updatedAt)}` : ''}</p>}
    </li>
  );
}

export default function ScannerPage() {
  const { user, ready, refreshUser } = useAuth();
  const pro = !!user?.isPro;
  const [draft, setDraft] = useState<Draft>({});
  const [applied, setApplied] = useState<ScanFilters>({});
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [name, setName] = useState('');

  const leagues = useSWR<{ items: { slug: string; name: string; country: string | null }[] }>('/scanner/leagues', fetcher);
  // The session is checked first: a member's advanced filters need their token.
  const results = useSWR<ScanResponse>(ready ? `/scanner?${toQuery(applied)}` : null, fetcher, { keepPreviousData: true, shouldRetryOnError: false });
  const saved = useSWR<{ items: SavedSearch[] }>(user ? '/scanner/searches' : null, fetcher);

  const set = (k: keyof ScanFilters) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [k]: e.target.value }));
  const apply = (filters: ScanFilters) => { setApplied(filters); setDraft(asDraft(filters)); };
  const fail = (e: unknown) => {
    if (e instanceof ApiError && e.code === 'PRO_REQUIRED') void refreshUser();
    setNote(e instanceof ApiError ? e.message : 'Something went wrong. Try again.');
  };

  function submit(e: FormEvent) {
    e.preventDefault(); setNote(null);
    setApplied(cleanFilters(draft));
  }
  async function ask(e: FormEvent) {
    e.preventDefault(); setAsking(true); setNote(null);
    try {
      const r = await api<{ filters: ScanFilters; unsupported: string | null }>('/scanner/ask', { body: { question } });
      apply(r.filters);
      if (ADVANCED_FILTERS.some((k) => r.filters[k] !== undefined)) setShowAdvanced(true);
      setNote(!Object.keys(r.filters).length ? 'I could not turn that into filters. Try naming a market, a probability or a day.'
        : r.unsupported ? `The scanner cannot filter on: ${r.unsupported}. The rest is applied.` : 'Filters filled in from your question.');
    } catch (err) { fail(err); } finally { setAsking(false); }
  }
  async function save(e: FormEvent) {
    e.preventDefault(); setNote(null);
    try {
      await api('/scanner/searches', { body: { name, filters: applied } });
      setName(''); setNote('Search saved.'); void saved.mutate();
    } catch (err) { fail(err); }
  }
  const act = async (fn: () => Promise<unknown>) => { setNote(null); try { await fn(); await saved.mutate(); } catch (e) { fail(e); } };

  const rows = results.data?.items ?? [];

  return (
    <AppShell>
      <PageHeader title="Fixture Scanner" back="/" />
      <main className="px-page-margin lg:px-gutter-xl lg:max-w-4xl flex flex-col gap-gutter-lg pb-gutter-xl">
        <p className="font-body text-body-sm text-dark-on-surface-variant">Upcoming football fixtures, filtered by the model&apos;s figures and each team&apos;s recent games. Stored data only.</p>

        {pro && (
          <form onSubmit={ask} className="flex items-center gap-gutter-sm">
            <input value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={300} aria-label="Describe what you are looking for"
              placeholder="e.g. home wins above 65% this week with high data quality" className={FIELD} />
            <Button type="submit" variant="ai" disabled={asking || question.trim().length < 3}><Icon name="auto_awesome" className="text-body-md" />{asking ? 'Reading…' : 'Ask'}</Button>
          </form>
        )}

        <form onSubmit={submit} className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-md">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-gutter-md">
            <Field label="Day">
              <select value={draft.when ?? ''} onChange={set('when')} className={FIELD}>
                <option value="">Next 8 days</option><option value="today">Today</option><option value="tomorrow">Tomorrow</option><option value="week">Next 7 days</option>
              </select>
            </Field>
            <Field label="Competition">
              <select value={draft.league ?? ''} onChange={set('league')} className={FIELD}>
                <option value="">All competitions</option>
                {leagues.data?.items.map((l) => <option key={l.slug} value={l.slug}>{l.name}{l.country && l.country !== 'World' ? ` (${l.country})` : ''}</option>)}
              </select>
            </Field>
            <Field label="Market">
              <select value={draft.market ?? ''} onChange={set('market')} className={FIELD}>
                <option value="">Each match&apos;s AI tip</option>
                {MARKETS.map((m) => <option key={m} value={m}>{MARKET_LABELS[m]}</option>)}
              </select>
            </Field>
            <Field label="Probability from %"><input type="number" min={0} max={100} value={draft.minProb ?? ''} onChange={set('minProb')} className={FIELD} /></Field>
            <Field label="Probability to %"><input type="number" min={0} max={100} value={draft.maxProb ?? ''} onChange={set('maxProb')} className={FIELD} /></Field>
            <Field label="Sort by">
              <select value={draft.sort ?? ''} onChange={set('sort')} className={FIELD}>
                <option value="">Highest probability</option><option value="kickoff">Kickoff time</option>
                <option value="xg" disabled={!pro}>Expected goals{pro ? '' : ' (Pro)'}</option>
                <option value="edge" disabled={!pro}>Gap to bookmakers{pro ? '' : ' (Pro)'}</option>
              </select>
            </Field>
          </div>

          <button type="button" aria-expanded={showAdvanced} onClick={() => setShowAdvanced((v) => !v)} className="self-start flex items-center gap-gutter-xs font-label text-label-md text-dark-primary">
            <Icon name={showAdvanced ? 'expand_less' : 'tune'} className="text-body-md" />Advanced filters<span className="rounded-sm bg-dark-primary text-dark-on-primary px-1 font-label text-label-sm">PRO</span>
          </button>
          {showAdvanced && (pro ? (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-gutter-md items-end">
              {NUMBERS.map((n) => <Field key={n.key} label={n.label}><input type="number" min={0} step={n.step ?? '1'} value={draft[n.key] ?? ''} onChange={set(n.key)} className={FIELD} /></Field>)}
              <Field label="Data quality">
                <select value={draft.quality ?? ''} onChange={set('quality')} className={FIELD}>
                  <option value="">Any</option><option value="medium">Medium or better</option><option value="high">High only</option>
                </select>
              </Field>
            </div>
          ) : (
            <ProLock title="Advanced filters" returnTo="/scanner" points={['Expected goals, form and home or away records', 'Scoring rates, odds range and data quality', 'Save searches and ask in plain English']} />
          ))}

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <Button type="submit"><Icon name="search" className="text-body-md" />Scan</Button>
            <Button variant="ghost" onClick={() => { setDraft({}); setApplied({}); setNote(null); }}>Clear</Button>
          </div>
        </form>

        {note && <p role="status" className="font-label text-label-md text-dark-on-surface-variant">{note}</p>}

        {!!saved.data?.items.length && (
          <section aria-label="Saved searches" className="flex flex-col gap-gutter-xs">
            <h2 className="font-label text-label-md text-dark-on-surface">Saved searches</h2>
            <ul className="flex flex-wrap gap-gutter-sm">
              {saved.data.items.map((s) => (
                <li key={s.id} className="inline-flex items-center rounded-full bg-dark-surface-container border border-dark-outline">
                  <button type="button" onClick={() => { apply(s.filters); if (ADVANCED_FILTERS.some((k) => s.filters[k] !== undefined)) setShowAdvanced(true); setNote(pro ? null : 'Advanced filters need Pro.'); }}
                    className="pl-gutter-md pr-gutter-xs py-1.5 font-label text-label-md text-dark-on-surface">{s.name}</button>
                  <button type="button" aria-pressed={s.notify} disabled={!pro}
                    aria-label={s.notify ? `Turn off alerts for ${s.name}` : `Alert me about new fixtures for ${s.name}`}
                    onClick={() => void act(() => api(`/scanner/searches/${s.id}`, { method: 'PATCH', body: { notify: !s.notify } }))}
                    className={`px-gutter-xs py-1.5 disabled:opacity-50 ${s.notify ? 'text-dark-primary' : 'text-dark-on-surface-variant'}`}><Icon name={s.notify ? 'notifications_active' : 'notifications'} fill={s.notify} className="text-body-md" /></button>
                  <button type="button" aria-label={`Delete saved search ${s.name}`} onClick={() => void act(() => api(`/scanner/searches/${s.id}`, { method: 'DELETE' }))}
                    className="pr-gutter-sm py-1.5 text-dark-on-surface-variant hover:text-dark-error"><Icon name="close" className="text-body-md" /></button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-label="Results" aria-live="polite" className="flex flex-col gap-gutter-md">
          {results.error ? <ErrorBox message={(results.error as Error).message} onRetry={() => void results.mutate()} />
            : !results.data ? <Spinner label="Scanning" />
            : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <p className="font-label text-label-md text-dark-on-surface-variant tabular-nums">
                    {results.data.total} {results.data.total === 1 ? 'fixture' : 'fixtures'}{results.data.total > rows.length ? ` · showing ${rows.length}` : ''}
                    {results.data.noData > 0 && ` · ${results.data.noData} left out for missing data`}
                  </p>
                  {rows.length > 0 && <Button variant="secondary" size="sm" onClick={() => downloadCsv(rows)}><Icon name="download" className="text-body-md" />Export CSV</Button>}
                </div>
                {pro && (
                  <form onSubmit={save} className="flex items-center gap-gutter-sm">
                    <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Name this search to save it" aria-label="Saved search name" className={FIELD} />
                    <Button type="submit" variant="secondary" disabled={!name.trim()}>Save</Button>
                  </form>
                )}
                {rows.length === 0 ? <Empty icon="filter_alt_off">No upcoming fixtures match these filters.</Empty>
                  : <ul className="flex flex-col gap-gutter-md">{rows.map((r) => <Result key={`${r.matchId}:${r.market}`} r={r} />)}</ul>}
                <p className="font-label text-label-sm text-dark-on-surface-variant">Probabilities are the model&apos;s estimates, not guarantees.</p>
              </>
            )}
        </section>
      </main>
    </AppShell>
  );
}
