'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import useSWR from 'swr';
import { api, fetcher } from '@/lib/api';
import type { Favourites, Match } from '@/lib/types';
import { useAuth } from './AuthProvider';
import { Icon } from './ui';

export function useFavourites() {
  const { user } = useAuth();
  const { data, mutate } = useSWR<Favourites>(user ? '/me/favourites' : null, fetcher);
  const has = (kind: 'team' | 'league' | 'market' | 'sport', ref: string | number) =>
    !!data && (kind === 'team' ? data.teams.some((t) => t.id === Number(ref)) : kind === 'league' ? data.leagues.some((l) => l.slug === ref)
      : kind === 'market' ? data.markets.includes(String(ref)) : data.sports.includes(String(ref)));
  const toggle = async (kind: 'team' | 'league' | 'market' | 'sport', ref: string | number) => {
    await api(`/me/favourites/${kind}/${encodeURIComponent(ref)}`, { method: has(kind, ref) ? 'DELETE' : 'PUT' });
    await mutate();
  };
  return { data, has, toggle };
}

export function Chip({ on, onClick, label, icon }: { on: boolean; onClick: () => void; label: string; icon?: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`inline-flex items-center gap-1 rounded-full border px-gutter-md py-1 font-label text-label-sm shrink-0 ${on ? 'bg-dark-primary text-dark-on-primary border-dark-primary' : 'bg-dark-surface-container border-dark-outline text-dark-on-surface-variant hover:text-dark-on-surface'}`}>
      {icon && <Icon name={icon} fill={on} className="text-body-sm" />}{label}
    </button>
  );
}

/** Save this match, or follow either team or the competition. Visitors are sent to sign in. */
export function FollowBar({ match: m }: { match: Match }) {
  const { user, ready } = useAuth();
  const router = useRouter();
  const { has, toggle } = useFavourites();
  const saved = useSWR<{ ids: string[] }>(user ? '/me/saved' : null, fetcher);
  const isSaved = !!saved.data?.ids.includes(m.id);

  // Recently viewed, for the dashboard.
  useEffect(() => { if (user) void api(`/me/viewed/${m.id}`, { method: 'POST' }).catch(() => {}); }, [user?.id, m.id]);

  const needAccount = () => router.push(`/auth?next=/matches/${m.id}`);
  const follow = (kind: 'team' | 'league', ref: string | number) => () => (user ? void toggle(kind, ref) : needAccount());
  const save = async () => {
    if (!user) return needAccount();
    await api(`/me/saved/${m.id}`, { method: isSaved ? 'DELETE' : 'PUT' });
    await saved.mutate();
  };
  if (!ready) return null;
  return (
    <div className="flex flex-wrap items-center gap-gutter-sm" role="group" aria-label="Save and follow">
      <Chip on={isSaved} onClick={() => void save()} label={isSaved ? 'Saved' : 'Save match'} icon="bookmark" />
      <Chip on={has('team', m.home.id)} onClick={follow('team', m.home.id)} label={`Follow ${m.home.name}`} icon="star" />
      <Chip on={has('team', m.away.id)} onClick={follow('team', m.away.id)} label={`Follow ${m.away.name}`} icon="star" />
      <Chip on={has('league', m.league.slug)} onClick={follow('league', m.league.slug)} label={`Follow ${m.league.name}`} icon="star" />
    </div>
  );
}
