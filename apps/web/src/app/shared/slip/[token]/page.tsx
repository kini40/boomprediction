'use client';
import { useParams } from 'next/navigation';
import useSWR from 'swr';
import { fetcher } from '@/lib/api';
import type { SharedSlip } from '@/lib/types';
import { AppShell, PageHeader } from '@/components/AppShell';
import { Figures, Selection, StatusChip } from '@/components/SlipParts';
import { Empty, fmtDate, LinkButton, Spinner } from '@/components/ui';

/** A slip someone shared by link. No account needed. */
export default function SharedSlipPage() {
  const { token } = useParams<{ token: string }>();
  const { data, error } = useSWR<{ slip: SharedSlip }>(`/shared/slips/${token}`, fetcher, { shouldRetryOnError: false });
  const s = data?.slip;
  return (
    <AppShell>
      <PageHeader title="Shared slip" back="/" />
      <main className="px-page-margin lg:px-gutter-xl lg:max-w-2xl pb-gutter-xl flex flex-col gap-gutter-lg">
        {error ? <Empty icon="link_off">{error.message}</Empty> : !s ? <Spinner label="Loading slip" /> : (
          <>
            <article className="rounded-lg bg-dark-surface-container border border-dark-outline">
              <header className="p-gutter-lg flex items-center justify-between gap-gutter-md border-b border-dark-outline-variant">
                <div><h2 className="font-label text-label-lg text-dark-on-surface">{s.name}</h2><p className="font-body text-body-sm text-dark-on-surface-variant">Saved {fmtDate(s.createdAt)}</p></div>
                <StatusChip status={s.status} />
              </header>
              <ul className="divide-y divide-dark-outline-variant">{s.selections.map((x, i) => <Selection key={i} s={x} showOutcome />)}</ul>
              <div className="p-gutter-lg border-t border-dark-outline-variant"><Figures q={{ ...s, returns: null }} /></div>
            </article>
            <p className="font-label text-label-sm text-dark-on-surface-variant">An analysis record, not a bet or a tip to place one. Estimates are not guarantees.</p>
            <div className="flex justify-center"><LinkButton href="/slip">Build your own slip</LinkButton></div>
          </>
        )}
      </main>
    </AppShell>
  );
}
