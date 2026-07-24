import * as fs from "fs";
import * as path from "path";

const FCM_SERVER_KEY = process.env.FCM_SERVER_KEY;
const CONFIG_PATH = path.join(process.cwd(), "data", "notifications-config.json");

interface NotifConfig {
  fcmTokens: string[];
  fuelThreshold: number; // litres
}

function readConfig(): NotifConfig {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8")) as NotifConfig;
  } catch {
    return { fcmTokens: [], fuelThreshold: 500 };
  }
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
