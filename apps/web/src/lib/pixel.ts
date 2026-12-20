/**
 * Meta (Facebook) Pixel. Off when NEXT_PUBLIC_META_PIXEL_ID is empty, as in local development. Only event names, amounts
 * and currencies are sent from our code: never an email address, name, phone number or account id.
 */
export const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID ?? '';

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

/** Does nothing when the Pixel is off or was not loaded on this page load. */
export function trackPixel(event: 'PageView' | 'CompleteRegistration' | 'InitiateCheckout' | 'Purchase', data?: { value: number; currency: string }) {
  if (typeof window === 'undefined' || !window.fbq) return;
  if (data) window.fbq('track', event, data);
  else window.fbq('track', event);
}

/** Records a Pro payment once, even if the buyer opens the same return link from Paystack again. */
export function trackPurchase(reference: string, payment: { value: number; currency: string }) {
  const key = `pp_purchase_${reference}`;
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
  } catch { /* storage blocked: the reference has already left the address bar, so a reload will not repeat this */ }
  trackPixel('Purchase', payment);
}

/**
 * Meta's standard base code, plus a few changes:
 *  - nothing loads on a password reset link, because the Pixel sends the page address and that one holds a secret token;
 *  - disablePushState, so route changes are counted once, by MetaPixelRouteViews, not a second time by the Pixel itself;
 *    allowDuplicatePageViews, without which the Pixel silently drops every PageView after the first one;
 *  - autoConfig off, so the Pixel does not collect button text and page details on its own.
 */
export const pixelBaseCode = (id: string) => `if(!/[?&]reset=/.test(location.search)){
!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq.disablePushState=true;
fbq.allowDuplicatePageViews=true;
fbq('set','autoConfig',false,'${id}');
fbq('init', '${id}');
fbq('track', 'PageView');
}`;
