'use client';
import { useState } from 'react';
import type { Match, MatchAnalysis } from '@/lib/types';
import { MARKET_LABELS, type Market } from '@/server/lib/markets';
import { MovementLine } from './Charts';
import { ProLock } from './ProLock';
import { Crest, Empty, fmtDate, fmtTime, Icon, PlayerPhoto, Spinner } from './ui';

const CARD = 'rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-md';
const NOTE = 'font-body text-body-sm text-dark-on-surface-variant';
const HEADING = 'font-headline text-title-md text-dark-on-surface';

/** Home / draw / away as one bar, in the same colours as the head-to-head bar. Football and two-way sports alike. */
export function OutcomeBar({ m }: { m: Match }) {
  const of = (market: string) => m.markets.find((x) => x.market === market)?.confidence;
  const parts = [
    { label: m.home.name, value: of('home_win'), bar: 'bg-dark-on-surface' },
    { label: 'Draw', value: of('draw'), bar: 'bg-dark-on-surface-variant' },
    { label: m.away.name, value: of('away_win'), bar: 'bg-dark-primary' },
  ].filter((p): p is { label: string; value: number; bar: string } => p.value != null);
  if (parts.length < 2) return null;
  const total = parts.reduce((s, p) => s + p.value, 0);
  // The three are calibrated one by one, so they rarely add up to exactly 100. Show shares that do, and say so below.
  const shares = parts.map((p) => Math.round((p.value / total) * 100));
  shares[shares.indexOf(Math.max(...shares))] += 100 - shares.reduce((x, y) => x + y, 0);
  return (
    <section aria-label="Result probabilities" className={CARD}>
      <h2 className={HEADING}>Who wins?</h2>
      <div className="flex gap-0.5 h-3 rounded-full overflow-hidden" aria-hidden="true">
        {parts.map((p) => <div key={p.label} className={p.bar} style={{ width: `${(p.value / total) * 100}%` }} />)}
      </div>
      <dl className="flex justify-between gap-gutter-sm">
        {parts.map((p, i) => (
          <div key={p.label} className={`flex flex-col min-w-0 ${i === 0 ? 'items-start' : i === parts.length - 1 ? 'items-end text-right' : 'items-center'}`}>
            <dt className="flex items-center gap-1 min-w-0 font-label text-label-sm text-dark-on-surface-variant">
              <span className={`w-2 h-2 rounded-sm shrink-0 ${p.bar}`} aria-hidden="true" /><span className="truncate">{p.label}</span>
            </dt>
            <dd className="font-score text-score-lg text-dark-on-surface tabular-nums">{shares[i]}%</dd>
          </div>
        ))}
      </dl>
      {total !== 100 && <p className={NOTE}>Shown as shares of the three results, so they add up to 100%. The model’s own figures were {parts.map((p) => `${p.value}%`).join(', ')}.</p>}
    </section>
  );
}

/** Expected goals in one line, for the top of the overview. */
export function XgLine({ m, data, onMore }: { m: Match; data: MatchAnalysis | undefined; onMore: () => void }) {
  if (!data?.xg) return null;
  return (
    <button type="button" onClick={onMore} className="rounded-lg bg-dark-surface-container border border-dark-outline px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md text-left hover:border-dark-primary transition-colors">
      <span className="font-label text-label-md text-dark-on-surface-variant">
        Expected goals <span className="text-dark-on-surface tabular-nums">{m.home.name} {data.xg.home.toFixed(2)} – {data.xg.away.toFixed(2)} {m.away.name}</span>
      </span>
      <span className="flex items-center gap-1 font-label text-label-sm text-dark-primary shrink-0">Full analytics<Icon name="chevron_right" className="text-body-md" /></span>
    </button>
  );
}

function Positions({ m, data }: { m: Match; data: MatchAnalysis }) {
  const t = data.table;
  if (!t) return null;
  return (
    <section className={CARD}>
      <h2 className={HEADING}>League position</h2>
      <div className="grid grid-cols-2 gap-gutter-md">
        {([[m.home, t.home], [m.away, t.away]] as const).map(([team, p]) => (
          <div key={team.id} className="flex items-center gap-gutter-sm min-w-0">
            <Crest colors={team.colors} logo={team.logoUrl} size="sm" />
            <div className="flex flex-col min-w-0">
              <span className="font-label text-label-md text-dark-on-surface truncate">{team.name}</span>
              <span className="font-label text-label-sm text-dark-on-surface-variant tabular-nums">{p ? `${ordinal(p.position)} of ${t.teams} · ${p.points} pts · ${p.played} played` : 'Not in this table'}</span>
            </div>
          </div>
        ))}
      </div>
      <p className={NOTE}>The table as it stands now.</p>
    </section>
  );
}
const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : Math.min(n % 10, 4) % 4]}`;

function Scorers({ m, data }: { m: Match; data: MatchAnalysis }) {
  const s = data.scorers;
  if (!s) return null;
  return (
    <section className={CARD}>
      <h2 className={HEADING}>Leading players</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
        {([[m.home.name, s.home], [m.away.name, s.away]] as const).map(([name, players]) => (
          <div key={name} className="flex flex-col gap-gutter-sm">
            <h3 className="font-label text-label-md text-dark-on-surface">{name}</h3>
            {players.length === 0 && <p className={NOTE}>No player in this competition’s scoring chart.</p>}
            <ul className="flex flex-col gap-gutter-sm">
              {players.map((p) => (
                <li key={p.name} className="flex items-center gap-gutter-sm">
                  <PlayerPhoto src={p.photo} name={p.name} size="sm" />
                  <span className="font-label text-label-sm text-dark-on-surface truncate flex-1">{p.name}</span>
                  <span className="font-label text-label-sm text-dark-on-surface-variant tabular-nums shrink-0">{p.goals} goals · {p.assists} assists</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className={NOTE}>From the competition’s scoring chart this season.</p>
    </section>
  );
}

/** Every scoreline as a shade of one colour; the number is in the cell, so nothing depends on colour alone. */
function ScoreGrid({ m, grid }: { m: Match; grid: NonNullable<MatchAnalysis['pro']>['grid'] }) {
  const max = Math.max(...grid.cells.flat(), 0.1);
  return (
    <section className={CARD}>
      <h2 className={HEADING}>Every scoreline</h2>
      <p className={NOTE}>Rows are {m.home.name} goals, columns are {m.away.name} goals. Figures are percentages.</p>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0.5 text-center font-label text-label-sm tabular-nums">
          <caption className="sr-only">Probability of each final score</caption>
          <thead>
            <tr><td />{grid.cells[0].map((_, away) => <th key={away} scope="col" className="font-label text-dark-on-surface-variant">{away}</th>)}</tr>
          </thead>
          <tbody>
            {grid.cells.map((row, home) => (
              <tr key={home}>
                <th scope="row" className="pr-gutter-xs font-label text-dark-on-surface-variant">{home}</th>
                {row.map((p, away) => {
                  const strength = 0.06 + 0.9 * (p / max);
                  return (
                    <td key={away} title={`${m.home.name} ${home}–${away} ${m.away.name}: ${p}%`}
                      className={`rounded-sm py-2 min-w-10 ${strength > 0.72 ? 'text-dark-on-primary' : 'text-dark-on-surface'}`}
                      style={{ backgroundColor: `rgba(225, 6, 0, ${strength})` }}>
                      {p.toFixed(1)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={NOTE}>Any score with 6 or more goals for one side: {grid.otherPct}%.</p>
    </section>
  );
}

function GoalChances({ name, chances }: { name: string; chances: number[] }) {
  return (
    <div className="flex flex-col gap-gutter-xs">
      <h3 className="font-label text-label-md text-dark-on-surface">{name}</h3>
      {chances.map((p, goals) => (
        <div key={goals} className="grid grid-cols-[3.5rem_1fr_3rem] items-center gap-gutter-sm font-label text-label-sm tabular-nums">
          <span className="text-dark-on-surface-variant">{goals === 4 ? '4+' : goals} goal{goals === 1 ? '' : 's'}</span>
          <span className="h-2 rounded-r bg-dark-surface-container-high"><span className="block h-full rounded-r bg-dark-primary" style={{ width: `${p}%` }} /></span>
          <span className="text-right text-dark-on-surface">{p}%</span>
        </div>
      ))}
    </div>
  );
}

function Calculation({ m, data }: { m: Match; data: MatchAnalysis }) {
  const r = data.pro!.ratings;
  if (!r || !data.xg) return <section className={CARD}><h2 className={HEADING}>Expected goals calculation</h2><p className={NOTE}>No team ratings exist for this match; its expected goals come from recent form figures.</p></section>;
  const rows: [string, string, string][] = [
    ['Attack rating (1.00 = average)', r.home.att.toFixed(2), r.away.att.toFixed(2)],
    ['Defence rating (below 1.00 is better)', r.home.def.toFixed(2), r.away.def.toFixed(2)],
    ['Matches behind the rating', String(r.home.games), String(r.away.games)],
    ['Expected goals', data.xg.home.toFixed(2), data.xg.away.toFixed(2)],
  ];
  return (
    <section className={CARD}>
      <h2 className={HEADING}>Expected goals calculation</h2>
      <table className="w-full font-label text-label-sm tabular-nums">
        <thead><tr className="text-dark-on-surface-variant"><td /><th scope="col" className="text-right font-label">{m.home.name}</th><th scope="col" className="text-right font-label">{m.away.name}</th></tr></thead>
        <tbody>
          {rows.map(([label, h, a]) => (
            <tr key={label} className="border-t border-dark-outline-variant">
              <th scope="row" className="py-gutter-xs text-left font-label text-dark-on-surface-variant">{label}</th>
              <td className="text-right text-dark-on-surface">{h}</td><td className="text-right text-dark-on-surface">{a}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={NOTE}>
        Home: {r.mu.toFixed(2)} (average goals per team) × {r.hfa.toFixed(2)} (home advantage) × {r.home.att.toFixed(2)} attack × {r.away.def.toFixed(2)} opposing defence.
        Away: {r.mu.toFixed(2)} ÷ {r.hfa.toFixed(2)} × {r.away.att.toFixed(2)} × {r.home.def.toFixed(2)}. Results are kept between 0.2 and 4 goals.
      </p>
    </section>
  );
}

/** How the bookmakers' price has moved, for markets where it changed while it was being watched. */
function Movement({ m, data }: { m: Match; data: MatchAnalysis }) {
  const [chosen, setChosen] = useState('');
  if (data.movement === null) {
    return m.sport === 'football' && m.status === 'upcoming' ? (
      <ProLock title="Odds movement" returnTo={`/matches/${m.id}?tab=analytics`} points={['How the bookmakers’ chance for each market has changed', 'The price at every recorded change']} />
    ) : null;
  }
  const by = new Map<string, typeof data.movement>();
  for (const p of data.movement) by.set(p.market, [...(by.get(p.market) ?? []), p]);
  const moved = [...by].filter(([, points]) => points.length > 1).map(([market]) => market);
  const market = moved.includes(chosen) ? chosen : m.tip && moved.includes(m.tip.market) ? m.tip.market : moved[0];
  if (!market) {
    return data.movement.length ? <section className={CARD}><h2 className={HEADING}>Odds movement</h2><p className={NOTE}>Prices have not changed since they were first recorded.</p></section> : null;
  }
  return (
    <section className={CARD}>
      <h2 className={HEADING}>Odds movement</h2>
      {moved.length > 1 && (
        <select aria-label="Market" value={market} onChange={(e) => setChosen(e.target.value)} className="self-start rounded-DEFAULT border border-dark-outline bg-dark-surface-container-low px-gutter-md py-1 font-body text-body-sm text-dark-on-surface">
          {moved.map((x) => <option key={x} value={x}>{MARKET_LABELS[x as Market] ?? x}</option>)}
        </select>
      )}
      <MovementLine key={market} points={by.get(market)!} />
      <p className={NOTE}>The chance implied by bookmaker prices with their margin removed. It is their view, not the model&apos;s.</p>
    </section>
  );
}

export function AnalyticsTab({ m, data, error }: { m: Match; data: MatchAnalysis | undefined; error: boolean }) {
  if (error) return <Empty icon="cloud_off">The analysis could not be loaded. Reload to try again.</Empty>;
  if (!data) return <Spinner label="Loading analysis" />;
  return (
    <div className="flex flex-col gap-gutter-md">
      <OutcomeBar m={m} />
      {data.xg ? (
        <section className={CARD}>
          <h2 className={HEADING}>Expected goals and likely scores</h2>
          <div className="grid grid-cols-2 gap-gutter-md text-center">
            {([[m.home.name, data.xg.home], [m.away.name, data.xg.away]] as const).map(([name, xg]) => (
              <div key={name}><div className="font-score text-score-lg text-dark-on-surface tabular-nums">{xg.toFixed(2)}</div><div className="font-label text-label-sm text-dark-on-surface-variant truncate">{name}</div></div>
            ))}
          </div>
          <ul className="grid grid-cols-3 gap-gutter-sm text-center" aria-label="Most likely scores">
            {data.topScores.map((s) => (
              <li key={`${s.home}-${s.away}`} className="rounded-DEFAULT bg-dark-surface-container-low border border-dark-outline py-gutter-sm">
                <div className="font-headline text-title-md text-dark-on-surface tabular-nums">{s.home}–{s.away}</div>
                <div className="font-label text-label-sm text-dark-on-surface-variant tabular-nums">{s.pct}%</div>
              </li>
            ))}
          </ul>
          <h3 className="font-label text-label-md text-dark-on-surface">Why the model says so</h3>
          <ul className="flex flex-col gap-gutter-xs">
            {data.explanation.map((s) => <li key={s} className={NOTE}>{s}</li>)}
          </ul>
          <p className={NOTE}>
            Scores come from the goals model itself; the market percentages are also corrected against past results, so the two can differ slightly.
            {data.predictedAt && <> Calculated {fmtDate(data.predictedAt)} at {fmtTime(data.predictedAt)}{m.retro ? ', after kickoff, from results before match day (a backtest)' : ''}.</>}
          </p>
        </section>
      ) : (
        <Empty icon="query_stats">{m.sport !== 'football' ? 'Goal analysis is available for football only.' : 'Expected goals were not recorded for this prediction.'}</Empty>
      )}
      <Positions m={m} data={data} />
      <Scorers m={m} data={data} />
      <Movement m={m} data={data} />
      {data.xg && (data.pro ? (
        <>
          <ScoreGrid m={m} grid={data.pro.grid} />
          <section className={CARD}>
            <h2 className={HEADING}>Goals per team</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
              <GoalChances name={m.home.name} chances={data.pro.goals.home} />
              <GoalChances name={m.away.name} chances={data.pro.goals.away} />
            </div>
          </section>
          <Calculation m={m} data={data} />
        </>
      ) : (
        <ProLock title="Advanced goal analysis" returnTo={`/matches/${m.id}?tab=analytics`} points={[
          'The probability of every scoreline from 0–0 to 5–5',
          'Each team’s chance of scoring 0, 1, 2, 3 or more',
          'The expected goals calculation, with attack and defence ratings',
        ]} />
      ))}
    </div>
  );
}

/** Missing and doubtful players, only as far as the data provider reports them. */
export function TeamNews({ m, data }: { m: Match; data: MatchAnalysis | undefined }) {
  const news = data?.injuries;
  if (!news) {
    return <section className={CARD}><h2 className={HEADING}>Team news</h2><p className={NOTE}>{m.status === 'upcoming' ? 'No team news yet. Injuries and suspensions are checked in the three days before kickoff.' : 'No team news was recorded for this match.'}</p></section>;
  }
  return (
    <section className={CARD}>
      <h2 className={HEADING}>Injuries and suspensions</h2>
      {news.items.length === 0 ? <p className={NOTE}>The data provider lists no absences for this match. That does not guarantee there are none.</p> : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
          {([['home', m.home.name], ['away', m.away.name]] as const).map(([side, name]) => {
            const items = news.items.filter((i) => i.side === side);
            return (
              <div key={side} className="flex flex-col gap-gutter-sm">
                <h3 className="font-label text-label-md text-dark-on-surface">{name}</h3>
                {items.length === 0 && <p className={NOTE}>None listed.</p>}
                <ul className="flex flex-col gap-gutter-sm">
                  {items.map((i) => (
                    <li key={i.player} className="flex items-center gap-gutter-sm">
                      <PlayerPhoto src={i.photo} name={i.player} size="sm" />
                      <div className="flex flex-col min-w-0">
                        <span className="font-label text-label-sm text-dark-on-surface truncate">{i.player}</span>
                        <span className="font-label text-label-sm text-dark-on-surface-variant truncate">{i.kind === 'out' ? 'Out' : 'Doubtful'}{i.reason ? ` · ${i.reason}` : ''}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
      <p className={NOTE}>Reported by the data provider; checked {fmtDate(news.checkedAt)} at {fmtTime(news.checkedAt)}.</p>
    </section>
  );
}
