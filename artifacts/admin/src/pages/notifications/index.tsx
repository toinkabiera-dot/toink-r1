//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useEffect, useRef, useState } from "react";
import { AlertCircle, Bell, Clock3, Loader2 } from "lucide-react";
import { Layout } from "@/components/layout";
import { useAuth, getAdminToken } from "@/lib/auth";
import { getCurrentFCMToken, initFCM } from "@/lib/fcm";
import { useLocation } from "wouter";
import {
  getStoredNotificationId,
  markNotificationsReadThrough,
  notificationEmoji,
  NOTIFICATION_CLEARED_THROUGH_KEY,
  NOTIFICATION_LAST_SEEN_KEY,
  NOTIFICATION_POLL_INTERVAL_MS,
  type NotificationFeedItem,
  publishUnreadNotificationCount,
} from "@/lib/notifications";

export default function NotificationsPage() {
  const { isAuthenticated, isMaster } = useAuth();
  const [, setLocation] = useLocation();
  const [notifications, setNotifications] = useState<NotificationFeedItem[]>([]);
  const [lastSeenId, setLastSeenId] = useState(() =>
    getStoredNotificationId(NOTIFICATION_LAST_SEEN_KEY),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    () => ("Notification" in window ? Notification.permission : "unsupported"),
  );
  const [deviceRegistration, setDeviceRegistration] = useState<
    "checking" | "unregistered" | "registered"
  >(() => (
    "Notification" in window && Notification.permission === "granted"
      ? "checking"
      : "unregistered"
  ));
  const [pushSetup, setPushSetup] = useState<"idle" | "loading" | "error">("idle");
  const didMarkInitialRead = useRef(false);

  useEffect(() => {
    if (!isAuthenticated) setLocation("/login");
    else if (!isMaster) setLocation("/dashboard");
  }, [isAuthenticated, isMaster, setLocation]);

  useEffect(() => {
    if (!isAuthenticated || !isMaster) return;
    let cancelled = false;

    const loadNotifications = async () => {
      try {
        const token = getAdminToken();
        if (!token) throw new Error("Your admin session is unavailable. Sign in again.");

        const response = await fetch("/api/notifications/feed", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) throw new Error("Could not load notifications. Try again shortly.");

        const payload = (await response.json()) as { items?: NotificationFeedItem[] };
        if (!Array.isArray(payload.items)) {
          throw new Error("The notification feed returned an invalid response.");
        }

        const clearedThrough = getStoredNotificationId(NOTIFICATION_CLEARED_THROUGH_KEY);
        const visible = payload.items.filter(item => item.id > clearedThrough);
        if (cancelled) return;

        setNotifications(visible);
        setError("");

        if (!didMarkInitialRead.current) {
          didMarkInitialRead.current = true;
          const newestId = visible[0]?.id;
          if (newestId) {
            const readThrough = markNotificationsReadThrough(newestId);
            setLastSeenId(readThrough);
          }
        } else {
          setLastSeenId(getStoredNotificationId(NOTIFICATION_LAST_SEEN_KEY));
        }

        const readThrough = getStoredNotificationId(NOTIFICATION_LAST_SEEN_KEY);
        publishUnreadNotificationCount(
          visible.filter(item => item.id > readThrough).length,
        );
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "Could not load notifications.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadNotifications();
    const interval = window.setInterval(
      () => void loadNotifications(),
      NOTIFICATION_POLL_INTERVAL_MS,
    );

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [isAuthenticated, isMaster]);

  useEffect(() => {
    if (!isAuthenticated || !isMaster) return;
    let cancelled = false;

    const checkDeviceRegistration = async () => {
      const currentPermission = "Notification" in window
        ? Notification.permission
        : "unsupported";
      setPermission(currentPermission);

      if (currentPermission !== "granted") {
        setDeviceRegistration("unregistered");
        return;
      }

      setDeviceRegistration("checking");
      const currentFcmToken = await getCurrentFCMToken();
      if (cancelled) return;

      const adminToken = getAdminToken();
      if (!currentFcmToken || !adminToken) {
        setDeviceRegistration("unregistered");
        return;
      }

      try {
        const response = await fetch("/api/notifications/fcm-token/status", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ token: currentFcmToken }),
        });
        if (!response.ok) throw new Error("Could not check browser registration.");
        const result = (await response.json()) as { registered?: boolean };
        if (!cancelled) {
          setDeviceRegistration(result.registered ? "registered" : "unregistered");
        }
      } catch {
        if (!cancelled) setDeviceRegistration("unregistered");
      }
    };

    void checkDeviceRegistration();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, isMaster]);

  if (!isAuthenticated || !isMaster) return null;

  const unreadCount = notifications.filter(item => item.id > lastSeenId).length;

  const enablePush = async () => {
    setPushSetup("loading");
    const token = await initFCM();
    const currentPermission = "Notification" in window
      ? Notification.permission
      : "unsupported";
    setPermission(currentPermission);
    setDeviceRegistration(token ? "registered" : "unregistered");
    setPushSetup(token ? "idle" : "error");
  };

  return (
    <Layout>
      <div className="flex flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="neumorphic flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl">
              <Bell className="h-6 w-6 text-primary" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-foreground sm:text-3xl">Notifications</h1>
              <p className="mt-1 hidden text-sm text-muted-foreground md:block">
                Recent system updates for your loyalty program.
              </p>
            </div>
          </div>
          <div className="neumorphic min-w-24 rounded-2xl px-4 py-2.5 text-right">
            <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
              Unread
            </p>
            <p className="text-xl font-black text-foreground">{unreadCount}</p>
          </div>
        </header>

        {deviceRegistration === "unregistered" && (
          <section className="neumorphic flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="flex items-start gap-3">
              <div className="neumorphic-inset flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                <Bell className="h-5 w-5 text-primary" />
              </div>
              <div>
                <h2 className="font-bold text-foreground">Admin push notifications</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Get alerts for new customers, redemptions, low fuel, devices, and stations.
                </p>
                {permission === "denied" && (
                  <p className="mt-2 text-xs leading-relaxed text-destructive">
                    Notifications are blocked by this browser. Use the site controls beside the address bar to allow them, then return here.
                  </p>
                )}
                {permission === "unsupported" && (
                  <p className="mt-2 text-xs leading-relaxed text-destructive">
                    This browser does not support push notifications. Open Admin Web in a current browser.
                  </p>
                )}
                {pushSetup === "error" && permission !== "denied" && permission !== "unsupported" && (
                  <p className="mt-2 text-xs font-medium text-destructive">
                    Setup did not finish. Check browser permission and Firebase configuration, then try again.
                  </p>
                )}
              </div>
            </div>
            {permission !== "denied" && permission !== "unsupported" ? (
              <button
                type="button"
                onClick={enablePush}
                disabled={pushSetup === "loading"}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-60"
              >
                {pushSetup === "loading" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {pushSetup === "loading"
                  ? "Enabling…"
                  : permission === "granted"
                    ? "Register this browser"
                    : "Allow notifications"}
              </button>
            ) : null}
          </section>
        )}

        <section className="neumorphic flex flex-col gap-4 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-foreground">Recent activity</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                This list refreshes automatically.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Clock3 className="h-3.5 w-3.5" />
              <span>{notifications.length} {notifications.length === 1 ? "notification" : "notifications"}</span>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {loading && notifications.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading notifications…
            </div>
          ) : notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="neumorphic-inset mb-3 flex h-14 w-14 items-center justify-center rounded-full">
                <Bell className="h-6 w-6 text-muted-foreground/50" />
              </div>
              <p className="font-semibold text-foreground">No notifications yet</p>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                New customer, station, redemption, device, and fuel alerts will appear here.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {notifications.map(item => {
                const isUnread = item.id > lastSeenId;
                const date = new Date(item.timestamp);
                return (
                  <article
                    key={item.id}
                    className={`neumorphic-inset rounded-2xl p-4 ${
                      isUnread ? "ring-1 ring-primary/25" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span className="mt-0.5 text-lg leading-none" aria-hidden="true">
                          {notificationEmoji(item.type)}
                        </span>
                        <div className="min-w-0">
                          <h3 className="font-semibold leading-snug text-foreground">{item.title}</h3>
                          <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                            {item.body}
                          </p>
                        </div>
                      </div>
                      {isUnread && (
                        <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                          New
                        </span>
                      )}
                    </div>
                    <time
                      className="mt-3 block text-[11px] text-muted-foreground/70"
                      dateTime={Number.isNaN(date.getTime()) ? undefined : date.toISOString()}
                    >
                      {date.toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </time>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </Layout>
  );
}
