'use client';
import { useParams } from 'next/navigation';
import useSWR from 'swr';
import { fetcher } from '@/lib/api';
import type { Report } from '@/lib/types';
import { AppShell, PageHeader } from '@/components/AppShell';
import { ReportView } from '@/components/ReportView';
import { Empty, LinkButton, Spinner } from '@/components/ui';

/** A report someone shared by link. No account needed. */
export default function SharedReportPage() {
  const { token } = useParams<{ token: string }>();
  const { data, error } = useSWR<{ report: Pick<Report, 'kind' | 'title' | 'createdAt' | 'content'> }>(`/shared/reports/${token}`, fetcher, { shouldRetryOnError: false });
  return (
    <AppShell>
      <PageHeader title="Shared report" back="/" />
      <main className="px-page-margin lg:px-gutter-xl lg:max-w-3xl pb-gutter-xl flex flex-col gap-gutter-lg">
        {error ? <Empty icon="link_off">{error.message}</Empty> : !data ? <Spinner label="Loading report" /> : (
          <>
            <ReportView {...data.report} />
            <div className="flex justify-center"><LinkButton href="/">See today&apos;s predictions</LinkButton></div>
          </>
        )}
      </main>
    </AppShell>
  );
}
