'use client';
import { useState } from 'react';
import useSWR from 'swr';
import { fetcher } from '@/lib/api';
import { AppShell } from '@/components/AppShell';
import { BlogAdmin } from '@/components/admin/BlogAdmin';
import { MatchesAdmin } from '@/components/admin/MatchesAdmin';
import { ModelLogs } from '@/components/admin/ModelLogs';
import { TreblesAdmin } from '@/components/admin/TreblesAdmin';
import { UsersAdmin } from '@/components/admin/UsersAdmin';
import { Icon } from '@/components/ui';

interface Kpis {
  publishedPosts: { value: number; delta: number };
  totalReads: { value: number; deltaPct: number | null };
  proSubscribers: { value: number };
  accuracy30d: { value: number | null; picks: number };
}
const TABS = [
  { id: 'blog', label: 'Blog & CMS', icon: 'edit_note' }, { id: 'matches', label: 'Matches & Tips', icon: 'sports_soccer' },
  { id: 'trebles', label: 'Trebles & Doubles', icon: 'stacked_bar_chart' },
  { id: 'users', label: 'Users & Pro', icon: 'group' }, { id: 'model', label: 'AI Model Logs', icon: 'auto_awesome' },
] as const;
type Tab = (typeof TABS)[number]['id'];
const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K` : String(n));

function Kpi({ label, icon, iconCls, value, valueCls = 'text-dark-on-surface', sub, subCls = 'text-dark-on-surface-variant' }: { label: string; icon: string; iconCls: string; value: string; valueCls?: string; sub: string; subCls?: string }) {
  return (
    <div className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-xs">
      <div className="flex items-center justify-between"><span className="font-label text-label-sm text-dark-on-surface-variant">{label}</span><Icon name={icon} className={`text-title-md ${iconCls}`} /></div>
      <span className={`font-display text-headline-lg tabular-nums ${valueCls}`}>{value}</span>
      <span className={`font-label text-label-sm tabular-nums ${subCls}`}>{sub}</span>
    </div>
  );
}

export default function AdminPage() {
  const [tab, setTab] = useState<Tab>('blog');
  const { data: k, mutate } = useSWR<Kpis>('/admin/kpis', fetcher, { refreshInterval: 60_000 });
  const refresh = () => void mutate();
  return (
    <AppShell admin>
      <header className="px-page-margin lg:px-gutter-xl pt-gutter-xl pb-gutter-lg border-b border-dark-outline flex flex-col gap-gutter-lg">
        <div className="flex flex-col">
          <span className="font-label text-label-sm text-dark-on-surface-variant">Content &amp; Predictions Management</span>
          <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-dark-on-surface flex items-center gap-gutter-sm">Premier Predictz Admin Console<span className="rounded-sm bg-dark-primary-container text-dark-on-primary-container px-2 py-0.5 font-label text-label-sm">ADMIN</span></h1>
        </div>
        <div role="tablist" aria-label="Admin sections" className="flex gap-gutter-sm overflow-x-auto no-scrollbar">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
              className={`shrink-0 inline-flex items-center gap-gutter-sm rounded-full px-gutter-lg py-2 font-label text-label-md transition-colors duration-state-change ${tab === t.id ? 'bg-dark-primary text-dark-on-primary' : 'bg-dark-surface-container text-dark-on-surface-variant border border-dark-outline hover:text-dark-on-surface'}`}>
              <Icon name={t.icon} fill={tab === t.id} className="text-body-md" />{t.label}
            </button>
          ))}
        </div>
      </header>
      <main className="px-page-margin lg:px-gutter-xl py-gutter-xl flex flex-col gap-gutter-xl">
        <section aria-label="Key metrics" className="grid grid-cols-2 xl:grid-cols-4 gap-gutter-md">
          <Kpi label="Published Posts" icon="article" iconCls="text-dark-primary" value={k ? String(k.publishedPosts.value) : '—'} sub={k ? `+${k.publishedPosts.delta} this week` : ' '} subCls="text-dark-success" />
          <Kpi label="Total Reads" icon="visibility" iconCls="text-dark-secondary" value={k ? compact(k.totalReads.value) : '—'} sub={k ? (k.totalReads.deltaPct == null ? 'No prior month to compare' : `${k.totalReads.deltaPct >= 0 ? '+' : ''}${k.totalReads.deltaPct}% vs last mo`) : ' '} subCls={k && (k.totalReads.deltaPct ?? 0) < 0 ? 'text-dark-error' : 'text-dark-success'} />
          <Kpi label="Pro Subscribers" icon="workspace_premium" iconCls="text-dark-primary" value={k ? String(k.proSubscribers.value) : '—'} sub=" " />
          <Kpi label="30-Day AI Accuracy" icon="verified" iconCls="text-dark-success" value={k?.accuracy30d.value != null ? `${k.accuracy30d.value}%` : '—'} valueCls="text-dark-success" sub={k ? `Across ${k.accuracy30d.picks} picks` : ' '} />
        </section>
        {tab === 'blog' && <BlogAdmin onChanged={refresh} />}
        {tab === 'matches' && <MatchesAdmin onChanged={refresh} />}
        {tab === 'trebles' && <TreblesAdmin />}
        {tab === 'users' && <UsersAdmin onChanged={refresh} />}
        {tab === 'model' && <ModelLogs />}
      </main>
    </AppShell>
  );
}
