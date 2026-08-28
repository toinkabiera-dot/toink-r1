//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
/**
 * browser.ts — In-app browser (IAB) detection helpers
 *
 * Facebook Messenger and the Facebook app both embed a custom WebView
 * (FBAN/FBAV) that blocks localStorage, third-party cookies, and some
 * Firebase Auth flows, causing "Page can't be loaded" errors.
 *
 * These utilities detect restricted environments so we can:
 *  • show an "Open in Chrome / Safari" banner
 *  • fall back to in-memory auth persistence
 *  • disable features that require storage access
 */

const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';

/** True when running inside the Facebook / Messenger in-app browser. */
export const isMessengerBrowser =
  /FBAN|FBAV|FB_IAB|FBIOS|FBANDROID|MessengerApp/i.test(ua);

/** True when running inside any Facebook-family surface (includes Instagram). */
export const isFacebookBrowser =
  isMessengerBrowser || /Instagram/i.test(ua);

/** True when running inside any known restricted in-app browser. */
export const isInAppBrowser =
  isFacebookBrowser ||
  /\bwv\b/i.test(ua) || // Android WebView flag
  (/iPhone|iPad/.test(ua) && !/Safari/i.test(ua)); // iOS WebView (no Safari token)

/**
 * Returns true if localStorage is accessible.
 * Some in-app browsers block storage access entirely and throw a
 * SecurityError when you try to read or write localStorage.
 */
export function isLocalStorageAvailable(): boolean {
  try {
    const key = '__r1_ls_test__';
    localStorage.setItem(key, '1');
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/**
 * Build an "open in external browser" URL.
 *
 * On Android we use the Android Intent scheme to launch Chrome directly.
 * On iOS there is no reliable deep-link into Safari from a WebView, so we
 * return null — the banner should tell the user to tap ••• / "Open in browser".
 */
export function getOpenInBrowserUrl(currentUrl?: string): string | null {
  const target = currentUrl ?? window.location.href;
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  if (isIOS) return null; // iOS: no safe universal deep-link to Safari

  // Android: force Chrome via Intent URI
  const encoded = encodeURIComponent(target);
  return `intent://${target.replace(/^https?:\/\//, '')}#Intent;scheme=https;package=com.android.chrome;end`;
}
