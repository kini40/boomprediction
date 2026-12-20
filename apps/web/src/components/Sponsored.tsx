import Link from 'next/link';
import { Icon } from './ui';

/** Small "Sponsored" tag for a card in a list of articles. */
export function SponsoredTag() {
  return (
    <span className="rounded-sm border border-dark-outline bg-dark-surface-container-high px-2 py-0.5 font-label text-label-sm text-dark-on-surface">
      Sponsored
    </span>
  );
}

/** Shown at the top of a paid article, before any of its text: who paid, and that the tips are not for sale. */
export function SponsoredNotice({ sponsor }: { sponsor: string }) {
  return (
    <aside role="note" aria-label="Sponsored content" className="rounded-DEFAULT border border-dark-outline bg-dark-surface-container-low p-gutter-md flex items-start gap-gutter-md">
      <Icon name="campaign" fill className="text-title-md text-dark-primary shrink-0 mt-0.5" />
      <div className="flex flex-col gap-gutter-xs">
        <p className="font-headline text-label-lg text-dark-on-surface">Sponsored post · paid for by {sponsor}</p>
        <p className="font-body text-body-sm text-dark-on-surface-variant text-pretty">
          This article is advertising. Our predictions, confidence ratings and <Link href="/history" className="text-dark-primary hover:underline">track record</Link> are
          never changed for an advertiser. You must be 18 or over; gambling can be addictive, so see <Link href="/responsible-gambling" className="text-dark-primary hover:underline">Responsible Gambling</Link>.
        </p>
      </div>
    </aside>
  );
}
