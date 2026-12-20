'use client';
import { useEffect, useState } from 'react';
import useSWR from 'swr';
import { api, ApiError, fetcher } from '@/lib/api';
import type { Match, MatchStatus, TipOutcome } from '@/lib/types';
import { Button, Empty, ErrorBox, Icon, Spinner } from '@/components/ui';
import { MARKET_LABELS, MARKETS, type Market } from '@/server/lib/markets';

const SEL = 'rounded-sm bg-dark-surface-container-low border border-dark-outline px-2 py-1 font-body text-body-sm text-dark-on-surface focus:border-dark-primary focus:ring-0';
const OUT_CLS: Record<TipOutcome, string> = {
  won: 'bg-dark-success-container border-dark-success text-dark-on-success-container',
  lost: 'bg-dark-error-container border-dark-error text-dark-on-error-container',
  pending: 'bg-dark-surface-container-low border-dark-outline text-dark-on-surface',
};

function Row({ m, onSaved }: { m: Match; onSaved: () => void }) {
  const [status, setStatus] = useState<MatchStatus>(m.status);
  const [hs, setHs] = useState(m.homeScore?.toString() ?? '');
  const [as, setAs] = useState(m.awayScore?.toString() ?? '');
  const [clock, setClock] = useState(m.clock ?? '');
  const [market, setMarket] = useState(m.tip?.market ?? '');
  const [conf, setConf] = useState(m.tip?.confidence.toString() ?? '');
  const [outcome, setOutcome] = useState<TipOutcome>(m.tip?.outcome ?? 'pending');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  // pick up server-recomputed results after a save/refresh
  useEffect(() => {
    setStatus(m.status); setHs(m.homeScore?.toString() ?? ''); setAs(m.awayScore?.toString() ?? ''); setClock(m.clock ?? '');
    setMarket(m.tip?.market ?? ''); setConf(m.tip?.confidence.toString() ?? ''); setOutcome(m.tip?.outcome ?? 'pending'); setTouched(false);
  }, [m]);

  async function save() {
    setBusy(true); setNote(null);
    const num = (s: string) => (s.trim() === '' ? null : Number(s));
    const h = num(hs), a = num(as);
    try {
      if ([h, a].some((n) => n !== null && (!Number.isInteger(n) || n < 0))) throw new Error('Scores must be whole numbers.');
      await api(`/admin/matches/${m.id}`, { method: 'PATCH', body: { status, homeScore: h, awayScore: a, clock: clock.trim() || null } });
      if (market) {
        const c = Number(conf);
        if (!Number.isInteger(c) || c < 1 || c > 99) throw new Error('Confidence must be 1–99.');
        await api(`/admin/matches/${m.id}/tip`, { method: 'PUT', body: { market, confidence: c, ...(touched ? { outcome } : {}) } });
      }
      setNote({ ok: true, text: 'Saved' });
      onSaved();
      setTimeout(() => setNote(null), 2500);
    } catch (e) { setNote({ ok: false, text: e instanceof ApiError || e instanceof Error ? e.message : 'Failed' }); }
    finally { setBusy(false); }
  }

  const num = 'w-14 text-center ' + SEL;
  return (
    <tr className="align-top">
      <td className="py-3 pl-gutter-lg pr-gutter-md">
        <div className="font-headline text-label-lg text-dark-on-surface">{m.home.name} vs {m.away.name}</div>
        <div className="font-label text-label-sm text-dark-on-surface-variant">{m.league.name} · {new Date(m.kickoffAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
      </td>
      <td className="py-3 px-gutter-md">
        <div className="flex flex-col gap-1">
          <select aria-label={`Status for ${m.home.name} vs ${m.away.name}`} value={status} onChange={(e) => setStatus(e.target.value as MatchStatus)} className={SEL}><option value="upcoming">Upcoming</option><option value="live">Live</option><option value="ended">Ended</option></select>
          <div className="flex items-center gap-1">
            <input aria-label="Home score" inputMode="numeric" value={hs} onChange={(e) => setHs(e.target.value)} className={num} />
            <span className="text-dark-on-surface-variant">:</span>
            <input aria-label="Away score" inputMode="numeric" value={as} onChange={(e) => setAs(e.target.value)} className={num} />
          </div>
          <input aria-label="Clock label" placeholder="FT · 90:00" value={clock} maxLength={30} onChange={(e) => setClock(e.target.value)} className={`${SEL} w-28`} />
        </div>
      </td>
      <td className="py-3 px-gutter-md">
        {/* Every market can be chosen, not only the ones the model published for this match: a market is only stored once its
            curve is calibrated, and an editor may want to set a tip by hand. The ones the model made show their confidence;
            for the others a confidence is typed in. */}
        <select aria-label={`AI tip for ${m.home.name} vs ${m.away.name}`} value={market} onChange={(e) => {
          setMarket(e.target.value);
          const mk = m.markets.find((x) => x.market === e.target.value);
          setConf(mk ? String(mk.confidence) : e.target.value === m.tip?.market ? String(m.tip.confidence) : '');
        }} className={SEL}>
          {!market && <option value="">{m.markets.length ? 'No tip chosen' : 'No predictions'}</option>}
          {m.markets.length > 0 && (
            <optgroup label="Predicted by the model">
              {m.markets.map((mk) => <option key={mk.market} value={mk.market}>{mk.label} · {mk.confidence}%</option>)}
            </optgroup>
          )}
          <optgroup label={m.markets.length ? 'Other markets (enter a confidence)' : 'All markets (enter a confidence)'}>
            {MARKETS.filter((k) => !m.markets.some((x) => x.market === k)).map((k) => <option key={k} value={k}>{MARKET_LABELS[k as Market]}</option>)}
          </optgroup>
        </select>
      </td>
      <td className="py-3 px-gutter-md"><input aria-label="Confidence %" inputMode="numeric" value={conf} onChange={(e) => setConf(e.target.value)} disabled={!market} className={`${num} font-semibold`} /><span className="ml-1 text-dark-on-surface-variant">%</span></td>
      <td className="py-3 px-gutter-md">
        <select aria-label={`Outcome for ${m.home.name} vs ${m.away.name}`} value={outcome} disabled={!market} onChange={(e) => { setOutcome(e.target.value as TipOutcome); setTouched(true); }} className={`rounded-sm border px-2 py-1 font-label text-label-sm focus:ring-0 ${OUT_CLS[outcome]}`}>
          <option value="pending">Pending</option><option value="won">Won</option><option value="lost">Lost</option>
        </select>
      </td>
      <td className="py-3 pl-gutter-md pr-gutter-lg text-right">
        <Button size="sm" onClick={() => void save()} disabled={busy}>{busy ? '…' : 'Save'}</Button>
        {note && <div role="status" className={`mt-1 font-label text-label-sm ${note.ok ? 'text-dark-success' : 'text-dark-error'}`}>{note.text}</div>}
      </td>
    </tr>
  );
}

export function MatchesAdmin({ onChanged }: { onChanged: () => void }) {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  useEffect(() => { const t = setTimeout(() => setDq(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const { data, error, mutate } = useSWR<{ items: Match[]; total: number }>(`/admin/matches?limit=60${status ? `&status=${status}` : ''}${dq ? `&q=${encodeURIComponent(dq)}` : ''}`, fetcher, { keepPreviousData: true });

  return (
    <section className="rounded-lg bg-dark-surface-container border border-dark-outline overflow-hidden flex flex-col">
      <div className="p-gutter-lg border-b border-dark-outline-variant flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-sm"><Icon name="sports_soccer" fill className="text-title-md text-dark-primary" /><h2 className="font-headline text-title-md text-dark-on-surface">Matches &amp; AI Tips Manager</h2></div>
        <div className="flex items-center gap-gutter-sm">
          <input type="search" aria-label="Search matches" placeholder="Search team or league" value={q} onChange={(e) => setQ(e.target.value)} className={`${SEL} w-48`} />
          <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} className={SEL}><option value="">All statuses</option><option value="live">Live</option><option value="upcoming">Upcoming</option><option value="ended">Ended</option></select>
        </div>
      </div>
      {error ? <div className="p-gutter-lg"><ErrorBox message={(error as Error).message} onRetry={() => mutate()} /></div>
        : !data ? <Spinner />
        : data.items.length === 0 ? <div className="p-gutter-lg"><Empty icon="sports">No matches found.</Empty></div>
        : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse tabular-nums">
              <thead><tr className="border-b border-dark-outline-variant text-dark-on-surface-variant font-label text-label-sm">
                <th className="py-3 pl-gutter-lg pr-gutter-md font-medium">Match &amp; League</th><th className="py-3 px-gutter-md font-medium">Status &amp; Score</th>
                <th className="py-3 px-gutter-md font-medium">AI Selected Tip</th><th className="py-3 px-gutter-md font-medium">Confidence</th>
                <th className="py-3 px-gutter-md font-medium">Outcome</th><th className="py-3 pl-gutter-md pr-gutter-lg font-medium text-right">Action</th>
              </tr></thead>
              <tbody className="divide-y divide-dark-outline-variant font-body text-body-sm text-dark-on-surface">
                {data.items.map((m) => <Row key={m.id} m={m} onSaved={() => { void mutate(); onChanged(); }} />)}
              </tbody>
            </table>
          </div>
        )}
      <p className="p-gutter-lg border-t border-dark-outline-variant font-body text-body-sm text-dark-on-surface-variant">Setting a match to Ended with a final score settles the AI tip automatically (Won/Lost). Choose an outcome by hand only to override that.</p>
    </section>
  );
}
