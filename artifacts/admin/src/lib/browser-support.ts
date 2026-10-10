/**
 * Identifies Android's embedded WebView without treating it as an unsupported
 * environment for rendering the app itself.
 */
export function isAndroidWebView(userAgent?: string): boolean {
  const ua =
    userAgent ??
    (typeof navigator !== "undefined" ? navigator.userAgent : "");

  return /Android/i.test(ua) && /;\s*wv\)/i.test(ua);
}

/**
 * Firebase Web Push needs the browser Notification, Service Worker, and Push
 * APIs. The basic Android WebView wrapper does not support this web-push flow.
 */
export function supportsWebPush(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }

  if (isAndroidWebView()) return false;

  return (
    window.isSecureContext &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}
