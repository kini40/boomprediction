'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { trackPixel } from '@/lib/pixel';

/** Sends PageView when the site changes page without a full reload. The first page is counted by the base code in <head>. */
export function MetaPixelRouteViews() {
  const pathname = usePathname();
  const last = useRef(pathname);
  useEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    trackPixel('PageView');
  }, [pathname]);
  return null;
}
