//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import * as fs from "fs";
import * as path from "path";
import { getFirebaseMessaging } from "./firebase-admin";
import {
  applyNotificationHistoryRetention,
} from "./notification-history-retention";

const CONFIG_PATH = path.join(process.cwd(), "data", "notifications-config.json");

export interface NotifHistoryItem {
  id: number;
  title: string;
  body: string;
  type: string;
  timestamp: number; // ms epoch
}

interface NotifConfig {
  fcmTokens: string[];
  fuelThreshold: number; // litres
  history?: NotifHistoryItem[];
  lastNotificationId?: number;
}

function readConfig(): NotifConfig {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8")) as NotifConfig;
  } catch {
    return { fcmTokens: [], fuelThreshold: 500, history: [] };
  }
}

/** Append a notification event to the on-disk history (newest first). */
function logNotification(title: string, body: string, type: string): void {
  const cfg = readConfig();
  const history = cfg.history ?? [];
  const greatestStoredId = history.reduce((greatest, item) => Math.max(greatest, item.id), 0);
  const nextId = Math.max(cfg.lastNotificationId ?? 0, greatestStoredId) + 1;
  cfg.lastNotificationId = nextId;
  const updatedHistory = [
    { id: nextId, title, body, type, timestamp: Date.now() },
    ...history,
  ];
  cfg.history = applyNotificationHistoryRetention(updatedHistory).items;
  saveConfig(cfg);
}

/** Latest notification events (newest first), optionally only those after `sinceId`. */
export function getNotificationHistory(sinceId?: number): NotifHistoryItem[] {
  const cfg = readConfig();
  const before = cfg.history ?? [];
  const retained = applyNotificationHistoryRetention(before);
  if (retained.deletedCount > 0) {
    cfg.history = retained.items;
    saveConfig(cfg);
  }
  return sinceId
    ? retained.items.filter(item => item.id > sinceId)
    : retained.items.slice(0, 50);
}

/** Permanently remove expired entries and trim full history batches. */
export function cleanupNotificationHistory(): number {
  const cfg = readConfig();
  const before = cfg.history ?? [];
  const retained = applyNotificationHistoryRetention(before);
  if (retained.deletedCount > 0) {
    cfg.history = retained.items;
    saveConfig(cfg);
  }
  return retained.deletedCount;
}

function saveConfig(cfg: NotifConfig): void {
  fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
}

export function getConfig(): NotifConfig {
  return readConfig();
}

export function addFCMToken(token: string): void {
  const cfg = readConfig();
  if (!cfg.fcmTokens.includes(token)) {
    cfg.fcmTokens = [...cfg.fcmTokens, token];
    saveConfig(cfg);
  }
}

export function hasFCMToken(token: string): boolean {
  return readConfig().fcmTokens.includes(token);
}

export function getFuelThreshold(): number {
  return readConfig().fuelThreshold;
}

export function setFuelThreshold(value: number): void {
  const cfg = readConfig();
  cfg.fuelThreshold = value;
  saveConfig(cfg);
}

const INVALID_TOKEN_ERRORS = new Set([
  "messaging/invalid-registration-token",
  "messaging/registration-token-not-registered",
]);

/** Send a push notification to all registered admin browsers via Firebase Admin. */
export async function sendPushNotification(
  title: string,
  body: string,
  data?: Record<string, string>,
): Promise<void> {
  // Always record the event so the admin-web notification bell can display it,
  // even when FCM push is not configured.
  try {
    logNotification(title, body, data?.type ?? "info");
  } catch (e) {
    console.warn("[notifications] failed to record history:", e);
  }

  const cfg = readConfig();
  if (cfg.fcmTokens.length === 0) {
    console.info(`[FCM] Recorded without push recipients: ${title}`);
    return;
  }

  try {
    const messaging = getFirebaseMessaging();
    if (!messaging) {
      console.warn(`[FCM] Skipped (Firebase Admin unavailable): ${title}`);
      return;
    }

    const invalidTokens = new Set<string>();
    let successCount = 0;
    let failureCount = 0;

    // Firebase accepts at most 500 registration tokens per multicast request.
    for (let offset = 0; offset < cfg.fcmTokens.length; offset += 500) {
      const tokens = cfg.fcmTokens.slice(offset, offset + 500);
      const result = await messaging.sendEachForMulticast({
        tokens,
        notification: { title, body },
        webpush: {
          notification: {
            icon: "/admin/admin-icon-192.png",
            tag: `r1-loyalty-${data?.type ?? "info"}`,
          },
          fcmOptions: { link: "/admin/dashboard" },
        },
        data: { ...(data ?? {}), type: data?.type ?? "info" },
      });

      successCount += result.successCount;
      failureCount += result.failureCount;
      result.responses.forEach((response, index) => {
        if (
          !response.success &&
          response.error?.code &&
          INVALID_TOKEN_ERRORS.has(response.error.code)
        ) {
          invalidTokens.add(tokens[index]);
        }
      });
    }

    if (invalidTokens.size > 0) {
      cfg.fcmTokens = cfg.fcmTokens.filter(
        (token) => !invalidTokens.has(token),
      );
      saveConfig(cfg);
    }

    console.info(
      `[FCM] Sent "${title}" to ${successCount} browser(s); ${failureCount} failed.`,
    );
    if (failureCount > invalidTokens.size) {
      console.warn(
        `[FCM] ${failureCount - invalidTokens.size} delivery failure(s) were not invalid-token errors.`,
      );
    }
  } catch (e) {
    console.warn("[FCM] Firebase Admin send error:", e);
  }
}
