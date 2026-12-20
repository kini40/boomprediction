'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import { setDraft } from '@/lib/slipDraft';
import type { AiSlip } from '@/lib/types';
import { useAuth } from './AuthProvider';
import { Button, fmtDate, fmtTime, Icon } from './ui';

interface Card { matchId: string; title: string; subtitle: string; label: string; confidence: number }
interface Msg { id: string; role: 'user' | 'assistant'; content: string; cards: Card[]; slip?: AiSlip | null }
interface ChatResponse { conversationId: string; userMessage: Msg; reply: Msg }

const DEFAULT_PROMPTS = [
  'Give me 5 odds for today', 'Build a 10 odds accumulator for the weekend', 'Pick 4 safe games for tomorrow',
  'Tell me everything about Arsenal', 'Head to head Real Madrid vs Barcelona', 'Strongest over 2.5 goals picks',
  'Who is injured at Liverpool?', "Today's top picks", 'How accurate are the picks?',
];

export function UpgradeStrip({ text = 'Talk To AI Â· Premium Feature' }: { text?: string }) {
  return (
    <div className="rounded-DEFAULT bg-dark-primary-container border border-dark-primary px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm">
      <div className="flex items-center gap-gutter-xs">
        <Icon name="workspace_premium" className="text-body-md text-dark-on-primary-container" />
        <span className="font-label text-label-sm text-dark-on-primary-container">{text}</span>
      </div>
      <Link href="/plans" className="rounded-full bg-dark-primary text-dark-on-primary px-gutter-md py-0.5 font-label text-label-sm">Upgrade</Link>
    </div>
  );
}

/** An accumulator the AI built: its legs with their prices, the figures, and a button that puts it on the user's own slip. */
function SlipBox({ slip }: { slip: AiSlip }) {
  const router = useRouter();
  return (
    <section aria-label="Accumulator" className="rounded-DEFAULT bg-dark-surface-container-low border border-dark-primary flex flex-col">
      <header className="flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm border-b border-dark-outline-variant">
        <span className="flex items-center gap-gutter-xs font-label text-label-lg text-dark-on-surface"><Icon name="receipt_long" fill className="text-body-md text-dark-primary" />{slip.legs.length === 1 ? 'Single' : `${slip.legs.length}-fold accumulator`}</span>
        <span className="rounded-full bg-dark-primary-container text-dark-on-primary-container px-gutter-md py-1 font-label text-label-md tabular-nums">{slip.odds.toFixed(2)} odds</span>
      </header>
      <ul className="divide-y divide-dark-outline-variant">
        {slip.legs.map((l) => (
          <li key={l.matchId}>
            <Link href={`/matches/${l.matchId}`} className="flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm hover:bg-dark-surface-container transition-colors">
              <span className="flex flex-col min-w-0">
                <span className="font-label text-label-md text-dark-on-surface truncate">{l.home} vs {l.away}</span>
                <span className="font-body text-body-sm text-dark-on-surface-variant truncate">{l.league} Â· {fmtDate(l.kickoffAt)} {fmtTime(l.kickoffAt)}</span>
              </span>
              <span className="flex flex-col items-end shrink-0">
                <span className="font-label text-label-md text-dark-primary">{l.label}</span>
                <span className="font-label text-label-sm text-dark-on-surface-variant tabular-nums">@ {l.price.toFixed(2)} Â· {l.confidence}%</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <footer className="flex flex-col gap-gutter-sm px-gutter-md py-gutter-sm border-t border-dark-outline-variant">
        <p className="font-label text-label-sm text-dark-on-surface-variant tabular-nums">
          Chance all {slip.legs.length === 1 ? 'comes' : 'come'} in: {slip.chance}% by the model, {slip.bookmakersChance}% by the bookmakers.
          {slip.target && !slip.reached ? ` The ${slip.target} odds asked for could not be reached.` : ''}
        </p>
        <Button onClick={() => { setDraft({ picks: slip.legs.map((l) => ({ matchId: l.matchId, market: l.market })), stake: '', editing: null }); router.push('/slip'); }}>
          Send to my slip
        </Button>
        <p className="font-label text-label-sm text-dark-on-surface-variant">This replaces the selections on your slip. For analysis only: higher odds mean a smaller chance of winning.</p>
      </footer>
    </section>
  );
}

function PickCard({ c }: { c: Card }) {
  return (
    <Link href={`/matches/${c.matchId}`} className="rounded-DEFAULT bg-dark-surface-container-low border border-dark-outline p-gutter-md flex items-center justify-between gap-gutter-sm hover:border-dark-primary transition-colors">
      <div className="flex flex-col min-w-0">
        <span className="font-label text-label-lg text-dark-on-surface truncate">{c.title}</span>
        <span className="font-body text-body-sm text-dark-on-surface-variant truncate">{c.subtitle}</span>
      </div>
      <span className="rounded-full bg-dark-primary-container text-dark-on-primary-container px-gutter-md py-1 font-label text-label-md tabular-nums shrink-0">{c.confidence}% {c.label}</span>
    </Link>
  );
}

/**
 * Pro-only assistant. The server enforces the gate (403 PRO_REQUIRED); this component additionally
 * hides the input for free users so they see the upgrade path instead of an error.
 */
export function AiChat({ matchId, prompts = DEFAULT_PROMPTS, inline = false }: { matchId?: string; prompts?: string[]; inline?: boolean }) {
  const { user, ready, refreshUser } = useAuth();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [conv, setConv] = useState<string | undefined>();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const pro = !!user?.isPro;

  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [msgs, busy]);

  async function send(message: string) {
    const m = message.trim();
    if (!m || busy) return;
    setBusy(true); setError(null); setText('');
    setMsgs((cur) => [...cur, { id: `tmp-${Date.now()}`, role: 'user', content: m, cards: [] }]);
    try {
      const r = await api<ChatResponse>('/ai/chat', { body: { message: m, conversationId: conv, matchId } });
      setConv(r.conversationId);
      setMsgs((cur) => [...cur.slice(0, -1), r.userMessage, r.reply]);
    } catch (e) {
      setMsgs((cur) => cur.slice(0, -1));
      setText(m);
      if (e instanceof ApiError && e.code === 'PRO_REQUIRED') { void refreshUser(); setError('Your Pro access is no longer active.'); }
      else setError(e instanceof ApiError ? e.message : 'The assistant is unavailable. Try again.');
    } finally { setBusy(false); }
  }
  const onSubmit = (e: FormEvent) => { e.preventDefault(); void send(text); };

  return (
    <div className="flex flex-col gap-gutter-lg">
      {ready && !pro && <UpgradeStrip />}
      <div className="flex items-center gap-gutter-sm overflow-x-auto pb-1 no-scrollbar" role="group" aria-label="Suggested AI questions">
        {prompts.map((p) => (
          <button key={p} type="button" disabled={!pro || busy} onClick={() => void send(p)}
            className="rounded-full bg-dark-surface-container text-dark-on-surface border border-dark-outline px-gutter-lg py-1.5 font-label text-label-md shrink-0 hover:border-dark-primary disabled:opacity-50 disabled:hover:border-dark-outline transition-colors">
            {p}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-gutter-md" aria-live="polite">
        {msgs.length === 0 && pro && (
          <p className="font-body text-body-sm text-dark-on-surface-variant text-pretty">
            {matchId ? 'Ask about this match: form, lineups, why the AI picked its tip.' : 'Research any team: form, squad, injuries, transfers, stats, head-to-head, league tables and Premier Predictz picks. Or ask for an accumulator: â€œgive me 5 oddsâ€, â€œpick 4 games for tomorrowâ€, â€œbuild a 20 odds slip for the weekendâ€. Answers come from live data and the Premier Predictz model.'}
          </p>
        )}
        {msgs.map((m) => m.role === 'user' ? (
          <div key={m.id} className="flex justify-end">
            <div className="rounded-full bg-dark-surface-container-high border border-dark-outline px-gutter-lg py-gutter-sm max-w-xs"><p className="font-body text-body-sm text-dark-on-surface">{m.content}</p></div>
          </div>
        ) : (
          <div key={m.id} className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-md">
            <p className="font-body text-body-sm text-dark-on-surface whitespace-pre-line">{m.content}</p>
            {m.slip && <SlipBox slip={m.slip} />}
            {m.cards.length > 0 && <div className="flex flex-col gap-gutter-sm">{m.cards.map((c) => <PickCard key={c.matchId} c={c} />)}</div>}
            <p className="font-body text-body-sm text-dark-on-surface-variant text-pretty">Picks are analytical suggestions, never guarantees.</p>
          </div>
        ))}
        {busy && <div className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg font-label text-label-md text-dark-on-surface-variant flex items-center gap-gutter-sm"><span className="w-3 h-3 rounded-full border-2 border-dark-outline border-t-ai-indigo animate-spin" />Researchingâ€¦</div>}
        {error && <div role="alert" className="rounded-DEFAULT bg-dark-error-container border border-dark-error text-dark-on-error-container px-gutter-lg py-gutter-md font-label text-label-md">{error}</div>}
        <div ref={end} />
      </div>

      <form onSubmit={onSubmit} className={`${inline ? '' : 'sticky bottom-24 lg:bottom-gutter-lg'} flex items-center gap-gutter-sm rounded-full bg-dark-surface-container border border-dark-outline pl-gutter-lg pr-gutter-xs py-1.5 focus-within:border-dark-primary`}>
        <input value={text} onChange={(e) => setText(e.target.value)} disabled={!pro || busy} maxLength={1000}
          aria-label="Ask Premier Predictz AI about any match" placeholder={pro ? 'Ask about any team, match, or pick...' : 'Upgrade to Pro to chat with the AI'}
          className="w-full bg-transparent border-none p-0 font-body text-body-md text-dark-on-surface placeholder:text-dark-on-surface-variant focus:ring-0 disabled:cursor-not-allowed" />
        <button type="submit" disabled={!pro || busy || !text.trim()} aria-label="Send question"
          className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-dark-primary text-dark-on-primary shrink-0 hover:bg-dark-secondary disabled:opacity-50 transition-colors">
          <Icon name="arrow_upward" className="text-title-md" />
        </button>
      </form>
    </div>
  );
}
