'use client';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Icon } from '@/components/ui';

export interface EditorHandle { getHtml(): string; setHtml(html: string): void; isEmpty(): boolean }
interface Props { initialHtml: string; onUploadImage(file: File): Promise<string>; onError(msg: string): void; onDirty?(): void }

const TB = 'rounded-sm text-dark-on-surface hover:bg-dark-surface-container transition-colors';
const SAFE_URL = /^(https?:\/\/|mailto:|\/)/i;

/**
 * contentEditable-based editor (as in the design): headings, bold/italic/underline, lists, blockquote,
 * inline links and inline image upload through the backend media endpoint. The server re-sanitizes
 * the HTML on save, so this is purely an authoring convenience.
 */
export const RichTextEditor = forwardRef<EditorHandle, Props>(function RichTextEditor({ initialHtml, onUploadImage, onError, onDirty }, ref) {
  const area = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const saved = useRef<Range | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (area.current) area.current.innerHTML = initialHtml;
    document.execCommand('defaultParagraphSeparator', false, 'p'); // Enter creates <p>, not <div>
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useImperativeHandle(ref, () => ({
    getHtml: () => area.current?.innerHTML ?? '',
    setHtml: (h) => { if (area.current) area.current.innerHTML = h; },
    isEmpty: () => !(area.current?.textContent ?? '').trim() && !area.current?.querySelector('img'),
  }));

  const focus = () => area.current?.focus();
  const cmd = (c: string, v?: string) => { focus(); document.execCommand(c, false, v); onDirty?.(); };
  const block = (tag: string) => {
    focus();
    const cur = (document.queryCommandValue('formatBlock') || '').toString().toLowerCase().replace(/[<>]/g, '');
    document.execCommand('formatBlock', false, cur === tag.toLowerCase() ? 'P' : tag);
    onDirty?.();
  };
  const remember = () => {
    const s = window.getSelection();
    saved.current = s && s.rangeCount && area.current?.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null;
  };
  const restore = () => {
    focus();
    if (saved.current) { const s = window.getSelection(); s?.removeAllRanges(); s?.addRange(saved.current); }
  };

  const applyLink = () => {
    const u = url.trim();
    if (!SAFE_URL.test(u)) { onError('Enter a link that starts with https://, http://, mailto: or /'); return; }
    restore();
    if (window.getSelection()?.isCollapsed) document.execCommand('insertHTML', false, `<a href="${u.replace(/"/g, '%22')}">${u.replace(/[<>&]/g, '')}</a>`);
    else document.execCommand('createLink', false, u);
    setLinkOpen(false); setUrl(''); onDirty?.();
  };
  const unlink = () => { restore(); document.execCommand('unlink'); setLinkOpen(false); onDirty?.(); };

  async function onFile(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    try {
      const src = await onUploadImage(file);
      restore();
      document.execCommand('insertHTML', false, `<figure><img src="${src}" alt=""><figcaption>Caption</figcaption></figure><p><br></p>`);
      onDirty?.();
    } catch (e) { onError((e as Error).message); }
    finally { setUploading(false); if (fileInput.current) fileInput.current.value = ''; }
  }

  const keep = (e: React.MouseEvent) => e.preventDefault(); // don't steal the text selection from the editor
  return (
    <div className="flex flex-col rounded-DEFAULT border border-dark-outline bg-dark-surface-container-low overflow-hidden">
      <div role="toolbar" aria-label="Rich text formatting" onMouseDown={keep} className="px-gutter-md py-2 border-b border-dark-outline flex flex-wrap items-center gap-1 bg-dark-surface-container-high">
        <button type="button" aria-label="Bold" onClick={() => cmd('bold')} className={`${TB} px-2 py-1.5 font-headline text-label-md`}>B</button>
        <button type="button" aria-label="Italic" onClick={() => cmd('italic')} className={`${TB} px-2 py-1.5 italic font-body text-label-md`}>I</button>
        <button type="button" aria-label="Underline" onClick={() => cmd('underline')} className={`${TB} px-2 py-1.5 underline font-body text-label-md`}>U</button>
        <span className="w-px h-5 bg-dark-outline mx-1" />
        <button type="button" aria-label="Heading 2" onClick={() => block('H2')} className={`${TB} px-2 py-1.5 font-headline text-label-sm`}>H2</button>
        <button type="button" aria-label="Heading 3" onClick={() => block('H3')} className={`${TB} px-2 py-1.5 font-headline text-label-sm`}>H3</button>
        <span className="w-px h-5 bg-dark-outline mx-1" />
        <button type="button" aria-label="Bullet list" onClick={() => cmd('insertUnorderedList')} className={`${TB} p-1.5`}><Icon name="format_list_bulleted" className="text-title-md" /></button>
        <button type="button" aria-label="Numbered list" onClick={() => cmd('insertOrderedList')} className={`${TB} p-1.5`}><Icon name="format_list_numbered" className="text-title-md" /></button>
        <button type="button" aria-label="Blockquote" onClick={() => block('BLOCKQUOTE')} className={`${TB} p-1.5`}><Icon name="format_quote" className="text-title-md" /></button>
        <button type="button" aria-label="Insert inline link" aria-expanded={linkOpen} onClick={() => { remember(); setLinkOpen((o) => !o); }} className={`${TB} p-1.5`}><Icon name="link" className="text-title-md" /></button>
        <span className="w-px h-5 bg-dark-outline mx-1" />
        <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" aria-label="Inline image file" onChange={(e) => void onFile(e.target.files?.[0])} />
        <button type="button" disabled={uploading} onClick={() => { remember(); fileInput.current?.click(); }}
          className="inline-flex items-center gap-1 px-gutter-md py-1.5 rounded-sm bg-dark-primary-container text-dark-on-primary-container font-label text-label-sm hover:opacity-90 disabled:opacity-50">
          <Icon name="add_photo_alternate" className="text-body-md" /><span>{uploading ? 'Uploading…' : 'Insert Image'}</span>
        </button>
      </div>
      {linkOpen && (
        <div className="px-gutter-md py-2 border-b border-dark-outline bg-dark-surface-container flex flex-wrap items-center gap-gutter-sm">
          <Icon name="link" className="text-body-md text-dark-primary" />
          <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyLink(); } }} placeholder="https://example.com/match-center" aria-label="Link URL"
            className="flex-1 min-w-44 rounded-sm bg-dark-surface-container-low border border-dark-outline px-gutter-md py-1 font-body text-body-sm text-dark-on-surface focus:border-dark-primary focus:ring-0" />
          <button type="button" onClick={applyLink} className="rounded-full bg-dark-primary text-dark-on-primary px-gutter-md py-1 font-label text-label-sm">Apply Link</button>
          <button type="button" onClick={unlink} className="rounded-full bg-dark-surface-container-high border border-dark-outline px-gutter-md py-1 font-label text-label-sm text-dark-on-surface">Unlink</button>
          <button type="button" aria-label="Close link bar" onClick={() => setLinkOpen(false)} className="p-1 text-dark-on-surface-variant hover:text-dark-on-surface"><Icon name="close" className="text-body-md" /></button>
        </div>
      )}
      <div ref={area} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Article body" onInput={onDirty}
        className="prose-premierpredictz min-h-64 max-h-[32rem] overflow-y-auto p-gutter-lg focus:outline-none" />
    </div>
  );
});
