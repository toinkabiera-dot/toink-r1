//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useEffect, useCallback, useRef } from "react";
import { Bell, X } from "lucide-react";
import { initFCM, listenForegroundMessages, type FCMMessage } from "@/lib/fcm";
import { useAuth, getAdminToken } from "@/lib/auth";
import { Link, useLocation } from "wouter";
import {
  ADMIN_NOTIFICATION_READ_EVENT,
  getStoredNotificationId,
  NOTIFICATION_CLEARED_THROUGH_KEY,
  NOTIFICATION_LAST_SEEN_KEY,
  NOTIFICATION_POLL_INTERVAL_MS,
  notificationEmoji,
  publishUnreadNotificationCount,
  type NotificationFeedItem,
} from "@/lib/notifications";

export function NotificationCenter() {
  const { isMaster } = useAuth();
  const [location] = useLocation();
  const [notifications, setNotifications] = useState<NotificationFeedItem[]>([]);
  const [popup, setPopup] = useState<NotificationFeedItem | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    () => ("Notification" in window ? Notification.permission : "unsupported"),
  );
  const [pushSetup, setPushSetup] = useState<"idle" | "loading" | "enabled" | "error">("idle");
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
        // Desktop notification (if the user granted permission)
        if ("Notification" in window && Notification.permission === "granted") {
          for (const n of fresh.slice(0, 3)) {
            try {
              new Notification(n.title, { body: n.body, icon: "/admin/admin-icon-192.png", tag: `r1-notif-${n.id}` });
            } catch { /* ignore */ }
          }
        }
      }
    } catch { /* network hiccup — try again next tick */ }
  }, [showToast]);

  useEffect(() => {
    if (!isMaster) return;

    if ("Notification" in window) setPermission(Notification.permission);

    // Keep the foreground FCM listener alive for browsers that already have
    // permission. Permission itself is requested only from the visible button
    // below because browsers require a user gesture for this prompt.
    let unsub: (() => void) | undefined;
    if ("Notification" in window && Notification.permission === "granted") {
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
        .then((token) => {
          if (token) setPushSetup("enabled");
        })
        .catch(() => {});
    }

    poll();
    const interval = setInterval(poll, NOTIFICATION_POLL_INTERVAL_MS);
    return () => {
      clearInterval(interval);
      if (unsub) unsub();
    };
  }, [isMaster, poll, showToast]);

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

  if (!isMaster) return null;

  const showPushPrompt = location === "/dashboard" && pushSetup !== "enabled";

  const enablePush = async () => {
    setPushSetup("loading");
    try {
      const token = await initFCM();
      if (token) {
        setPermission("granted");
        setPushSetup("enabled");
      } else if ("Notification" in window) {
        setPermission(Notification.permission);
        setPushSetup("error");
      } else {
        setPermission("unsupported");
        setPushSetup("error");
      }
    } catch {
      if ("Notification" in window) setPermission(Notification.permission);
      setPushSetup("error");
    }
  };

  return (
    <>
      {location !== "/notifications" && (
        <Link
          href="/notifications"
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
          className="fixed right-4 top-4 z-50 hidden h-11 w-11 items-center justify-center rounded-2xl neumorphic text-foreground transition-colors hover:text-primary md:flex"
        >
          <Bell className="h-5 w-5" />
          {unread > 0 && (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-black text-primary-foreground">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Link>
      )}

      {showPushPrompt && (
        <div className="fixed top-20 right-4 z-40 w-80 neumorphic rounded-2xl p-4 shadow-2xl">
          <div className="flex items-start gap-3">
            <Bell className="w-5 h-5 text-primary shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="font-bold text-sm text-foreground">Enable Admin notifications</p>
              {permission === "denied" ? (
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  Notifications are blocked. Use the lock icon beside the address bar to allow them, then try again.
                </p>
              ) : permission === "unsupported" ? (
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  This browser does not support push notifications. Open Admin Web in a current browser.
                </p>
              ) : (
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  Get alerts for new customers, redemptions, low fuel, devices, and stations.
                </p>
              )}
              {permission !== "denied" && permission !== "unsupported" && (
                <button
                  type="button"
                  onClick={enablePush}
                  disabled={pushSetup === "loading"}
                  className="mt-3 rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground disabled:opacity-60"
                >
                  {pushSetup === "loading" ? "Enabling…" : "Allow notifications"}
                </button>
              )}
              {pushSetup === "error" && permission !== "denied" && (
                <p className="text-[11px] text-destructive font-medium mt-2">
                  Setup did not finish. Check permission and try again.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Foreground popup toast ─────────────────────────────────────────── */}
      {popup && (
        <div className="fixed top-16 right-4 z-50 w-72 neumorphic rounded-2xl p-4 shadow-2xl">
          <div className="flex items-start gap-2.5">
            <span className="text-xl leading-none mt-0.5">{notificationEmoji(popup.type)}</span>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-sm text-foreground leading-tight">{popup.title}</p>
              <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{popup.body}</p>
            </div>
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
