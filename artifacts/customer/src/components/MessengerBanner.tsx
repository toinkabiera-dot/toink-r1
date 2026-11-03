//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
/**
 * MessengerBanner.tsx
 *
 * Shown when the app detects it is running inside Facebook Messenger
 * (or the Facebook app's in-app browser). These browsers block
 * localStorage, some Firebase flows, and can show "Page can't be loaded".
 *
 * The banner prompts the user to open the page in their real browser
 * so they get the full PWA experience.
 */

import { useState } from 'react';
import { X, ExternalLink, Copy, Check } from 'lucide-react';
import { isMessengerBrowser, isFacebookBrowser, getOpenInBrowserUrl } from '@/lib/browser';

export default function MessengerBanner() {
  const [dismissed, setDismissed] = useState(false);
  const [copied, setCopied]       = useState(false);

  // Only render inside Messenger / Facebook browser
  if (!isMessengerBrowser && !isFacebookBrowser) return null;
  if (dismissed) return null;

  const pageUrl     = window.location.href;
  const intentUrl   = getOpenInBrowserUrl(pageUrl); // null on iOS
  const isIOS       = /iPhone|iPad|iPod/i.test(navigator.userAgent);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(pageUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // clipboard API not available — silent fail, user can copy manually
    }
  }

  return (
    <div
      role="alert"
      className="relative mx-3 mt-3 mb-1 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 shadow-md text-amber-900"
      style={{ fontSize: 13, lineHeight: '1.45' }}
    >
      {/* Dismiss button */}
      <button
        onClick={() => setDismissed(true)}
        aria-label="Dismiss"
        className="absolute top-2 right-2 p-1 rounded-full hover:bg-amber-200 transition-colors text-amber-700"
      >
        <X size={14} />
      </button>

      <p className="font-semibold mb-1 pr-5">
        ⚠️ For the best experience, open in your browser
      </p>
      <p className="text-amber-800 mb-3" style={{ fontSize: 12 }}>
        Facebook Messenger's built-in browser blocks some features of this
        app (login, QR codes, offline support). Tap below to continue in
        Chrome or Safari.
      </p>

      <div className="flex flex-col gap-2">
        {/* Android: open in Chrome via Intent URI */}
        {!isIOS && intentUrl && (
          <a
            href={intentUrl}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-semibold px-4 py-2 transition-colors"
            style={{ fontSize: 13 }}
          >
            <ExternalLink size={14} />
            Open in Chrome
          </a>
        )}

        {/* iOS / fallback: copy link + manual instruction */}
        {(isIOS || !intentUrl) && (
          <>
            <p className="text-amber-800" style={{ fontSize: 12 }}>
              {isIOS
                ? 'Tap ··· (top right) → "Open in Safari" or copy the link below:'
                : 'Copy the link and paste it into Chrome or another browser:'}
            </p>
            <button
              onClick={handleCopy}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-semibold px-4 py-2 transition-colors"
              style={{ fontSize: 13 }}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Copied!' : 'Copy link'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
