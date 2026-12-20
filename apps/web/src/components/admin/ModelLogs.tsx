'use client';
import useSWR from 'swr';
import { fetcher } from '@/lib/api';
import { ErrorBox, Icon, Spinner } from '@/components/ui';

interface Stats { version: string; assistantMode: 'claude' | 'rules'; assistantModel: string | null; settledPicks: number; accuracy: number | null; brierScore: number | null; byMarket: { market: string; picks: number; accuracy: number }[] }

export function ModelLogs() {
  const { data, error, mutate } = useSWR<Stats>('/admin/model-stats', fetcher);
  if (error) return <ErrorBox message={(error as Error).message} onRetry={() => mutate()} />;
  if (!data) return <Spinner />;
  const tile = (label: string, value: string, hint?: string) => (
    <div className="rounded-DEFAULT bg-dark-surface-container-low border border-dark-outline p-gutter-lg flex flex-col gap-gutter-xs">
      <span className="font-label text-label-sm text-dark-on-surface-variant">{label}</span><span className="font-display text-headline-lg text-dark-on-surface tabular-nums">{value}</span>
      {hint && <span className="font-body text-body-sm text-dark-on-surface-variant">{hint}</span>}
    </div>
  );
  return (
    <section className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-xl flex flex-col gap-gutter-lg">
      <div className="flex items-center gap-gutter-sm"><Icon name="auto_awesome" fill className="text-title-md text-dark-primary" /><h2 className="font-headline text-title-md text-dark-on-surface">AI Model Logs</h2></div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        {tile('Prediction model', data.version)}
        {tile('Assistant engine', data.assistantMode === 'claude' ? 'Claude' : 'Rule-based', data.assistantMode === 'claude' ? data.assistantModel ?? '' : 'No ANTHROPIC_API_KEY set; answers come from stored picks')}
        {tile('Settled picks', String(data.settledPicks))}
        {tile('Brier score', data.brierScore?.toFixed(3) ?? '—', 'Lower is better calibrated')}
      </div>
      <div className="rounded-DEFAULT border border-dark-outline overflow-hidden">
        <table className="w-full text-left border-collapse tabular-nums">
          <thead><tr className="border-b border-dark-outline-variant text-dark-on-surface-variant font-label text-label-sm"><th className="py-2.5 pl-gutter-lg font-medium">Market</th><th className="py-2.5 px-2 font-medium text-right">Picks</th><th className="py-2.5 pl-2 pr-gutter-lg font-medium text-right">Hit rate</th></tr></thead>
          <tbody className="divide-y divide-dark-outline-variant font-body text-body-sm text-dark-on-surface">
            {data.byMarket.length === 0 && <tr><td colSpan={3} className="py-gutter-lg pl-gutter-lg text-dark-on-surface-variant">No settled picks yet.</td></tr>}
            {data.byMarket.map((r) => <tr key={r.market}><td className="py-2.5 pl-gutter-lg">{r.market.replace(/_/g, ' ')}</td><td className="py-2.5 px-2 text-right text-dark-on-surface-variant">{r.picks}</td><td className="py-2.5 pl-2 pr-gutter-lg text-right font-semibold">{r.accuracy}%</td></tr>)}
          </tbody>
        </table>
      </div>
    </section>
  );
}
