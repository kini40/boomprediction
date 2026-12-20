'use client';
import { useState, type ReactNode } from 'react';
import type { FormSummary, Insights, Letter, Match, PastResult, RecentRow, TeamInsights } from '@/lib/types';
import { Crest, Empty, fmtDate, Icon, Spinner } from './ui';

const CARD = 'rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-md';

const LETTER_CLS: Record<Letter, string> = {
  W: 'bg-dark-success-container text-dark-on-success-container',
  D: 'bg-dark-surface-container-high text-dark-on-surface-variant',
  L: 'bg-dark-error-container text-dark-on-error-container',
};
export function ResultDot({ letter }: { letter: Letter }) {
  return (
    <span title={{ W: 'Win', D: 'Draw', L: 'Defeat' }[letter]}
      className={`inline-flex w-6 h-6 items-center justify-center rounded-sm font-label text-label-sm ${LETTER_CLS[letter]}`}>{letter}</span>
  );
}

/** Shared by the three tabs: a spinner while the first load downloads the games, a note when nothing is known. */
function Gate({ ins, loading, children }: { ins: Insights | undefined; loading: boolean; children: (i: Insights) => ReactNode }) {
  if (loading && !ins) return <Spinner label="Loading team data" />;
  if (!ins?.available) return <Empty icon="query_stats">Form and head-to-head data is not available for this match.</Empty>;
  return <>{children(ins)}</>;
}

function TeamHeader({ m }: { m: Match }) {
  return (
    <div className="grid grid-cols-2 gap-gutter-sm">
      <div className="flex items-center gap-gutter-sm min-w-0"><Crest colors={m.home.colors} logo={m.home.logoUrl} size="sm" /><span className="font-label text-label-md text-dark-on-surface truncate">{m.home.name}</span></div>
      <div className="flex items-center justify-end gap-gutter-sm min-w-0"><span className="font-label text-label-md text-dark-primary truncate">{m.away.name}</span><Crest colors={m.away.colors} logo={m.away.logoUrl} size="sm" /></div>
    </div>
  );
}

/** One comparison row: home value, label, away value. */
function Row({ label, home, away }: { label: string; home: ReactNode; away: ReactNode }) {
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-gutter-sm py-1.5 border-b border-dark-outline-variant last:border-0 font-label text-label-md tabular-nums">
      <span className="text-dark-on-surface">{home}</span>
      <span className="text-dark-on-surface-variant text-label-sm text-center">{label}</span>
      <span className="text-dark-primary text-right">{away}</span>
    </div>
  );
}

// ------------------------------------------------------------------ preview

export function PreviewCard({ ins, loading }: { ins: Insights | undefined; loading: boolean }) {
  if (loading && !ins) return null;
  if (!ins?.preview) return null;
  return (
    <div className={CARD}>
      <h2 className="font-headline text-title-md text-dark-on-surface flex items-center gap-gutter-xs"><Icon name="article" className="text-body-md text-dark-primary" />Preview</h2>
      <p className="font-body text-body-md text-dark-on-surface leading-relaxed">{ins.preview}</p>
      <p className="font-body text-body-sm text-dark-on-surface-variant">Written from the numbers on the Form, H2H and Odds sections of this page. Picks are analytical suggestions, never guarantees.</p>
    </div>
  );
}

// ------------------------------------------------------------------ form

const per = (f: FormSummary, n: number) => `${n}/${f.played}`;
const rec = (s: { wins: number; draws: number; losses: number }) => `${s.wins}W ${s.draws}D ${s.losses}L`;

export function FormTab({ m, ins, loading }: { m: Match; ins: Insights | undefined; loading: boolean }) {
  return (
    <Gate ins={ins} loading={loading}>{(i) => {
      const h = i.home!.form, a = i.away!.form;
      if (!h.played && !a.played) return <Empty icon="query_stats">{i.home!.complete && i.away!.complete ? 'No recent games found for either team.' : 'Recent games could not be loaded right now. Reload in a moment.'}</Empty>;
      const missing = [i.home!, i.away!].filter((t) => !t.complete).map((t) => t.name);
      return (
        <div className="flex flex-col gap-gutter-md">
          {missing.length > 0 && <p role="alert" className="rounded-DEFAULT bg-dark-surface-container-high px-gutter-md py-gutter-sm font-label text-label-sm text-dark-on-surface-variant">Recent games for {missing.join(' and ')} could not be loaded right now, so its side is blank. Reload in a moment.</p>}
          <div className={CARD}>
            <h2 className="font-headline text-title-md text-dark-on-surface">Form · last {Math.max(h.played, a.played)} matches</h2>
            <TeamHeader m={m} />
            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="flex gap-1" aria-label={`${m.home.name} last five results`}>{h.last5.map((l, k) => <ResultDot key={k} letter={l} />)}</div>
              <div className="flex gap-1 justify-end" aria-label={`${m.away.name} last five results`}>{a.last5.map((l, k) => <ResultDot key={k} letter={l} />)}</div>
            </div>
            <p className="font-body text-body-sm text-dark-on-surface-variant -mt-gutter-xs">Most recent result first, from any competition.</p>
            <div className="flex flex-col">
              <Row label="Wins" home={h.wins} away={a.wins} />
              <Row label="Draws" home={h.draws} away={a.draws} />
              <Row label="Defeats" home={h.losses} away={a.losses} />
              <Row label="Goals scored / game" home={h.goalsForAvg ?? '–'} away={a.goalsForAvg ?? '–'} />
              <Row label="Goals conceded / game" home={h.goalsAgainstAvg ?? '–'} away={a.goalsAgainstAvg ?? '–'} />
              <Row label="Over 1.5 goals" home={per(h, h.over15)} away={per(a, a.over15)} />
              <Row label="Over 2.5 goals" home={per(h, h.over25)} away={per(a, a.over25)} />
              <Row label="Over 3.5 goals" home={per(h, h.over35)} away={per(a, a.over35)} />
              <Row label="Both teams scored" home={per(h, h.btts)} away={per(a, a.btts)} />
              <Row label="Clean sheets" home={per(h, h.cleanSheets)} away={per(a, a.cleanSheets)} />
              <Row label="Failed to score" home={per(h, h.failedToScore)} away={per(a, a.failedToScore)} />
              <Row label="Rest before kickoff" home={h.restDays != null ? `${h.restDays} days` : '–'} away={a.restDays != null ? `${a.restDays} days` : '–'} />
            </div>
          </div>
          <div className={CARD}>
            <h2 className="font-headline text-title-md text-dark-on-surface">At home and away</h2>
            <p className="font-body text-body-sm text-dark-on-surface-variant -mt-gutter-xs">Within the same last games: {m.home.name} at home, {m.away.name} away.</p>
            <div className="flex flex-col">
              <Row label="Home games" home={rec(h.home)} away={rec(a.home)} />
              <Row label="Away games" home={rec(h.away)} away={rec(a.away)} />
              <Row label="Goals at home (for–against)" home={`${h.home.goalsFor}–${h.home.goalsAgainst}`} away={`${a.home.goalsFor}–${a.home.goalsAgainst}`} />
              <Row label="Goals away (for–against)" home={`${h.away.goalsFor}–${h.away.goalsAgainst}`} away={`${a.away.goalsFor}–${a.away.goalsAgainst}`} />
            </div>
            <p className="font-body text-body-sm text-dark-on-surface-variant">Left column {m.home.name}, right column {m.away.name}.</p>
          </div>
        </div>
      );
    }}</Gate>
  );
}

// ------------------------------------------------------------------ head to head

function ScoreLine({ r, highlight }: { r: PastResult; highlight?: number }) {
  const bold = (ext: number) => (ext === highlight ? 'text-dark-on-surface font-semibold' : 'text-dark-on-surface-variant');
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-gutter-sm font-label text-label-md">
      <span className={`text-right truncate ${bold(r.home.ext)}`}>{r.home.name}</span>
      <span className="tabular-nums text-dark-on-surface rounded-sm bg-dark-surface-container-high px-gutter-sm py-0.5 whitespace-nowrap">{r.hg} – {r.ag}</span>
      <span className={`truncate ${bold(r.away.ext)}`}>{r.away.name}</span>
    </div>
  );
}

export function H2HTab({ m, ins, loading }: { m: Match; ins: Insights | undefined; loading: boolean }) {
  return (
    <Gate ins={ins} loading={loading}>{(i) => {
      const h = i.h2h;
      if (!h || h.summary.meetings === 0) return <Empty icon="swap_horiz">{m.home.name} and {m.away.name} have no recorded meetings.</Empty>;
      const s = h.summary, total = s.meetings;
      const pct = (n: number) => `${(n / total) * 100}%`;
      return (
        <div className={CARD}>
          <h2 className="font-headline text-title-md text-dark-on-surface">Head to head · last {total} meeting{total === 1 ? '' : 's'}</h2>
          <TeamHeader m={m} />
          <div className="grid grid-cols-3 text-center font-label tabular-nums">
            <div><div className="font-score text-score-lg text-dark-on-surface">{s.homeWins}</div><div className="text-label-sm text-dark-on-surface-variant">{s.homeWins === 1 ? 'Win' : 'Wins'}</div></div>
            <div><div className="font-score text-score-lg text-dark-on-surface-variant">{s.draws}</div><div className="text-label-sm text-dark-on-surface-variant">{s.draws === 1 ? 'Draw' : 'Draws'}</div></div>
            <div><div className="font-score text-score-lg text-dark-primary">{s.awayWins}</div><div className="text-label-sm text-dark-on-surface-variant">{s.awayWins === 1 ? 'Win' : 'Wins'}</div></div>
          </div>
          <div className="w-full h-2 rounded-full bg-dark-surface-container-high overflow-hidden flex" aria-hidden="true">
            <div className="bg-dark-on-surface h-full" style={{ width: pct(s.homeWins) }} />
            <div className="bg-dark-outline h-full" style={{ width: pct(s.draws) }} />
            <div className="bg-dark-primary h-full" style={{ width: pct(s.awayWins) }} />
          </div>
          <div className="grid grid-cols-3 gap-gutter-sm text-center">
            {[['Goals per match', s.goalsPerMatch ?? '–'], ['Both teams scored', s.bttsPct != null ? `${s.bttsPct}%` : '–'], ['Over 2.5 goals', s.over25Pct != null ? `${s.over25Pct}%` : '–']].map(([label, v]) => (
              <div key={String(label)} className="rounded-DEFAULT bg-dark-surface-container-low border border-dark-outline py-gutter-sm">
                <div className="font-headline text-title-md text-dark-on-surface tabular-nums">{v}</div>
                <div className="font-label text-label-sm text-dark-on-surface-variant">{label}</div>
              </div>
            ))}
          </div>
          <ol className="flex flex-col gap-gutter-sm">
            {h.meetings.map((r) => (
              <li key={r.fixtureExt} className="flex flex-col gap-0.5">
                <span className="font-label text-label-sm text-dark-on-surface-variant text-center tabular-nums">{fmtDate(r.playedAt)} · {r.league}</span>
                <ScoreLine r={r} />
              </li>
            ))}
          </ol>
          <p className="font-body text-body-sm text-dark-on-surface-variant">Scores as played, home side first. Wins are counted for {m.home.name} on the left and {m.away.name} on the right, whichever ground they were played on.</p>
        </div>
      );
    }}</Gate>
  );
}

// ------------------------------------------------------------------ recent matches

type Venue = 'all' | 'home' | 'away';
function RecentList({ team, name }: { team: TeamInsights; name: string }) {
  const [venue, setVenue] = useState<Venue>('all');
  const [half, setHalf] = useState(false);
  const rows = team.recent.filter((r) => venue === 'all' || (venue === 'home') === r.atHome);
  const chip = (active: boolean) => `rounded-full px-gutter-md py-1 font-label text-label-sm transition-colors duration-state-change ${active ? 'bg-dark-primary text-dark-on-primary' : 'bg-dark-surface-container-high text-dark-on-surface-variant hover:text-dark-on-surface'}`;
  return (
    <div className={CARD}>
      <div className="flex items-center justify-between gap-gutter-sm flex-wrap">
        <h2 className="font-headline text-title-md text-dark-on-surface">{name}</h2>
        <div className="flex items-center gap-gutter-xs flex-wrap">
          <div className="flex gap-1" role="group" aria-label={`${name} venue filter`}>
            {(['all', 'home', 'away'] as const).map((v) => <button key={v} aria-pressed={venue === v} onClick={() => setVenue(v)} className={chip(venue === v)}>{v === 'all' ? 'Total' : v === 'home' ? 'Home' : 'Away'}</button>)}
          </div>
          <div className="flex gap-1" role="group" aria-label={`${name} score type`}>
            <button aria-pressed={!half} onClick={() => setHalf(false)} className={chip(!half)}>Full time</button>
            <button aria-pressed={half} onClick={() => setHalf(true)} className={chip(half)}>Half time</button>
          </div>
        </div>
      </div>
      <div className="flex gap-1" aria-label={`${name} results`}>{rows.map((r) => <ResultDot key={r.fixtureExt} letter={r.result} />)}</div>
      {rows.length === 0 ? <p className="font-body text-body-sm text-dark-on-surface-variant">{team.complete ? 'No matches for this selection.' : 'Recent games could not be loaded right now. Reload in a moment.'}</p> : (
        <ol className="flex flex-col">
          {rows.map((r: RecentRow) => {
            const hg = half ? r.htHome : r.hg, ag = half ? r.htAway : r.ag;
            return (
              <li key={r.fixtureExt} className="flex items-center gap-gutter-sm py-gutter-sm border-b border-dark-outline-variant last:border-0">
                <ResultDot letter={r.result} />
                <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                  <span className="font-label text-label-sm text-dark-on-surface-variant tabular-nums">{fmtDate(r.playedAt)} · {r.league}</span>
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-gutter-sm font-label text-label-md">
                    <span className={`text-right truncate ${r.home.ext === team.id ? 'text-dark-on-surface font-semibold' : 'text-dark-on-surface-variant'}`}>{r.home.name}</span>
                    <span className="tabular-nums text-dark-on-surface whitespace-nowrap">{hg != null && ag != null ? `${hg} – ${ag}` : '–'}</span>
                    <span className={`truncate ${r.away.ext === team.id ? 'text-dark-on-surface font-semibold' : 'text-dark-on-surface-variant'}`}>{r.away.name}</span>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

export function RecentTab({ m, ins, loading }: { m: Match; ins: Insights | undefined; loading: boolean }) {
  return (
    <Gate ins={ins} loading={loading}>{(i) => (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md items-start">
        <RecentList team={i.home!} name={m.home.name} />
        <RecentList team={i.away!} name={m.away.name} />
      </div>
    )}</Gate>
  );
}
