import { ImageResponse } from 'next/og';
import { publicGet } from './publicApi';
import { refFromSlug } from './matchPath';
import { SITE } from './site';
import type { Match } from './types';

/** The picture shown when a match page is shared (WhatsApp, X, Telegram, Facebook): 1200x630, built from the match's own data. */
export const CARD_SIZE = { width: 1200, height: 630 };

const BG = '#0B0B0D', PANEL = '#18181B', RED_BRAND = '#E10600', WHITE = '#FFFFFF', MUTED = '#A3A3A8', GREEN = '#4ADE80', RED = '#F87171';

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';

export async function matchCard(slug: string) {
  const ref = refFromSlug(slug);
  const m = ref ? (await publicGet<{ match: Match }>(`/matches/ref/${ref}`))?.match ?? null : null;
  const headers = { 'Cache-Control': 'public, max-age=3600, s-maxage=86400' };
  const played = !!m && m.status === 'ended' && m.homeScore != null && m.awayScore != null;
  const tip = m?.tip ?? null;
  const verdict = tip && tip.outcome !== 'pending' ? (tip.outcome === 'won' ? 'Tip won' : 'Tip lost') : null;

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: BG, padding: 64, color: WHITE }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', fontSize: 40, fontWeight: 700 }}>
            <span>PREMIER&nbsp;</span><span style={{ color: RED_BRAND }}>PREDICTZ</span>
          </div>
          <div style={{ display: 'flex', fontSize: 28, color: MUTED }}>{m ? m.league.name : 'Football predictions'}</div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', fontSize: m && (m.home.name.length + m.away.name.length > 34) ? 60 : 76, fontWeight: 700, lineHeight: 1.1, flexWrap: 'wrap' }}>
            {m ? `${m.home.name} vs ${m.away.name}` : 'Football Predictions & Betting Tips'}
          </div>
          {m && (
            <div style={{ display: 'flex', fontSize: 32, color: MUTED }}>
              {played ? `Full time ${m.homeScore} - ${m.awayScore}` : when(m.kickoffAt)}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          {tip ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 20, background: PANEL, border: `2px solid ${RED_BRAND}`, borderRadius: 20, padding: '20px 32px' }}>
              <div style={{ display: 'flex', fontSize: 28, color: MUTED }}>{played ? 'Our tip' : 'Our tip'}</div>
              <div style={{ display: 'flex', fontSize: 44, fontWeight: 700 }}>{tip.label}</div>
              <div style={{ display: 'flex', fontSize: 44, fontWeight: 700, color: verdict ? (tip.outcome === 'won' ? GREEN : RED) : RED_BRAND }}>
                {verdict ?? `${tip.confidence}%`}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', fontSize: 32, color: MUTED }}>Form, head-to-head and the model&apos;s chances</div>
          )}
          <div style={{ display: 'flex', fontSize: 30, color: MUTED }}>{SITE.url.replace(/^https?:\/\//, '')}</div>
        </div>
      </div>
    ),
    { ...CARD_SIZE, headers },
  );
}
