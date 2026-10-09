//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useEffect, useCallback, useRef } from "react";
import { Bell, X, CheckCheck } from "lucide-react";
import { initFCM, listenForegroundMessages, type FCMMessage } from "@/lib/fcm";
import { useAuth, getAdminToken } from "@/lib/auth";
import { useLocation } from "wouter";

function eventEmoji(type: string) {
  switch (type) {
    case "new_customer":  return "👤";
    case "new_station":   return "⛽";
    case "fuel_low":      return "⚠️";
    case "new_device":    return "📱";
    case "redemption":    return "🎁";
    default:              return "🔔";
  }
}

interface FeedItem {
  id: number;
  title: string;
  body: string;
  type: string;
  timestamp: number;
}

const LAST_SEEN_KEY = "notif_last_seen_id";     // read (badge) watermark
const CLEARED_KEY   = "notif_cleared_id";       // "Clear all" watermark
const POLL_MS = 20_000;

function getStoredId(key: string): number {
  const v = Number(localStorage.getItem(key));
  return Number.isFinite(v) && v > 0 ? v : 0;
}

function NotificationItem({ msg }: { msg: FeedItem }) {
  return (
    <div className="neumorphic-inset rounded-2xl px-3 py-2.5 space-y-0.5">
      <div className="flex items-center gap-1.5">
        <span className="text-base leading-none">{eventEmoji(msg.type)}</span>
        <p className="font-semibold text-sm text-foreground leading-tight">{msg.title}</p>
      </div>
      <p className="text-xs text-muted-foreground leading-relaxed">{msg.body}</p>
      <p className="text-[10px] text-muted-foreground/50">
        {new Date(msg.timestamp).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
      </p>
    </div>
  );
}

export const OPEN_ADMIN_NOTIFICATIONS_EVENT = "r1-admin:open-notifications";
export const ADMIN_NOTIFICATION_COUNT_EVENT = "r1-admin:notification-count";

export function NotificationCenter() {
  const { isMaster } = useAuth();
  const [location] = useLocation();
  const [notifications, setNotifications] = useState<FeedItem[]>([]);
  const [open, setOpen] = useState(false);
  const [popup, setPopup] = useState<FeedItem | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    () => ("Notification" in window ? Notification.permission : "unsupported"),
  );
  const [pushSetup, setPushSetup] = useState<"idle" | "loading" | "enabled" | "error">("idle");
  const [lastSeenId, setLastSeenId] = useState<number>(() => getStoredId(LAST_SEEN_KEY));
  const popupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const maxDeliveredId = useRef<number>(0); // newest id already toasted/desktop-notified
  const firstLoad = useRef(true);

  const showToast = useCallback((msg: FeedItem) => {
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
      const { items } = (await r.json()) as { items: FeedItem[] };
      const clearedId = getStoredId(CLEARED_KEY);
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
    const interval = setInterval(poll, POLL_MS);
    return () => {
      clearInterval(interval);
      if (unsub) unsub();
    };
  }, [isMaster, poll, showToast]);

  // Close panel on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const unread = notifications.filter(n => n.id > lastSeenId).length;
  useEffect(() => {
    window.dispatchEvent(new CustomEvent<number>(ADMIN_NOTIFICATION_COUNT_EVENT, { detail: unread }));
  }, [unread]);

  const markNotificationsRead = useCallback(() => {
    if (notifications.length === 0) return;
    const newest = notifications[0].id;
    localStorage.setItem(LAST_SEEN_KEY, String(newest));
    setLastSeenId(newest);
  }, [notifications]);

  const openPanel = useCallback(() => {
    if (!open) markNotificationsRead();
    setOpen(current => !current);
  }, [markNotificationsRead, open]);

  const openFromNavigation = useCallback(() => {
    markNotificationsRead();
    setOpen(true);
  }, [markNotificationsRead]);

  useEffect(() => {
    if (!isMaster) return;
    const handleOpen = () => openFromNavigation();
    window.addEventListener(OPEN_ADMIN_NOTIFICATIONS_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_ADMIN_NOTIFICATIONS_EVENT, handleOpen);
  }, [isMaster, openFromNavigation]);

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

  const clearAll = () => {
    if (notifications.length > 0) {
      const newest = notifications[0].id;
      localStorage.setItem(CLEARED_KEY, String(newest));
      localStorage.setItem(LAST_SEEN_KEY, String(newest));
      setLastSeenId(newest);
    }
    setNotifications([]);
    setOpen(false);
  };

  return (
    <>
      {/* ── Bell button ─────────────────────────────────────────────────────── */}
      <div ref={panelRef} className="fixed top-auto bottom-20 right-4 z-50 flex flex-col items-end gap-2 md:top-4 md:bottom-auto">
        <button
          onClick={openPanel}
          className="hidden md:flex relative w-11 h-11 rounded-2xl neumorphic items-center justify-center text-foreground hover:text-primary transition-colors"
          aria-label="Notifications"
        >
          <Bell className="w-5 h-5" />
          {unread > 0 && (
            <span className="absolute -top-1 -right-1 w-5 h-5 bg-primary text-primary-foreground text-[10px] font-black rounded-full flex items-center justify-center">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>

        {/* ── Dropdown panel ─────────────────────────────────────────────── */}
        {open && (
          <div className="w-80 max-w-[calc(100vw-2rem)] neumorphic rounded-3xl p-4 space-y-2 shadow-2xl max-h-[70vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-foreground text-sm">Notifications</h3>
              <button
                onClick={clearAll}
                className="text-muted-foreground hover:text-foreground text-xs flex items-center gap-1 transition-colors"
              >
                <CheckCheck className="w-3.5 h-3.5" /> Clear all
              </button>
            </div>
            {notifications.length === 0 ? (
              <div className="text-center py-6">
                <Bell className="w-8 h-8 text-muted-foreground/30 mx-auto mb-2" />
                <p className="text-muted-foreground text-sm">No notifications yet</p>
                <p className="text-muted-foreground/60 text-xs mt-1">Events will appear here in real time</p>
              </div>
            ) : (
              <div className="space-y-2">
                {notifications.map(n => (
                  <NotificationItem key={n.id} msg={n} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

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
            <span className="text-xl leading-none mt-0.5">{eventEmoji(popup.type)}</span>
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
