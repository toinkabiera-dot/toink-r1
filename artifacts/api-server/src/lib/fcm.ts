//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import * as fs from "fs";
import * as path from "path";
import Database from "@replit/database";
import { getFirebaseMessaging } from "./firebase-admin";
import {
  applyNotificationHistoryRetention,
} from "./notification-history-retention";
import { notificationHistoryDetailsFromData } from "./notification-history-data";

const CONFIG_PATH = path.join(process.cwd(), "data", "notifications-config.json");
const CONFIG_DB_KEY = "r1_notifications_config_v1";
const notificationDb = new Database();

export interface NotifHistoryItem {
  id: number;
  title: string;
  body: string;
  type: string;
  timestamp: number; // ms epoch
  approvalId?: number;
  stationId?: number;
  customerId?: number;
  transactionId?: number;
  stationName?: string;
  message?: string;
  imageMediaKey?: string;
  customerName?: string;
  pointsAdded?: number;
  currentPoints?: number;
  staffName?: string;
  pointsState?: "added" | "pending";
  deletedAt?: number;
}

interface NotifConfig {
  fcmTokens: string[];
  fuelThreshold: number; // litres
  history?: NotifHistoryItem[];
  lastNotificationId?: number;
}

type DatabaseGetResult = {
  ok: boolean;
  value?: unknown;
  error?: { statusCode?: number };
};

function normalizeConfig(value: unknown): NotifConfig {
  const parsed = typeof value === "string" ? JSON.parse(value) as unknown : value;
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("The stored notification configuration is invalid.");
  }

  const config = parsed as Partial<NotifConfig>;
  return {
    fcmTokens: Array.isArray(config.fcmTokens)
      ? config.fcmTokens.filter((token): token is string => typeof token === "string")
      : [],
    fuelThreshold: Number.isFinite(config.fuelThreshold) ? config.fuelThreshold! : 500,
    history: Array.isArray(config.history) ? config.history as NotifHistoryItem[] : [],
    lastNotificationId: Number.isFinite(config.lastNotificationId)
      ? config.lastNotificationId
      : 0,
  };
}

async function readDatabaseConfig(): Promise<NotifConfig | null> {
  const raw: unknown = await notificationDb.get(CONFIG_DB_KEY);
  let value = raw;

  if (typeof raw === "object" && raw !== null && "ok" in raw) {
    const wrapped = raw as DatabaseGetResult;
    if (!wrapped.ok) {
      if (wrapped.error?.statusCode === 404) return null;
      throw new Error("Could not read notification configuration from Replit Database.");
    }
    value = wrapped.value;
  }

  if (value === null || value === undefined) return null;
  return normalizeConfig(value);
}

function readLegacyConfig(): NotifConfig {
  if (!fs.existsSync(CONFIG_PATH)) {
    return { fcmTokens: [], fuelThreshold: 500, history: [], lastNotificationId: 0 };
  }

  return normalizeConfig(fs.readFileSync(CONFIG_PATH, "utf-8"));
}

async function readConfig(): Promise<NotifConfig> {
  const stored = await readDatabaseConfig();
  if (stored) return stored;

  // One-time migration: seed the durable database from the old JSON file.
  // All subsequent writes go only to Replit Database.
  const legacy = readLegacyConfig();
  await notificationDb.set(CONFIG_DB_KEY, JSON.stringify(legacy));
  return legacy;
}

let configWriteQueue: Promise<void> = Promise.resolve();

function updateConfig<T>(update: (config: NotifConfig) => T): Promise<{ config: NotifConfig; result: T }> {
  const operation = configWriteQueue.then(async () => {
    const config = await readConfig();
    const result = update(config);
    await notificationDb.set(CONFIG_DB_KEY, JSON.stringify(config));
    return { config, result };
  });
  configWriteQueue = operation.then(() => undefined, () => undefined);
  return operation;
}

/** Append a notification event to the durable history (newest first). */
async function logNotification(
  title: string,
  body: string,
  type: string,
  details?: Pick<
    NotifHistoryItem,
    | "approvalId"
    | "stationId"
    | "customerId"
    | "transactionId"
    | "stationName"
    | "message"
    | "imageMediaKey"
    | "customerName"
    | "pointsAdded"
    | "currentPoints"
    | "staffName"
    | "pointsState"
  >,
): Promise<void> {
  await updateConfig((cfg) => {
    const history = cfg.history ?? [];
    const greatestStoredId = history.reduce((greatest, item) => Math.max(greatest, item.id), 0);
    const nextId = Math.max(cfg.lastNotificationId ?? 0, greatestStoredId) + 1;
    cfg.lastNotificationId = nextId;
    cfg.history = applyNotificationHistoryRetention([
      { id: nextId, title, body, type, timestamp: Date.now(), ...details },
      ...history,
    ]).items;
  });
}

/** Latest notification events (newest first), optionally only those after `sinceId`. */
export async function getNotificationHistory(
  sinceId?: number,
  view: "active" | "deleted" = "active",
): Promise<NotifHistoryItem[]> {
  const cfg = await readConfig();
  const before = cfg.history ?? [];
  const retained = applyNotificationHistoryRetention(before);
  if (retained.deletedCount > 0) {
    const updated = await updateConfig((latest) => {
      const next = applyNotificationHistoryRetention(latest.history ?? []);
      latest.history = next.items;
      return next.items;
    });
    const items = updated.result;
    return filterNotificationView(items, sinceId, view);
  }
  return filterNotificationView(retained.items, sinceId, view);
}

function filterNotificationView(
  history: NotifHistoryItem[],
  sinceId: number | undefined,
  view: "active" | "deleted",
): NotifHistoryItem[] {
  const items = history.filter(item => view === "deleted" ? item.deletedAt != null : item.deletedAt == null);
  if (view === "deleted") return items.slice(0, 50);
  return sinceId ? items.filter(item => item.id > sinceId) : items.slice(0, 50);
}

export async function archiveNotification(id: number): Promise<boolean> {
  const { result } = await updateConfig(config => {
    const item = config.history?.find(entry => entry.id === id);
    if (!item) return false;
    item.deletedAt ??= Date.now();
    return true;
  });
  return result;
}

export async function getNotificationImageMediaKey(id: number): Promise<string | null> {
  const cfg = await readConfig();
  return cfg.history?.find((item) => item.id === id)?.imageMediaKey ?? null;
}

/** Permanently remove expired entries and trim full history batches. */
export async function cleanupNotificationHistory(): Promise<number> {
  const cfg = await readConfig();
  const before = cfg.history ?? [];
  const retained = applyNotificationHistoryRetention(before);
  if (retained.deletedCount > 0) {
    await updateConfig((latest) => {
      latest.history = applyNotificationHistoryRetention(latest.history ?? []).items;
    });
  }
  return retained.deletedCount;
}

export async function getConfig(): Promise<NotifConfig> {
  return readConfig();
}

export async function addFCMToken(token: string): Promise<void> {
  await updateConfig((cfg) => {
    if (!cfg.fcmTokens.includes(token)) cfg.fcmTokens = [...cfg.fcmTokens, token];
  });
}

export async function hasFCMToken(token: string): Promise<boolean> {
  return (await readConfig()).fcmTokens.includes(token);
}

export async function getFuelThreshold(): Promise<number> {
  return (await readConfig()).fuelThreshold;
}

export async function setFuelThreshold(value: number): Promise<void> {
  await updateConfig((cfg) => {
    cfg.fuelThreshold = value;
  });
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
    await logNotification(
      title,
      body,
      data?.type ?? "info",
      notificationHistoryDetailsFromData(data),
    );
  } catch (e) {
    console.warn("[notifications] failed to record history:", e);
  }

  const cfg = await readConfig();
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
          fcmOptions: {
            link: data?.type === "approval_needed" ? "/admin/approvals" : "/admin/dashboard",
          },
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
      await updateConfig((latest) => {
        latest.fcmTokens = latest.fcmTokens.filter(
          (token) => !invalidTokens.has(token),
        );
      });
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
