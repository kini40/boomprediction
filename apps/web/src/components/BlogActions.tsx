'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import useSWR from 'swr';
import { api, fetcher } from '@/lib/api';
import type { PostDetail } from '@/lib/types';
import { useAuth } from './AuthProvider';
import { Icon } from './ui';

/**
 * The parts of an article that belong to the signed-in reader. The article itself is built on the server and is the same for
 * everyone; whether it is bookmarked, and the read count, need the person's account, so they are handled here in the browser.
 */
export function BookmarkButton({ slug }: { slug: string }) {
  const { user } = useAuth();
  const router = useRouter();
  const { data } = useSWR<{ post: PostDetail }>(user ? `/posts/${slug}` : null, fetcher);
  const [saved, setSaved] = useState(false);
  useEffect(() => { if (data) setSaved(data.post.bookmarked); }, [data]);
  useEffect(() => { if (user) void api(`/posts/${slug}/read`, { method: 'POST', body: {} }).catch(() => {}); }, [user?.id, slug]);

  async function toggle() {
    if (!user) { router.push(`/auth?next=/blog/${slug}`); return; }
    const next = !saved;
    setSaved(next);
    try { await api(`/posts/${slug}/bookmark`, { method: next ? 'PUT' : 'DELETE', body: next ? {} : undefined }); }
    catch { setSaved(!next); }
  }

  return (
    <button type="button" onClick={() => void toggle()} aria-pressed={saved} aria-label={saved ? 'Remove bookmark' : 'Bookmark article'}
      className="inline-flex items-center gap-gutter-xs rounded-full bg-dark-surface-container border border-dark-outline px-gutter-md lg:px-gutter-lg py-2 font-label text-label-sm text-dark-on-surface hover:border-dark-primary transition-colors">
      <Icon name="bookmark" fill={saved} className="text-title-md text-dark-primary" /><span className="hidden lg:inline">{saved ? 'Saved' : 'Save Article'}</span>
    </button>
  );
}
