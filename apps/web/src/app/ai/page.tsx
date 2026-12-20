'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { AiChat } from '@/components/AiChat';
import { Analyst, Compare, SavedReports } from '@/components/AiReports';
import { AppShell } from '@/components/AppShell';

const TABS = [
  { id: 'chat', label: 'Chat' }, { id: 'analyst', label: 'Match analyst' }, { id: 'compare', label: 'Compare teams' }, { id: 'reports', label: 'My reports' },
] as const;
type Tab = (typeof TABS)[number]['id'];

function Ai() {
  const params = useSearchParams();
  const router = useRouter();
  const tab: Tab = TABS.find((t) => t.id === params.get('tab'))?.id ?? 'chat';
  return (
    <AppShell>
      <header className="px-page-margin lg:px-gutter-xl pt-gutter-xl pb-gutter-md flex flex-col">
        <span className="font-label text-label-sm text-dark-primary">AI Match Assistant</span>
        <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-dark-on-surface tracking-tight">AI Analyst</h1>
      </header>
      <main className="px-page-margin lg:px-gutter-xl lg:max-w-3xl pb-gutter-xl flex flex-col gap-gutter-lg">
        <div role="tablist" aria-label="AI tools" className="flex items-center gap-gutter-lg border-b border-dark-outline-variant pb-gutter-sm overflow-x-auto no-scrollbar">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => router.replace(t.id === 'chat' ? '/ai' : `/ai?tab=${t.id}`, { scroll: false })}
              className={`shrink-0 font-label text-label-lg transition-colors duration-state-change ${tab === t.id ? 'text-dark-primary' : 'text-dark-on-surface-variant hover:text-dark-on-surface'}`}>
              {t.label}
            </button>
          ))}
        </div>
        {tab === 'chat' && <AiChat />}
        {tab === 'analyst' && <Analyst matchId={params.get('match') ?? undefined} />}
        {tab === 'compare' && <Compare />}
        {tab === 'reports' && <SavedReports />}
      </main>
    </AppShell>
  );
}

export default function AiPage() {
  return <Suspense><Ai /></Suspense>;
}
