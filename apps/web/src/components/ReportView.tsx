'use client';
import type { ReportContent } from '@/lib/types';
import { Icon } from './ui';

/** A report as stored: each section says whether it holds model estimates or recorded facts. */
export function ReportView({ title, createdAt, content }: { title: string; createdAt: string; content: ReportContent }) {
  return (
    <article className="rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-lg flex flex-col gap-gutter-lg">
      <header className="flex flex-col gap-gutter-xs">
        <h2 className="font-headline text-title-md text-dark-on-surface">{title}</h2>
        <p className="font-label text-label-sm text-dark-on-surface-variant">
          Made {new Date(createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}. Figures are as they stood then.
        </p>
      </header>

      <section aria-label="Assessment" className="rounded-DEFAULT bg-dark-surface-container-low border border-dark-outline p-gutter-md flex flex-col gap-gutter-xs">
        <h3 className="flex items-center gap-gutter-xs font-label text-label-md text-dark-on-surface">
          <Icon name={content.assessmentSource === 'claude' ? 'auto_awesome' : 'calculate'} className="text-body-md text-dark-primary" />
          {content.assessmentSource === 'claude' ? 'AI assessment' : 'Summary from the figures'}
        </h3>
        <p className="font-body text-body-sm text-dark-on-surface whitespace-pre-line text-pretty">{content.assessment}</p>
      </section>

      {content.sections.map((s) => (
        <section key={s.heading} aria-label={s.heading} className="flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between gap-gutter-sm">
            <h3 className="font-label text-label-md text-dark-on-surface">{s.heading}</h3>
            <span className={`rounded-sm px-1.5 py-0.5 font-label text-label-sm ${s.kind === 'estimate' ? 'bg-dark-primary-container text-dark-on-primary-container' : 'bg-dark-surface-container-high text-dark-on-surface-variant'}`}>
              {s.kind === 'estimate' ? 'Model estimate' : 'Recorded data'}
            </span>
          </div>
          <ul className="flex flex-col gap-gutter-xs">
            {s.lines.map((l) => <li key={l} className="font-body text-body-sm text-dark-on-surface-variant text-pretty">{l}</li>)}
          </ul>
        </section>
      ))}

      {content.missing.length > 0 && (
        <section aria-label="Not available" className="flex flex-col gap-gutter-xs border-t border-dark-outline-variant pt-gutter-md">
          <h3 className="font-label text-label-md text-dark-on-surface">What this report could not check</h3>
          <ul className="flex flex-col gap-gutter-xs">
            {content.missing.map((l) => <li key={l} className="flex items-start gap-gutter-sm font-body text-body-sm text-dark-on-surface-variant"><Icon name="help" className="text-body-md" />{l}</li>)}
          </ul>
        </section>
      )}

      <p className="font-label text-label-sm text-dark-on-surface-variant">Estimates are not guarantees, and nothing here is betting or financial advice.</p>
    </article>
  );
}
