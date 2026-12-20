'use client';
import Link from 'next/link';
import { AppShell, PageHeader, useNav } from '@/components/AppShell';
import { Icon } from '@/components/ui';

/** Every section, for small screens where the bar at the bottom has room for only a few. */
export default function MorePage() {
  const { sidebar, unread } = useNav();
  return (
    <AppShell>
      <PageHeader title="Menu" back="/" />
      <main className="px-page-margin lg:px-gutter-xl lg:max-w-xl pb-gutter-xl">
        <ul className="rounded-lg bg-dark-surface-container border border-dark-outline divide-y divide-dark-outline-variant overflow-hidden">
          {sidebar.map((n) => (
            <li key={n.href}>
              <Link href={n.href} className="p-gutter-lg flex items-center gap-gutter-md hover:bg-dark-surface-container-high">
                <Icon name={n.icon} className="text-title-md text-dark-on-surface-variant" />
                <span className="font-body text-body-md text-dark-on-surface flex-1">{n.label}</span>
                {n.href === '/notifications' && unread > 0 && <span className="rounded-full bg-dark-primary text-dark-on-primary px-gutter-sm font-label text-label-sm tabular-nums">{unread}</span>}
                <Icon name="chevron_right" className="text-title-md text-dark-on-surface-variant" />
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </AppShell>
  );
}
