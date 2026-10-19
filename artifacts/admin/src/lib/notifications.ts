export interface NotificationFeedItem {
  id: number;
  title: string;
  body: string;
  type: string;
  timestamp: number;
  deletedAt?: number;
  approvalId?: number;
  stationName?: string;
  customerId?: number;
  transactionId?: number;
  message?: string;
  imageMediaKey?: string;
  customerName?: string;
  pointsAdded?: number;
  currentPoints?: number;
  staffName?: string;
  pointsState?: "added" | "pending";
}

export const NOTIFICATION_LAST_SEEN_KEY = "notif_last_seen_id";
export const NOTIFICATION_CLEARED_THROUGH_KEY = "notif_cleared_id";
export const NOTIFICATION_POLL_INTERVAL_MS = 20_000;
export const ADMIN_NOTIFICATION_SOUND_KEY = "r1-admin-notification-sound";

export const ADMIN_NOTIFICATION_COUNT_EVENT = "r1-admin:notification-count";
export const ADMIN_NOTIFICATION_READ_EVENT = "r1-admin:notifications-read";

let notificationAudioContext: AudioContext | null = null;

export function isAdminNotificationSoundEnabled(): boolean {
  try {
    return localStorage.getItem(ADMIN_NOTIFICATION_SOUND_KEY) === "true";
  } catch {
    return false;
  }
}

export function setAdminNotificationSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(ADMIN_NOTIFICATION_SOUND_KEY, String(enabled));
  } catch {
    // Sound can still be enabled for this page session if storage is unavailable.
  }
}

export async function unlockAdminNotificationSound(): Promise<boolean> {
  if (typeof window === "undefined" || typeof window.AudioContext === "undefined") return false;
  try {
    notificationAudioContext ??= new window.AudioContext();
    if (notificationAudioContext.state === "suspended") {
      await notificationAudioContext.resume();
    }
    return notificationAudioContext.state === "running";
  } catch {
    return false;
  }
}

export async function playAdminNotificationSound(force = false): Promise<boolean> {
  if (!force && !isAdminNotificationSoundEnabled()) return false;
  if (!(await unlockAdminNotificationSound())) return false;
  try {
    const context = notificationAudioContext;
    if (!context) return false;
    const playTone = (frequency: number, startAt: number, duration: number) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, startAt);
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.075, startAt + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(startAt);
      oscillator.stop(startAt + duration + 0.02);
    };

    const now = context.currentTime;
    playTone(880, now, 0.12);
    playTone(1175, now + 0.14, 0.18);
    return true;
  } catch {
    return false;
  }
}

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
    case "approval_needed": return "⚠️";
    default: return "🔔";
  }
}
