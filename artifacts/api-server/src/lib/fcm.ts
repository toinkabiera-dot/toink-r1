//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import * as fs from "fs";
import * as path from "path";

const FCM_SERVER_KEY = process.env.FCM_SERVER_KEY;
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
}

function readConfig(): NotifConfig {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8")) as NotifConfig;
  } catch {
    return { fcmTokens: [], fuelThreshold: 500, history: [] };
  }
}

const HISTORY_LIMIT = 100;

/** Append a notification event to the on-disk history (newest first). */
function logNotification(title: string, body: string, type: string): void {
  const cfg = readConfig();
  const history = cfg.history ?? [];
  const nextId = history.length > 0 ? Math.max(...history.map(h => h.id)) + 1 : 1;
  cfg.history = [
    { id: nextId, title, body, type, timestamp: Date.now() },
    ...history,
  ].slice(0, HISTORY_LIMIT);
  saveConfig(cfg);
}

/** Latest notification events (newest first), optionally only those after `sinceId`. */
export function getNotificationHistory(sinceId?: number): NotifHistoryItem[] {
  const history = readConfig().history ?? [];
  return sinceId ? history.filter(h => h.id > sinceId) : history.slice(0, 50);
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

export function getFuelThreshold(): number {
  return readConfig().fuelThreshold;
}

export function setFuelThreshold(value: number): void {
  const cfg = readConfig();
  cfg.fuelThreshold = value;
  saveConfig(cfg);
}

/** Send a push notification to all registered admin browsers via FCM Legacy API. */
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

  if (!FCM_SERVER_KEY) {
    console.info(`[FCM] Skipped (no FCM_SERVER_KEY): ${title}`);
    return;
  }

  const cfg = readConfig();
  if (cfg.fcmTokens.length === 0) return;

  const payload = {
    registration_ids: cfg.fcmTokens,
    notification: {
      title,
      body,
      icon: "/admin/icon-192.png",
      click_action: "FLUTTER_NOTIFICATION_CLICK",
    },
    data: { ...(data ?? {}), type: data?.type ?? "info" },
    priority: "high",
  };

  try {
    const res = await fetch("https://fcm.googleapis.com/fcm/send", {
      method: "POST",
      headers: {
        Authorization: `key=${FCM_SERVER_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      console.warn("[FCM] HTTP error:", res.status, await res.text());
      return;
    }

    const json = (await res.json()) as {
      results?: Array<{ error?: string; message_id?: string }>;
    };

    // Remove tokens that FCM marked as invalid so we don't waste future calls
    if (json.results) {
      const validTokens = cfg.fcmTokens.filter((_, i) => !json.results![i]?.error);
      if (validTokens.length !== cfg.fcmTokens.length) {
        cfg.fcmTokens = validTokens;
        saveConfig(cfg);
      }
    }
  } catch (e) {
    console.warn("[FCM] fetch error:", e);
  }
}
