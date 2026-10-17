//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { getMessaging, getToken, onMessage, type MessagePayload } from "firebase/messaging";
import { firebaseApp } from "./firebase";
import { getAdminToken } from "./auth";
import { supportsWebPush } from "./browser-support";

export type FCMMessage = {
  title: string;
  body: string;
  type: string;
  timestamp: number;
};

const VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY ?? "";
const BASE_URL = import.meta.env.BASE_URL ?? "/admin/";

let _messaging: ReturnType<typeof getMessaging> | null = null;
function messaging() {
  if (!_messaging) _messaging = getMessaging(firebaseApp);
  return _messaging;
}

/** Read this browser's FCM token without requesting notification permission. */
export async function getCurrentFCMToken(): Promise<string | null> {
  if (!supportsWebPush() || Notification.permission !== "granted") return null;
  if (!VAPID_KEY) {
    console.info("[FCM] VITE_FIREBASE_VAPID_KEY not set — push notifications disabled until configured.");
    return null;
  }

  try {
    const swReg = await navigator.serviceWorker.register(
      `${BASE_URL}firebase-messaging-sw.js`,
      { scope: BASE_URL, updateViaCache: "none" }
    );
    swReg.update().catch((error) => {
      console.warn("[FCM] service worker update check failed:", error);
    });
    await navigator.serviceWorker.ready;

    const token = await getToken(messaging(), {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: swReg,
    });

    return token || null;
  } catch (e) {
    console.warn("[FCM] token lookup error:", e);
    return null;
  }
}

/** Request notification permission, register SW, get FCM token, save to server. */
export async function initFCM(): Promise<string | null> {
  if (!supportsWebPush()) return null;
  if (!VAPID_KEY) {
    console.info("[FCM] VITE_FIREBASE_VAPID_KEY not set — push notifications disabled until configured.");
    return null;
  }

  try {
    const permission = Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();
    if (permission !== "granted") return null;

    const token = await getCurrentFCMToken();
    if (!token) return null;

    const adminToken = getAdminToken();
    if (!adminToken) {
      throw new Error("Admin authentication is required to register notifications.");
    }
    const response = await fetch("/api/notifications/fcm-token", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ token }),
    });
    if (!response.ok) {
      throw new Error(`Notification token registration failed (${response.status}).`);
    }

    return token;
  } catch (e) {
    console.warn("[FCM] init error:", e);
    return null;
  }
}

/** Listen for push messages while the app is in the foreground. */
export function listenForegroundMessages(handler: (msg: FCMMessage) => void) {
  return onMessage(messaging(), (payload: MessagePayload) => {
    handler({
      title: payload.notification?.title ?? "R1 Loyalty Alert",
      body: payload.notification?.body ?? "",
      type: (payload.data?.type as string) ?? "info",
      timestamp: Date.now(),
    });
  });
}
