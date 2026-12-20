/** Win rate by market and by competition, from the settled tips of the last 90 days. A plain server component: it is part of the page text. */
export interface BreakdownRow { label: string; n: number; won: number }
export interface Breakdown { days: number; settled: number; won: number; markets: BreakdownRow[]; leagues: BreakdownRow[] }

/** Below this many settled tips a percentage says very little, so it is not shown as a rate. */
const MIN_SAMPLE = 10;
const pct = (r: BreakdownRow) => Math.round((r.won / r.n) * 1000) / 10;

function Table({ title, rows, first }: { title: string; rows: BreakdownRow[]; first: string }) {
  return (
    <div className="overflow-x-auto rounded-lg bg-dark-surface-container border border-dark-outline">
      <table className="w-full font-body text-body-md text-dark-on-surface-variant">
        <caption className="sr-only">{title}</caption>
        <thead><tr className="text-left font-label text-label-sm text-dark-on-surface border-b border-dark-outline">
          <th scope="col" className="px-gutter-lg py-2">{first}</th>
          <th scope="col" className="px-gutter-sm py-2 text-right">Tips</th>
          <th scope="col" className="px-gutter-sm py-2 text-right">Won</th>
          <th scope="col" className="px-gutter-lg py-2 text-right">Win rate</th>
        </tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-b border-dark-outline-variant last:border-0">
              <td className="px-gutter-lg py-1.5 text-dark-on-surface">{r.label}</td>
              <td className="px-gutter-sm py-1.5 text-right tabular-nums">{r.n}</td>
              <td className="px-gutter-sm py-1.5 text-right tabular-nums">{r.won}</td>
              <td className="px-gutter-lg py-1.5 text-right tabular-nums">
                {r.n >= MIN_SAMPLE ? <span className="text-dark-success">{pct(r)}%</span> : <span title={`Fewer than ${MIN_SAMPLE} settled tips`}>too few yet</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TrackBreakdown({ data }: { data: Breakdown | null }) {
  if (!data || data.settled === 0) return null;
  return (
    <section aria-labelledby="track-breakdown" className="flex flex-col gap-gutter-md">
      <h2 id="track-breakdown" className="font-headline text-title-md text-dark-on-surface">Win rate by market and competition</h2>
      <p className="font-body text-body-sm text-dark-on-surface-variant text-pretty">
        The last {data.days} days: {data.settled} settled tips, {data.won} won. Each tip is counted under the market it was published for, and only tips
        published before kickoff count. A rate is shown once a row has at least {MIN_SAMPLE} settled tips, because a handful of results says little.
      </p>
      <h3 className="font-headline text-label-lg text-dark-on-surface">By market</h3>
      <Table title="Win rate by market" rows={data.markets} first="Market" />
      {data.leagues.length > 0 && (
        <>
          <h3 className="font-headline text-label-lg text-dark-on-surface">By competition</h3>
          <Table title="Win rate by competition" rows={data.leagues} first="Competition" />
        </>
      )}
    </section>
  );
}
