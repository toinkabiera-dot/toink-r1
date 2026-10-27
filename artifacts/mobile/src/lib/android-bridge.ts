type AndroidAuthBridge = {
  setAuthToken?: (token: string) => void;
};

declare global {
  interface Window {
    Android?: AndroidAuthBridge;
  }
}

/**
 * Sends the short-lived access token to a WebView wrapper that exposes
 * window.Android.setAuthToken(token). This is a no-op in a normal browser.
 */
export function sendAuthTokenToAndroid(token: string): boolean {
  if (!token || typeof window === "undefined" || !/Android/i.test(navigator.userAgent)) {
    return false;
  }

  try {
    const send = window.Android?.setAuthToken;
    if (typeof send !== "function") return false;
    send.call(window.Android, token);
    return true;
  } catch {
    return false;
  }
}
