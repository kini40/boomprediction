'use client';
import { useState } from 'react';
import useSWR from 'swr';
import { api, ApiError, fetcher } from '@/lib/api';
import type { AdminTrebleDay, DayMatch, Treble } from '@/lib/types';
import { MARKET_LABELS, MARKETS, type Market } from '@/server/lib/markets';
import { Button, Empty, ErrorBox, Icon, Spinner } from '@/components/ui';

const FIELD = 'rounded-DEFAULT bg-dark-surface-container-low border border-dark-outline px-gutter-sm py-1.5 font-body text-body-sm text-dark-on-surface focus:border-dark-primary focus:ring-0';
const MAX_LEGS = 3;

interface DraftLeg { matchId: string; market: string; price: string }
const blankLeg = (): DraftLeg => ({ matchId: '', market: '', price: '' });

const dateLabel = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const word = (n: number) => (n === 2 ? 'Double' : n === 3 ? 'Treble' : 'Card');
const errorText = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : 'Something went wrong');

const MODE = {
  auto: { label: 'Automatic', cls: 'bg-dark-surface-container-high text-dark-on-surface-variant' },
  custom: { label: 'Custom', cls: 'bg-dark-primary-container text-dark-on-primary-container' },
  hidden: { label: 'Hidden', cls: 'bg-dark-error-container text-dark-on-error-container' },
} as const;

/** The legs of a card with each price, and the bookmakers' price now when it differs. */
function LegList({ legs, live }: { legs: { matchId: string; home: string; away: string; kickoffAt: string; label: string; confidence: number | null; price: number; livePrice?: number | null }[]; live?: boolean }) {
  return (
    <ul className="divide-y divide-dark-outline-variant rounded-DEFAULT border border-dark-outline-variant">
      {legs.map((l) => (
        <li key={l.matchId} className="px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-md">
          <div className="min-w-0">
            <span className="block font-label text-label-md text-dark-on-surface truncate">{l.home} v {l.away}</span>
            <span className="block font-body text-body-sm text-dark-on-surface-variant">{time(l.kickoffAt)} · {l.label}{l.confidence != null ? ` · ${l.confidence}%` : ''}</span>
          </div>
          <div className="shrink-0 text-right">
            <span className="block font-label text-label-lg text-dark-on-surface tabular-nums">{l.price.toFixed(2)}</span>
            {live && l.livePrice != null && Math.abs(l.livePrice - l.price) >= 0.01 && <span className="block font-label text-label-sm text-dark-on-surface-variant tabular-nums">now {l.livePrice.toFixed(2)}</span>}
          </div>
        </li>
      ))}
    </ul>
  );
}

function DayCard({ day, onChanged }: { day: AdminTrebleDay; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [legs, setLegs] = useState<DraftLeg[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const { data: matches, error } = useSWR<{ items: DayMatch[] }>(editing ? `/admin/trebles/${day.date}/matches` : null, fetcher);

  const flash = (ok: boolean, text: string) => { setMsg({ ok, text }); if (ok) setTimeout(() => setMsg(null), 3000); };
  const toDraft = (l: { matchId: string; market: string; price: number }): DraftLeg => ({ matchId: l.matchId, market: l.market, price: l.price.toFixed(2) });

  function start() {
    setMsg(null);
    // Begin from what is there: the admin's own card, else the automatic pick, else two empty legs.
    const from = day.mode === 'custom' ? day.legs : day.auto?.legs ?? [];
    setTitle(day.mode === 'custom' ? day.title ?? '' : '');
    setLegs(from.length >= 2 ? from.map(toDraft) : [blankLeg(), blankLeg()]);
    setEditing(true);
  }
  const setLeg = (i: number, p: Partial<DraftLeg>) => setLegs((ls) => ls.map((l, k) => (k === i ? { ...l, ...p } : l)));
  const matchOf = (id: string) => matches?.items.find((m) => m.id === id);
  /** Choosing a match or a market fills in the bookmakers' price when there is one; the admin can change it. */
  function pick(i: number, p: Partial<DraftLeg>) {
    const next = { ...legs[i], ...p };
    const price = matchOf(next.matchId)?.markets.find((k) => k.market === next.market)?.price;
    setLeg(i, price != null ? { ...p, price: price.toFixed(2) } : p);
  }

  async function run(work: () => Promise<unknown>, done: string) {
    setBusy(true); setMsg(null);
    try { await work(); flash(true, done); setEditing(false); onChanged(); }
    catch (e) { flash(false, errorText(e)); }
    finally { setBusy(false); }
  }
  async function save() {
    const prices = legs.map((l) => Number(l.price));
    if (legs.some((l) => !l.matchId || !l.market)) return flash(false, 'Choose a match and a market for every leg.');
    if (prices.some((p) => !Number.isFinite(p) || p <= 1)) return flash(false, 'Every leg needs a price above 1.00.');
    await run(() => api(`/admin/trebles/${day.date}`, { method: 'PUT', body: { mode: 'custom', title: title.trim() || null, legs: legs.map((l, i) => ({ matchId: l.matchId, market: l.market, price: prices[i] })) } }), 'Saved');
  }
  const hide = () => run(() => api(`/admin/trebles/${day.date}`, { method: 'PUT', body: { mode: 'hidden' } }), 'Hidden');
  const reset = () => run(() => api(`/admin/trebles/${day.date}`, { method: 'DELETE' }), 'Back to automatic');

  const mode = MODE[day.mode];
  const shown: Treble | null = day.mode === 'auto' ? day.auto : null;
  const total = legs.every((l) => Number(l.price) > 1) ? legs.reduce((p, l) => p * Number(l.price), 1) : null;

  return (
    <article className="rounded-lg bg-dark-surface-container border border-dark-outline flex flex-col" aria-label={`${day.day} card`}>
      <header className="p-gutter-lg border-b border-dark-outline-variant flex items-start justify-between gap-gutter-md">
        <div>
          <h3 className="font-headline text-title-md text-dark-on-surface">{dateLabel(day.date)}</h3>
          <p className="font-label text-label-sm text-dark-on-surface-variant">{day.mode === 'custom' ? `${word(day.legs.length)}${day.title ? ` · ${day.title}` : ''}` : day.mode === 'hidden' ? 'No card is shown for this day' : shown ? `Automatic ${word(shown.legs.length).toLowerCase()}, ${shown.market}` : 'Nothing qualifies yet'}</p>
        </div>
        <span className={`shrink-0 rounded-sm px-2 py-0.5 font-label text-label-sm ${mode.cls}`}>{mode.label}</span>
      </header>

      <div className="p-gutter-lg flex flex-col gap-gutter-md">
        {!editing && day.mode === 'custom' && <LegList legs={day.legs} live />}
        {!editing && day.missing && <p role="alert" className="font-label text-label-sm text-dark-error">A match in this card has been removed, so visitors see no card for this day. Edit it to fix.</p>}
        {!editing && shown && <LegList legs={shown.legs} />}
        {!editing && day.mode === 'auto' && !shown && <p className="font-body text-body-sm text-dark-on-surface-variant">Bookmaker prices usually appear a few days before kick-off. You can build a card now from the day&apos;s matches.</p>}

        {editing && (
          <div className="flex flex-col gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-dark-on-surface-variant">Headline (optional)</span>
              <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="Saturday Premier League BTTS Multiple" className={`${FIELD} w-full`} />
            </label>
            {error ? <ErrorBox message={errorText(error)} />
              : !matches ? <Spinner />
              : matches.items.length === 0 ? <Empty icon="sports_soccer">No football matches are listed for this day yet.</Empty>
              : legs.map((l, i) => {
                const m = matchOf(l.matchId);
                const rated = new Set(m?.markets.map((k) => k.market));
                return (
                  <fieldset key={i} className="rounded-DEFAULT border border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
                    <legend className="px-1 font-label text-label-sm text-dark-on-surface-variant">Leg {i + 1}</legend>
                    <select aria-label={`Match for leg ${i + 1}`} value={l.matchId} onChange={(e) => pick(i, { matchId: e.target.value })} className={FIELD}>
                      <option value="">Choose a match…</option>
                      {matches.items.map((x) => <option key={x.id} value={x.id}>{time(x.kickoffAt)} · {x.league} · {x.home} v {x.away}</option>)}
                    </select>
                    <div className="flex gap-gutter-sm">
                      <select aria-label={`Market for leg ${i + 1}`} value={l.market} onChange={(e) => pick(i, { market: e.target.value })} className={`${FIELD} min-w-0 flex-1`}>
                        <option value="">Choose a market…</option>
                        {m && m.markets.length > 0 && (
                          <optgroup label="Rated by the model">
                            {m.markets.map((k) => <option key={k.market} value={k.market}>{k.label} · {k.confidence}%{k.price != null ? ` · ${k.price.toFixed(2)}` : ''}</option>)}
                          </optgroup>
                        )}
                        <optgroup label={m && m.markets.length > 0 ? 'Other markets (enter the price)' : 'All markets (enter the price)'}>
                          {MARKETS.filter((k) => !rated.has(k)).map((k) => <option key={k} value={k}>{MARKET_LABELS[k as Market]}</option>)}
                        </optgroup>
                      </select>
                      <input aria-label={`Price for leg ${i + 1}`} inputMode="decimal" value={l.price} onChange={(e) => setLeg(i, { price: e.target.value })} placeholder="Price" className={`${FIELD} w-24 text-right tabular-nums`} />
                    </div>
                    {legs.length > 2 && <button type="button" onClick={() => setLegs((ls) => ls.filter((_, k) => k !== i))} className="self-start font-label text-label-sm text-dark-on-surface-variant hover:text-dark-error">Remove leg</button>}
                  </fieldset>
                );
              })}
            {matches && matches.items.length > 0 && (
              <div className="flex items-center justify-between gap-gutter-md">
                {legs.length < MAX_LEGS ? <Button variant="ghost" size="sm" onClick={() => setLegs((ls) => [...ls, blankLeg()])}><Icon name="add" className="text-title-md" />Add a third leg</Button> : <span />}
                <span className="font-label text-label-md text-dark-on-surface tabular-nums">{word(legs.length)} @ {total != null ? (Math.round(total * 100) / 100).toFixed(2) : '—'}</span>
              </div>
            )}
            <div className="flex flex-wrap gap-gutter-sm">
              <Button size="sm" onClick={() => void save()} disabled={busy || !matches}>{busy ? 'Saving…' : 'Save card'}</Button>
              <Button variant="secondary" size="sm" onClick={() => setEditing(false)} disabled={busy}>Cancel</Button>
            </div>
          </div>
        )}

        {!editing && (
          <div className="flex flex-wrap gap-gutter-sm">
            <Button size="sm" onClick={start} disabled={busy}>{day.mode === 'custom' ? 'Edit card' : day.auto ? 'Edit this pick' : 'Build a card'}</Button>
            {day.mode !== 'hidden' && <Button variant="secondary" size="sm" onClick={() => void hide()} disabled={busy}>Hide this day</Button>}
            {day.mode !== 'auto' && <Button variant="secondary" size="sm" onClick={() => void reset()} disabled={busy}>Use automatic</Button>}
          </div>
        )}
        {msg && <p role="status" className={`font-label text-label-sm ${msg.ok ? 'text-dark-success' : 'text-dark-error'}`}>{msg.text}</p>}
      </div>
    </article>
  );
}

/** Weekend trebles and doubles: for each coming Saturday and Sunday, keep the automatic pick, build a card of your own (two legs or three), or hide it. */
export function TreblesAdmin() {
  const { data, error, mutate } = useSWR<{ days: AdminTrebleDay[] }>('/admin/trebles', fetcher);
  // A weekend is its Saturday and Sunday; a Sunday belongs to the Saturday the day before.
  const weekends = new Map<string, AdminTrebleDay[]>();
  for (const d of data?.days ?? []) {
    const sat = d.id === 'sunday' ? new Date(Date.parse(`${d.date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10) : d.date;
    weekends.set(sat, [...(weekends.get(sat) ?? []), d]);
  }
  return (
    <section className="rounded-lg bg-dark-surface-container border border-dark-outline overflow-hidden flex flex-col">
      <div className="p-gutter-lg border-b border-dark-outline-variant flex flex-col gap-1">
        <div className="flex items-center gap-gutter-sm"><Icon name="stacked_bar_chart" fill className="text-title-md text-dark-primary" /><h2 className="font-headline text-title-md text-dark-on-surface">Weekend Trebles &amp; Doubles</h2></div>
        <p className="font-body text-body-sm text-dark-on-surface-variant">Each Saturday and Sunday shows an automatic treble unless you replace it. Build your own double (two legs) or treble (three) from that day&apos;s matches, or hide the card. Visitors see the nearest Saturday and Sunday; changes show within a minute.</p>
      </div>
      <div className="p-gutter-lg flex flex-col gap-gutter-xl">
        {error ? <ErrorBox message={errorText(error)} onRetry={() => void mutate()} />
          : !data ? <Spinner />
          : [...weekends].map(([sat, pair]) => (
            <div key={sat} className="flex flex-col gap-gutter-md">
              <h3 className="font-label text-label-md text-dark-on-surface-variant">Weekend of {dateLabel(sat)}</h3>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-lg">{pair.map((d) => <DayCard key={d.date} day={d} onChanged={() => void mutate()} />)}</div>
            </div>
          ))}
      </div>
    </section>
  );
}
