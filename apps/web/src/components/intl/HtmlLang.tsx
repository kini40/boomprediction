'use client';
import { useEffect } from 'react';

/**
 * The site has one root layout, which writes lang="en". On a translated page this sets the page's own language once it loads, so
 * screen readers and the browser's translate prompt get it right. Search engines read the language from the text and the hreflang links.
 */
export function HtmlLang({ lang }: { lang: string }) {
  useEffect(() => {
    const html = document.documentElement, before = html.lang;
    html.lang = lang;
    return () => { html.lang = before; };
  }, [lang]);
  return null;
}
