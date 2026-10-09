export interface NotificationFeedItem {
  id: number;
  title: string;
  body: string;
  type: string;
  timestamp: number;
}

export const NOTIFICATION_LAST_SEEN_KEY = "notif_last_seen_id";
export const NOTIFICATION_CLEARED_THROUGH_KEY = "notif_cleared_id";
export const NOTIFICATION_POLL_INTERVAL_MS = 20_000;

export const ADMIN_NOTIFICATION_COUNT_EVENT = "r1-admin:notification-count";
export const ADMIN_NOTIFICATION_READ_EVENT = "r1-admin:notifications-read";

export function getStoredNotificationId(key: string): number {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

export function markNotificationsReadThrough(id: number): number {
  const readThrough = Math.max(getStoredNotificationId(NOTIFICATION_LAST_SEEN_KEY), id);
  try {
    localStorage.setItem(NOTIFICATION_LAST_SEEN_KEY, String(readThrough));
  } catch {
    // The current page still updates its local read state if storage is unavailable.
  }
  window.dispatchEvent(new CustomEvent<number>(ADMIN_NOTIFICATION_READ_EVENT, { detail: readThrough }));
  return readThrough;
}

export function publishUnreadNotificationCount(count: number): void {
  window.dispatchEvent(
    new CustomEvent<number>(ADMIN_NOTIFICATION_COUNT_EVENT, { detail: Math.max(0, count) }),
  );
}

export function notificationEmoji(type: string): string {
  switch (type) {
    case "new_customer": return "👤";
    case "new_station": return "⛽";
    case "fuel_low": return "⚠️";
    case "new_device": return "📱";
    case "redemption": return "🎁";
    default: return "🔔";
  }
}
