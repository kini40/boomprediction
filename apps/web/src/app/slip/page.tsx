'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { api, ApiError, fetcher } from '@/lib/api';
import { useDebounced } from '@/lib/hooks';
import { clearDraft, setDraft, useDraft, type DraftPick } from '@/lib/slipDraft';
import type { Accumulator, Match, RiskReport, SavedSlip, SlipQuoteResponse } from '@/lib/types';
import { MARKET_LABELS, MARKETS } from '@/server/lib/markets';
import { FIELD } from '@/components/AiReports';
import { AppShell, PageHeader } from '@/components/AppShell';
import { useAuth } from '@/components/AuthProvider';
import { ProLock } from '@/components/ProLock';
import { Figures, Selection, StatusChip } from '@/components/SlipParts';
import { Button, Empty, ErrorBox, fmtDate, Icon, LinkButton, Spinner } from '@/components/ui';

const CARD = 'rounded-lg bg-dark-surface-container border border-dark-outline';
const message = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Try again.');

/** The other markets the model has for a selection's match, so it can be swapped in place. */
function ChangeMarket({ pick }: { pick: DraftPick }) {
  const { data } = useSWR<{ match: Match }>(`/matches/${pick.matchId}`, fetcher, { revalidateOnFocus: false });
  const markets = data?.match.markets ?? [];
  const taken = useDraft().picks.filter((p) => p.matchId === pick.matchId && p.market !== pick.market).map((p) => p.market);
  return (
    <select aria-label="Change selection" value={pick.market} className={`${FIELD} !py-1 !text-body-sm`}
      onChange={(e) => setDraft((d) => ({ ...d, picks: d.picks.map((p) => (p.matchId === pick.matchId && p.market === pick.market ? { ...p, market: e.target.value } : p)) }))}>
      {!markets.length && <option value={pick.market}>{MARKET_LABELS[pick.market as keyof typeof MARKET_LABELS]}</option>}
      {markets.filter((m) => !taken.includes(m.market)).map((m) => <option key={m.market} value={m.market}>{m.label} — {m.confidence}%</option>)}
    </select>
  );
}

function RiskResult({ r }: { r: RiskReport }) {
  const tone = { high: 'text-dark-error', elevated: 'text-dark-primary', moderate: 'text-dark-on-surface' };
  return (
    <section aria-label="Risk analysis" className={`${CARD} p-gutter-lg flex flex-col gap-gutter-md`}>
      <h3 className="font-headline text-title-md text-dark-on-surface">Risk: <span className={tone[r.level]}>{r.level}</span></h3>
      <p className="font-body text-body-sm text-dark-on-surface text-pretty">{r.explanation}</p>
      <ul className="flex flex-col gap-gutter-xs">{r.slip.map((s) => <li key={s} className="font-body text-body-sm text-dark-on-surface-variant">{s}</li>)}</ul>
      {r.selections.map((s) => (
        <div key={`${s.matchId}:${s.market}`} className="border-t border-dark-outline-variant pt-gutter-sm flex flex-col gap-gutter-xs">
          <p className="font-label text-label-md text-dark-on-surface">{s.match}: {s.label} · <span className={tone[s.level]}>{s.level} risk</span></p>
          <ul className="flex flex-col gap-gutter-xs">{s.reasons.map((x) => <li key={x} className="font-body text-body-sm text-dark-on-surface-variant">{x}</li>)}</ul>
        </div>
      ))}
    </section>
  );
}

function Builder({ onSaved }: { onSaved: () => void }) {
  const { user, ready, refreshUser } = useAuth();
  const draft = useDraft();
  const [name, setName] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [risk, setRisk] = useState<RiskReport | null>(null);
  const [busy, setBusy] = useState(false);
  const stake = useDebounced(Number(draft.stake) > 0 ? Number(draft.stake) : null);
  const key = draft.picks.length ? JSON.stringify([draft.picks, stake]) : null;
  const quote = useSWR<SlipQuoteResponse>(key, () => api<SlipQuoteResponse>('/slips/quote', { body: { selections: draft.picks, stake } }),
    { keepPreviousData: true, shouldRetryOnError: false });

  useEffect(() => { setName(draft.editing?.name ?? ''); }, [draft.editing?.id, draft.editing?.name]);
  // An analysis belongs to the selections it looked at.
  useEffect(() => setRisk(null), [draft.picks]);

  if (!draft.picks.length) {
    return (
      <div className="flex flex-col items-center gap-gutter-md">
        <Empty icon="receipt_long">Your slip is empty. Add selections from a match page or the fixture scanner.</Empty>
        <div className="flex gap-gutter-sm"><LinkButton href="/">Browse matches</LinkButton><LinkButton href="/scanner" variant="secondary">Open the scanner</LinkButton></div>
      </div>
    );
  }

  // A selection that can no longer be priced (its match started) names itself in the error.
  const bad = quote.error instanceof ApiError ? (quote.error.details as DraftPick | undefined) : undefined;
  const drop = (p: DraftPick) => setDraft((d) => ({ ...d, picks: d.picks.filter((x) => !(x.matchId === p.matchId && x.market === p.market)) }));

  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true); setNote(null);
    try {
      const body = { name: name.trim(), stake, selections: draft.picks };
      if (draft.editing) await api(`/slips/${draft.editing.id}`, { method: 'PUT', body });
      else await api('/slips', { body });
      clearDraft(); setName(''); onSaved();
    } catch (err) { setNote(message(err)); } finally { setBusy(false); }
  }
  async function analyse() {
    setBusy(true); setNote(null); setRisk(null);
    try { setRisk(await api<RiskReport>('/ai/risk', { body: { selections: draft.picks } })); }
    catch (err) { if (err instanceof ApiError && err.code === 'PRO_REQUIRED') void refreshUser(); setNote(message(err)); } finally { setBusy(false); }
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      {draft.editing && <p className="font-label text-label-md text-dark-primary">Changing “{draft.editing.name}”. <button type="button" className="underline" onClick={clearDraft}>Cancel</button></p>}

      {quote.error ? (
        <div className="flex flex-col gap-gutter-sm">
          <ErrorBox message={(quote.error as Error).message} />
          {bad?.matchId && <Button variant="secondary" size="sm" className="self-start" onClick={() => drop(bad)}>Remove that selection</Button>}
          <Button variant="ghost" size="sm" className="self-start" onClick={clearDraft}>Clear the slip</Button>
        </div>
      ) : !quote.data ? <Spinner label="Working out the figures" /> : (
        <>
          <ul className={`${CARD} divide-y divide-dark-outline-variant`}>
            {quote.data.selections.map((s) => {
              const pick = { matchId: s.matchId!, market: s.market };
              return (
                <Selection key={`${s.matchId}:${s.market}`} s={s}>
                  <div className="flex items-center gap-gutter-sm">
                    <ChangeMarket pick={pick} />
                    <button type="button" aria-label={`Remove ${s.home} v ${s.away}`} onClick={() => drop(pick)} className="text-dark-on-surface-variant hover:text-dark-error"><Icon name="delete" className="text-title-md" /></button>
                  </div>
                </Selection>
              );
            })}
          </ul>

          <div className={`${CARD} p-gutter-lg flex flex-col gap-gutter-md`}>
            <label className="flex flex-col gap-gutter-xs font-label text-label-sm text-dark-on-surface-variant">
              Hypothetical stake (optional, any currency)
              <input type="number" min={0} step="0.01" value={draft.stake} onChange={(e) => setDraft((d) => ({ ...d, stake: e.target.value }))} className={FIELD} />
            </label>
            <Figures q={quote.data} />
            <p className="font-label text-label-sm text-dark-on-surface-variant">For analysis only. Premier Predictz does not take bets or money, and no estimate is a guarantee.</p>
          </div>

          {user ? (
            <form onSubmit={save} className="flex items-center gap-gutter-sm">
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required placeholder="Name your slip" aria-label="Slip name" className={FIELD} />
              <Button type="submit" disabled={busy || !name.trim()}>{draft.editing ? 'Update' : 'Save'}</Button>
            </form>
          ) : ready && <div className="flex items-center gap-gutter-sm"><LinkButton href="/auth?next=/slip" size="sm">Log in to save this slip</LinkButton></div>}
          <Button variant="ghost" size="sm" className="self-start" onClick={clearDraft}>Clear the slip</Button>

          {user?.isPro
            ? <Button variant="ai" disabled={busy} onClick={() => void analyse()}><Icon name="troubleshoot" className="text-body-md" />{busy ? 'Working…' : 'Analyse the risk'}</Button>
            : ready && <ProLock title="Risk analysis" returnTo="/slip" points={['The weak points of each selection, from the stored data', 'Correlated and contradictory selections called out', 'A plain explanation of where the risk lies']} />}
        </>
      )}
      {note && <p role="status" className="font-label text-label-md text-dark-on-surface-variant">{note}</p>}
      {risk && <RiskResult r={risk} />}
    </div>
  );
}

function Saved({ onEdit }: { onEdit: () => void }) {
  const { user, ready } = useAuth();
  const { data, error, mutate } = useSWR<{ items: SavedSlip[] }>(user ? '/slips' : null, fetcher);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  if (ready && !user) return <div className="flex flex-col items-center gap-gutter-md"><Empty icon="receipt_long">Log in to keep slips and follow their results.</Empty><LinkButton href="/auth?next=/slip?tab=saved">Log in</LinkButton></div>;
  if (error) return <ErrorBox message={error.message} onRetry={() => void mutate()} />;
  if (!data) return <Spinner label="Loading slips" />;
  if (!data.items.length) return <Empty icon="receipt_long">No saved slips yet.</Empty>;

  const act = async (fn: () => Promise<unknown>, done?: string) => {
    setNote(null);
    try { await fn(); await mutate(); if (done) setNote(done); } catch (e) { setNote(message(e)); }
  };
  const copy = (token: string) => act(() => navigator.clipboard.writeText(`${window.location.origin}/shared/slip/${token}`), 'Link copied.');
  const edit = (s: SavedSlip) => {
    setDraft({ picks: s.selections.map((x) => ({ matchId: x.matchId!, market: x.market })), stake: s.stake ? String(s.stake) : '', editing: { id: s.id, name: s.name } });
    onEdit();
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      {note && <p role="status" className="font-label text-label-md text-dark-on-surface-variant">{note}</p>}
      {data.items.map((s) => (
        <article key={s.id} className={`${CARD} flex flex-col`}>
          <header className="p-gutter-lg flex items-center justify-between gap-gutter-md border-b border-dark-outline-variant">
            <div className="min-w-0">
              <h3 className="font-label text-label-lg text-dark-on-surface truncate">{s.name}</h3>
              <p className="font-body text-body-sm text-dark-on-surface-variant">Saved {fmtDate(s.createdAt)} · {s.selections.length} selection{s.selections.length === 1 ? '' : 's'}</p>
            </div>
            <StatusChip status={s.status} />
          </header>
          <ul className="divide-y divide-dark-outline-variant">{s.selections.map((x, i) => <Selection key={i} s={x} showOutcome />)}</ul>
          <div className="p-gutter-lg border-t border-dark-outline-variant flex flex-col gap-gutter-md">
            <Figures q={s} />
            <div className="flex flex-wrap items-center gap-gutter-sm">
              {s.editable && <Button variant="secondary" size="sm" onClick={() => edit(s)}>Change</Button>}
              {s.shareToken ? (
                <>
                  <Button variant="secondary" size="sm" onClick={() => void copy(s.shareToken!)}>Copy link</Button>
                  <Button variant="ghost" size="sm" onClick={() => void act(() => api(`/slips/${s.id}/share`, { method: 'DELETE' }), 'The link no longer works.')}>Stop sharing</Button>
                </>
              ) : <Button variant="secondary" size="sm" onClick={() => void act(() => api(`/slips/${s.id}/share`, { method: 'POST' }), 'Share link created. Use Copy link.')}>Share</Button>}
              {confirm === s.id
                ? <Button variant="danger" size="sm" onClick={() => void act(() => api(`/slips/${s.id}`, { method: 'DELETE' }))}>Delete this slip</Button>
                : <Button variant="ghost" size="sm" onClick={() => setConfirm(s.id)}>Delete</Button>}
            </div>
            {s.shareToken && <p className="font-body text-body-sm text-dark-on-surface-variant break-all">Anyone with this link can see the selections (not your stake): {window.location.origin}/shared/slip/{s.shareToken}</p>}
          </div>
        </article>
      ))}
    </div>
  );
}

function AccumulatorTab({ onSent }: { onSent: () => void }) {
  const { user, ready, refreshUser } = useAuth();
  const [legs, setLegs] = useState('3');
  const [minProbability, setMin] = useState('65');
  const [when, setWhen] = useState('today');
  const [market, setMarket] = useState('');
  const [result, setResult] = useState<Accumulator | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (ready && !user?.isPro) {
    return <ProLock title="Daily accumulator assistant" returnTo="/slip?tab=accumulator" points={[
      'Picks the highest model probabilities that have enough data behind them', 'Explains what supports them and what could go wrong', 'Sends the picks to your slip']} />;
  }
  async function build(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(null); setResult(null);
    try {
      setResult(await api<Accumulator>('/ai/accumulator', {
        body: { legs: Number(legs), minProbability: Number(minProbability), when, ...(market ? { market } : {}), tz: new Date().getTimezoneOffset() },
      }));
    } catch (err) { if (err instanceof ApiError && err.code === 'PRO_REQUIRED') void refreshUser(); setError(message(err)); } finally { setBusy(false); }
  }
  const label = 'flex flex-col gap-gutter-xs font-label text-label-sm text-dark-on-surface-variant';
  return (
    <div className="flex flex-col gap-gutter-lg">
      <form onSubmit={build} className={`${CARD} p-gutter-lg grid grid-cols-2 gap-gutter-md`}>
        <label className={label}>Selections<select value={legs} onChange={(e) => setLegs(e.target.value)} className={FIELD}>{[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n}>{n}</option>)}</select></label>
        <label className={label}>Minimum probability %<input type="number" min={50} max={95} required value={minProbability} onChange={(e) => setMin(e.target.value)} className={FIELD} /></label>
        <label className={label}>Kickoff<select value={when} onChange={(e) => setWhen(e.target.value)} className={FIELD}><option value="today">Today</option><option value="tomorrow">Tomorrow</option><option value="week">Next 7 days</option></select></label>
        <label className={label}>Market<select value={market} onChange={(e) => setMarket(e.target.value)} className={FIELD}><option value="">Each match&apos;s AI tip</option>{MARKETS.map((m) => <option key={m} value={m}>{MARKET_LABELS[m]}</option>)}</select></label>
        <Button type="submit" variant="ai" disabled={busy} className="col-span-2"><Icon name="auto_awesome" className="text-body-md" />{busy ? 'Choosing…' : 'Build it'}</Button>
      </form>
      {error && <ErrorBox message={error} />}
      {result && (
        <section aria-live="polite" className="flex flex-col gap-gutter-md">
          {result.note && <p className="font-label text-label-md text-dark-on-surface-variant">{result.note}</p>}
          {result.quote && (
            <>
              <ul className={`${CARD} divide-y divide-dark-outline-variant`}>{result.quote.selections.map((s) => <Selection key={s.matchId} s={s} />)}</ul>
              <div className={`${CARD} p-gutter-lg flex flex-col gap-gutter-md`}>
                <p className="font-body text-body-sm text-dark-on-surface text-pretty">{result.explanation}</p>
                <Figures q={result.quote} />
                <p className="font-label text-label-sm text-dark-on-surface-variant">Never a guarantee. For analysis only.</p>
              </div>
              <Button onClick={() => { setDraft({ picks: result.picks, stake: '', editing: null }); onSent(); }}>Send to my slip</Button>
              <p className="font-label text-label-sm text-dark-on-surface-variant">This replaces the selections on your slip.</p>
            </>
          )}
        </section>
      )}
    </div>
  );
}

const TABS = [{ id: 'build', label: 'My slip' }, { id: 'saved', label: 'Saved & results' }, { id: 'accumulator', label: 'Accumulator' }] as const;

function Slip() {
  const params = useSearchParams();
  const router = useRouter();
  const draft = useDraft();
  const tab = TABS.find((t) => t.id === params.get('tab'))?.id ?? 'build';
  const go = (t: string) => router.replace(t === 'build' ? '/slip' : `/slip?tab=${t}`, { scroll: false });
  return (
    <AppShell>
      <PageHeader title="Prediction Slip" back="/" />
      <main className="px-page-margin lg:px-gutter-xl lg:max-w-2xl flex flex-col gap-gutter-lg pb-gutter-xl">
        <div role="tablist" aria-label="Slip sections" className="flex items-center gap-gutter-lg border-b border-dark-outline-variant pb-gutter-sm">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => go(t.id)}
              className={`font-label text-label-lg ${tab === t.id ? 'text-dark-primary' : 'text-dark-on-surface-variant hover:text-dark-on-surface'}`}>
              {t.label}{t.id === 'build' && draft.picks.length > 0 && ` (${draft.picks.length})`}
            </button>
          ))}
        </div>
        {tab === 'build' && <Builder onSaved={() => go('saved')} />}
        {tab === 'saved' && <Saved onEdit={() => go('build')} />}
        {tab === 'accumulator' && <AccumulatorTab onSent={() => go('build')} />}
      </main>
    </AppShell>
  );
}

export default function SlipPage() {
  return <Suspense><Slip /></Suspense>;
}
