//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useEffect, useCallback, useRef } from "react";
import { X } from "lucide-react";
import { useLocation } from "wouter";
import { initFCM, listenForegroundMessages, type FCMMessage } from "@/lib/fcm";
import { supportsWebPush } from "@/lib/browser-support";
import { useAuth, getAdminToken } from "@/lib/auth";
import {
  ADMIN_NOTIFICATION_READ_EVENT,
  getStoredNotificationId,
  isAdminNotificationSoundEnabled,
  NOTIFICATION_CLEARED_THROUGH_KEY,
  NOTIFICATION_LAST_SEEN_KEY,
  NOTIFICATION_POLL_INTERVAL_MS,
  notificationEmoji,
  playAdminNotificationSound,
  publishUnreadNotificationCount,
  unlockAdminNotificationSound,
  type NotificationFeedItem,
} from "@/lib/notifications";

export function NotificationCenter() {
  const { isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  const [notifications, setNotifications] = useState<NotificationFeedItem[]>([]);
  const [popup, setPopup] = useState<NotificationFeedItem | null>(null);
  const [lastSeenId, setLastSeenId] = useState<number>(() =>
    getStoredNotificationId(NOTIFICATION_LAST_SEEN_KEY),
  );
  const popupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maxDeliveredId = useRef<number>(0); // newest id already toasted/desktop-notified
  const firstLoad = useRef(true);

  const showToast = useCallback((msg: NotificationFeedItem) => {
    setPopup(msg);
    if (popupTimer.current) clearTimeout(popupTimer.current);
    popupTimer.current = setTimeout(() => setPopup(null), 6000);
  }, []);

  // ── Poll the server-side notification feed ────────────────────────────────
  const poll = useCallback(async () => {
    try {
      const token = getAdminToken();
      if (!token) return;
      const r = await fetch("/api/notifications/feed", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) return;
      const { items } = (await r.json()) as { items: NotificationFeedItem[] };
      const clearedId = getStoredNotificationId(NOTIFICATION_CLEARED_THROUGH_KEY);
      const visible = (items ?? []).filter(n => n.id > clearedId);
      setNotifications(visible);

      const newest = visible[0];
      if (!newest) return;

      if (firstLoad.current) {
        // Don't toast/desktop-notify history on page load
        firstLoad.current = false;
        maxDeliveredId.current = newest.id;
        return;
      }

      const fresh = visible.filter(n => n.id > maxDeliveredId.current);
      if (fresh.length > 0) {
        maxDeliveredId.current = newest.id;
        showToast(fresh[0]);
        void playAdminNotificationSound();
        // Desktop notification (if the user granted permission)
        if (supportsWebPush() && Notification.permission === "granted") {
          for (const n of fresh.slice(0, 3)) {
            try {
              const desktopNotification = new Notification(n.title, {
                body: n.body,
                icon: "/admin/admin-icon-192.png",
                tag: `r1-notif-${n.id}`,
              });
              if (n.type === "approval_needed") {
                desktopNotification.onclick = () => {
                  window.focus();
                  setLocation("/approvals");
                };
              }
            } catch { /* ignore */ }
          }
        }
      }
    } catch { /* network hiccup — try again next tick */ }
  }, [showToast]);

  useEffect(() => {
    if (!isAuthenticated) return;

    // Keep the foreground FCM listener alive for browsers that already have
    // permission. Permission requests happen on the Notifications page, where
    // the browser setup and blocked-permission guidance are shown.
    let unsub: (() => void) | undefined;
    const unlockSoundAfterGesture = () => {
      if (isAdminNotificationSoundEnabled()) void unlockAdminNotificationSound();
    };
    document.addEventListener("pointerdown", unlockSoundAfterGesture);
    document.addEventListener("keydown", unlockSoundAfterGesture);
    if (supportsWebPush() && Notification.permission === "granted") {
      try {
        unsub = listenForegroundMessages((msg: FCMMessage) => {
          // FCM messages also land in the server feed; polling will pick them up.
          // Show the toast immediately for snappier UX.
          showToast({ id: 0, title: msg.title, body: msg.body, type: msg.type, timestamp: msg.timestamp });
        });
      } catch { /* Firebase not configured */ }

      // Reconnect an already-authorized browser after reload without showing
      // another permission prompt.
      initFCM()
        .catch(() => {});
    }

    poll();
    const interval = setInterval(poll, NOTIFICATION_POLL_INTERVAL_MS);
    return () => {
      clearInterval(interval);
      if (unsub) unsub();
      document.removeEventListener("pointerdown", unlockSoundAfterGesture);
      document.removeEventListener("keydown", unlockSoundAfterGesture);
    };
  }, [isAuthenticated, poll, showToast]);

  const unread = notifications.filter(n => n.id > lastSeenId).length;
  useEffect(() => {
    publishUnreadNotificationCount(unread);
  }, [unread]);

  useEffect(() => {
    const handleRead = (event: Event) => {
      const readThrough = Number((event as CustomEvent<number>).detail);
      if (!Number.isFinite(readThrough) || readThrough < 0) return;
      try {
        localStorage.setItem(NOTIFICATION_LAST_SEEN_KEY, String(readThrough));
      } catch {
        // Keep the in-memory read watermark updated even if storage is unavailable.
      }
      setLastSeenId(current => Math.max(current, readThrough));
    };
    window.addEventListener(ADMIN_NOTIFICATION_READ_EVENT, handleRead);
    return () => window.removeEventListener(ADMIN_NOTIFICATION_READ_EVENT, handleRead);
  }, []);

  if (!isAuthenticated) return null;

  return (
    <>
      {/* ── Foreground popup toast ─────────────────────────────────────────── */}
      {popup && (
        <div className="fixed top-16 right-4 z-50 w-72 neumorphic rounded-2xl p-4 shadow-2xl">
          <div className="flex items-start gap-2.5">
            <span className="text-xl leading-none mt-0.5">{notificationEmoji(popup.type)}</span>
            {popup.type === "approval_needed" ? (
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => { setPopup(null); setLocation("/approvals"); }}
                aria-label="Open earn approvals"
              >
                <p className="font-bold text-sm text-foreground leading-tight">{popup.title}</p>
                <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{popup.body}</p>
              </button>
            ) : (
              <div className="min-w-0 flex-1">
                <p className="font-bold text-sm text-foreground leading-tight">{popup.title}</p>
                <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{popup.body}</p>
              </div>
            )}
            <button
              onClick={() => setPopup(null)}
              className="text-muted-foreground hover:text-foreground shrink-0 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
