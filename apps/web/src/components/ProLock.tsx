'use client';
import { useAuth } from './AuthProvider';
import { Icon, LinkButton } from './ui';

/** Stands where a Pro feature would be for anyone without a plan, and says what it would show. */
export function ProLock({ title, points, returnTo }: { title: string; points: string[]; returnTo: string }) {
  const { user, ready } = useAuth();
  return (
    <section aria-label={`${title}, Pro feature`} className="rounded-lg bg-dark-surface-container border border-dark-primary p-gutter-lg flex flex-col gap-gutter-md">
      <div className="flex items-center gap-gutter-sm">
        <Icon name="workspace_premium" className="text-title-md text-dark-primary" />
        <h2 className="font-headline text-title-md text-dark-on-surface">{title}</h2>
        <span className="ml-auto rounded-sm bg-dark-primary text-dark-on-primary px-1.5 py-0.5 font-label text-label-sm">PRO</span>
      </div>
      <ul className="flex flex-col gap-gutter-xs">
        {points.map((p) => (
          <li key={p} className="flex items-start gap-gutter-sm font-body text-body-sm text-dark-on-surface-variant">
            <Icon name="lock" className="text-body-md text-dark-primary" />{p}
          </li>
        ))}
      </ul>
      {ready && (
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <LinkButton href="/plans" size="sm">See Pro plans</LinkButton>
          {!user && <LinkButton href={`/auth?next=${encodeURIComponent(returnTo)}`} variant="secondary" size="sm">Log in</LinkButton>}
        </div>
      )}
    </section>
  );
}
