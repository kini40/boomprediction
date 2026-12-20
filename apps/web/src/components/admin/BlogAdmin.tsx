'use client';
import { useRef, useState } from 'react';
import useSWR from 'swr';
import { api, ApiError, assetUrl, fetcher } from '@/lib/api';
import type { Match, Metric } from '@/lib/types';
import { Button, Empty, ErrorBox, Icon, Spinner } from '@/components/ui';
import { RichTextEditor, type EditorHandle } from './RichTextEditor';

const CATEGORIES = ['Tactical Analysis', 'AI Model Insights', 'Match Preview', 'League Roundup'] as const;
interface Row { id: string; slug: string; title: string; category: string; categoryShort: string; sponsor: string | null; status: 'draft' | 'published'; reads: number; updatedAt: string; readMinutes: number }
interface Full extends Row { bodyHtml: string; coverUrl: string | null; excerpt: string; metrics: Metric[]; relatedMatchIds: string[] }

const FIELD = 'w-full rounded-DEFAULT bg-dark-surface-container-low border border-dark-outline px-gutter-md py-2 font-body text-body-sm text-dark-on-surface focus:border-dark-primary focus:ring-0';
const ago = (iso: string) => {
  const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};
const reads = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n));

interface Draft { id: string | null; title: string; category: string; status: 'draft' | 'published'; coverUrl: string | null; excerpt: string; sponsor: string; metrics: Metric[]; related: string[]; html: string }
const blank = (): Draft => ({ id: null, title: '', category: CATEGORIES[0], status: 'draft', coverUrl: null, excerpt: '', sponsor: '', metrics: [], related: [], html: '<p></p>' });

async function upload(file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  try { return (await api<{ url: string }>('/admin/media', { form })).url; }
  catch (e) { throw new Error(e instanceof ApiError ? e.message : 'Upload failed'); }
}

export function BlogAdmin({ onChanged }: { onChanged: () => void }) {
  const list = useSWR<{ items: Row[] }>('/admin/posts', fetcher);
  const matches = useSWR<{ items: Match[] }>('/admin/matches?limit=60', fetcher);
  const [draft, setDraft] = useState<Draft>(blank());
  const [editorKey, setEditorKey] = useState(0);
  const editor = useRef<EditorHandle>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const set = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));
  const flash = (ok: boolean, text: string) => { setMsg({ ok, text }); if (ok) setTimeout(() => setMsg(null), 3000); };

  async function open(id: string) {
    setMsg(null);
    try {
      const { post } = await api<{ post: Full }>(`/admin/posts/${id}`);
      setDraft({ id: post.id, title: post.title, category: post.category, status: post.status, coverUrl: post.coverUrl, excerpt: post.excerpt, sponsor: post.sponsor ?? '', metrics: post.metrics ?? [], related: post.relatedMatchIds, html: post.bodyHtml });
      setEditorKey((k) => k + 1);
    } catch (e) { flash(false, (e as Error).message); }
  }
  const fresh = () => { setDraft(blank()); setEditorKey((k) => k + 1); setMsg(null); };

  async function save(status: 'draft' | 'published') {
    const html = editor.current?.getHtml() ?? '';
    if (draft.title.trim().length < 3) return flash(false, 'Add a headline (at least 3 characters).');
    if (status === 'published' && editor.current?.isEmpty()) return flash(false, 'A published post needs body text.');
    setBusy(true); setMsg(null);
    const body = {
      title: draft.title.trim(), category: draft.category, status, bodyHtml: html, coverUrl: draft.coverUrl, excerpt: draft.excerpt || undefined, sponsor: draft.sponsor.trim() || null,
      metrics: draft.metrics.filter((m) => m.label.trim() && m.value.trim()), relatedMatchIds: draft.related,
    };
    try {
      const r = draft.id
        ? await api<{ post: Row }>(`/admin/posts/${draft.id}`, { method: 'PUT', body })
        : await api<{ post: Row }>('/admin/posts', { body });
      set({ id: r.post.id, status });
      flash(true, status === 'published' ? 'Published!' : 'Draft saved.');
      await list.mutate(); onChanged();
    } catch (e) { flash(false, e instanceof ApiError ? e.message : 'Could not save.'); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!draft.id || !window.confirm('Delete this post permanently?')) return;
    try { await api(`/admin/posts/${draft.id}`, { method: 'DELETE' }); fresh(); await list.mutate(); onChanged(); }
    catch (e) { flash(false, (e as Error).message); }
  }

  async function onCover(file: File | undefined) {
    if (!file) return;
    setCoverBusy(true);
    try { set({ coverUrl: await upload(file) }); } catch (e) { flash(false, (e as Error).message); } finally { setCoverBusy(false); }
  }

  const unlinked = (matches.data?.items ?? []).filter((m) => !draft.related.includes(m.id));
  const name = (id: string) => { const m = matches.data?.items.find((x) => x.id === id); return m ? `${m.home.name} vs ${m.away.name}` : 'Match'; };

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
      <div className="lg:col-span-5 rounded-lg bg-dark-surface-container border border-dark-outline overflow-hidden flex flex-col">
        <div className="p-gutter-lg border-b border-dark-outline-variant flex items-center justify-between gap-gutter-sm">
          <h2 className="font-headline text-title-md text-dark-on-surface">Blog Posts</h2>
          <Button size="sm" variant="secondary" onClick={fresh}><Icon name="add" className="text-body-md" />New post</Button>
        </div>
        {list.error ? <div className="p-gutter-lg"><ErrorBox message={(list.error as Error).message} onRetry={() => list.mutate()} /></div>
          : !list.data ? <Spinner />
          : list.data.items.length === 0 ? <div className="p-gutter-lg"><Empty icon="article">No posts yet. Write the first one.</Empty></div>
          : (
            <div className="divide-y divide-dark-outline-variant">
              {list.data.items.map((p) => (
                <div key={p.id} className={`p-gutter-lg flex items-start justify-between gap-gutter-md ${draft.id === p.id ? 'bg-dark-surface-container-high' : ''}`}>
                  <div className="flex flex-col gap-gutter-xs min-w-0">
                    <div className="flex items-center gap-gutter-sm">
                      <span className={`rounded-sm px-2 py-0.5 font-label text-label-sm ${p.status === 'published' ? 'bg-dark-success-container text-dark-on-success-container' : 'bg-dark-primary-container text-dark-on-primary-container'}`}>{p.status === 'published' ? 'Published' : 'Draft'}</span>
                      <span className="font-label text-label-sm text-dark-on-surface-variant tabular-nums">{p.status === 'published' ? `${reads(p.reads)} reads` : '—'}</span>
                    </div>
                    <h3 className="font-headline text-label-lg text-dark-on-surface truncate">{p.title}</h3>
                    <span className="font-body text-body-sm text-dark-on-surface-variant">{p.sponsor ? `Sponsored by ${p.sponsor} · ` : ''}{p.category} · Updated {ago(p.updatedAt)}</span>
                  </div>
                  <button type="button" onClick={() => void open(p.id)} className="shrink-0 rounded-full bg-dark-surface-container border border-dark-outline px-gutter-md py-1.5 font-label text-label-sm text-dark-on-surface hover:border-dark-primary transition-colors">Edit</button>
                </div>
              ))}
            </div>
          )}
      </div>

      <div className="lg:col-span-7 rounded-lg bg-dark-surface-container border border-dark-outline p-gutter-xl flex flex-col gap-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <Icon name="wysiwyg" fill className="text-title-md text-dark-primary" />
            <h2 className="font-headline text-title-md text-dark-on-surface">{draft.id ? 'Edit post' : 'Rich Text Blog Editor'}</h2>
          </div>
          {msg && <span role="status" className={`font-label text-label-sm ${msg.ok ? 'text-dark-success' : 'text-dark-error'}`}>{msg.text}</span>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-gutter-md">
          <div className="sm:col-span-6 flex flex-col gap-1"><label htmlFor="post-title" className="font-label text-label-sm text-dark-on-surface-variant">Article Headline</label><input id="post-title" value={draft.title} maxLength={160} onChange={(e) => set({ title: e.target.value })} className={FIELD} /></div>
          <div className="sm:col-span-3 flex flex-col gap-1"><label htmlFor="post-category" className="font-label text-label-sm text-dark-on-surface-variant">Category</label>
            <select id="post-category" value={draft.category} onChange={(e) => set({ category: e.target.value })} className={FIELD}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div className="sm:col-span-3 flex flex-col gap-1"><label htmlFor="post-status" className="font-label text-label-sm text-dark-on-surface-variant">Status</label>
            <select id="post-status" value={draft.status} onChange={(e) => set({ status: e.target.value as 'draft' | 'published' })} className={FIELD}><option value="published">Published</option><option value="draft">Draft</option></select></div>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="post-sponsor" className="font-label text-label-sm text-dark-on-surface-variant">Sponsor (leave empty for an ordinary post)</label>
          <input id="post-sponsor" value={draft.sponsor} maxLength={80} placeholder="Advertiser name, e.g. the bookmaker paying for this post" onChange={(e) => set({ sponsor: e.target.value })} className={FIELD} />
          <span className="font-body text-body-sm text-dark-on-surface-variant">A name here marks the post “Sponsored” everywhere it appears, adds a notice above the text and tags its outside links rel=sponsored.</span>
        </div>

        <div className="flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-dark-on-surface-variant">Cover Image</span>
          <div className="rounded-DEFAULT bg-dark-surface-container-low border border-dashed border-dark-outline p-gutter-md flex flex-col sm:flex-row items-center gap-gutter-md">
            <div className="w-full sm:w-40 h-24 rounded-sm bg-dark-surface-container-high overflow-hidden shrink-0 flex items-center justify-center">
              {draft.coverUrl ? <img src={assetUrl(draft.coverUrl)} alt="Article cover preview" className="w-full h-full object-cover" /> : <Icon name="image" className="text-headline-lg text-dark-on-surface-variant" />}
            </div>
            <div className="flex-1 flex flex-col gap-gutter-xs text-center sm:text-left">
              <span className="font-label text-label-md text-dark-on-surface">Upload a custom cover image</span>
              <span className="font-body text-body-sm text-dark-on-surface-variant">PNG, JPG, WEBP or GIF up to 5MB (16:9 recommended)</span>
              <div className="flex gap-gutter-sm justify-center sm:justify-start">
                <label className="cursor-pointer inline-flex items-center gap-gutter-xs rounded-full bg-dark-surface-container-high border border-dark-outline px-gutter-lg py-2 font-label text-label-sm text-dark-on-surface hover:border-dark-primary">
                  <Icon name="upload" className="text-title-md" />{coverBusy ? 'Uploading…' : 'Upload Cover'}
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" disabled={coverBusy} onChange={(e) => { void onCover(e.target.files?.[0]); e.target.value = ''; }} />
                </label>
                {draft.coverUrl && <button type="button" onClick={() => set({ coverUrl: null })} className="font-label text-label-sm text-dark-on-surface-variant hover:text-dark-on-surface underline">Remove</button>}
              </div>
            </div>
          </div>
        </div>

        <RichTextEditor key={editorKey} ref={editor} initialHtml={draft.html} onUploadImage={upload} onError={(t) => flash(false, t)} />

        <details className="rounded-DEFAULT border border-dark-outline-variant">
          <summary className="cursor-pointer px-gutter-md py-2 font-label text-label-md text-dark-on-surface">Tactical metrics &amp; related AI picks</summary>
          <div className="p-gutter-md flex flex-col gap-gutter-lg border-t border-dark-outline-variant">
            <div className="flex flex-col gap-gutter-sm">
              <span className="font-label text-label-sm text-dark-on-surface-variant">Metric tiles (up to 3 shown above the article)</span>
              {draft.metrics.map((m, i) => (
                <div key={i} className="grid grid-cols-[1fr_6rem_6.5rem_auto] gap-gutter-sm items-center">
                  <input aria-label="Metric label" placeholder="PPDA (Last 5)" value={m.label} maxLength={30} onChange={(e) => set({ metrics: draft.metrics.map((x, n) => (n === i ? { ...x, label: e.target.value } : x)) })} className={FIELD} />
                  <input aria-label="Metric value" placeholder="7.4" value={m.value} maxLength={20} onChange={(e) => set({ metrics: draft.metrics.map((x, n) => (n === i ? { ...x, value: e.target.value } : x)) })} className={FIELD} />
                  <select aria-label="Metric tone" value={m.tone ?? 'default'} onChange={(e) => set({ metrics: draft.metrics.map((x, n) => (n === i ? { ...x, tone: e.target.value as Metric['tone'] } : x)) })} className={FIELD}><option value="default">Neutral</option><option value="primary">Orange</option><option value="success">Green</option></select>
                  <button type="button" aria-label="Remove metric" onClick={() => set({ metrics: draft.metrics.filter((_, n) => n !== i) })} className="p-1 text-dark-on-surface-variant hover:text-dark-error"><Icon name="close" className="text-title-md" /></button>
                </div>
              ))}
              {draft.metrics.length < 3 && <button type="button" onClick={() => set({ metrics: [...draft.metrics, { label: '', value: '', tone: 'default' }] })} className="self-start font-label text-label-sm text-dark-primary hover:underline">+ Add metric</button>}
            </div>
            <div className="flex flex-col gap-gutter-sm">
              <span className="font-label text-label-sm text-dark-on-surface-variant">Related AI match picks (up to 6)</span>
              <div className="flex flex-wrap gap-gutter-xs">
                {draft.related.map((id) => (
                  <span key={id} className="inline-flex items-center gap-1 rounded-full bg-dark-surface-container-high border border-dark-outline px-gutter-md py-1 font-label text-label-sm text-dark-on-surface">
                    {name(id)}<button type="button" aria-label="Remove related match" onClick={() => set({ related: draft.related.filter((x) => x !== id) })} className="text-dark-on-surface-variant hover:text-dark-error"><Icon name="close" className="text-body-sm" /></button>
                  </span>
                ))}
              </div>
              {draft.related.length < 6 && (
                <select aria-label="Add related match" value="" onChange={(e) => e.target.value && set({ related: [...draft.related, e.target.value] })} className={FIELD}>
                  <option value="">Add a match…</option>
                  {unlinked.map((m) => <option key={m.id} value={m.id}>{m.home.name} vs {m.away.name} · {m.league.name}</option>)}
                </select>
              )}
            </div>
          </div>
        </details>

        <div className="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-xs">
          <span className="font-body text-body-sm text-dark-on-surface-variant">Changes publish directly to Home &amp; Desktop Insights</span>
          <div className="flex items-center gap-gutter-sm">
            {draft.id && <Button variant="ghost" onClick={() => void remove()} disabled={busy}>Delete</Button>}
            <Button variant="secondary" onClick={() => void save('draft')} disabled={busy}>Save Draft</Button>
            <Button onClick={() => void save('published')} disabled={busy}>{busy ? 'Saving…' : 'Publish Post'}</Button>
          </div>
        </div>
      </div>
    </section>
  );
}
