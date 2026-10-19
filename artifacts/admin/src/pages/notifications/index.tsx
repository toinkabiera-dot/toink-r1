//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  BellRing,
  ClipboardCheck,
  Clock3,
  Gift,
  History,
  ImagePlus,
  Loader2,
  MapPin,
  Smartphone,
  Store,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
  type LucideIcon,
} from "lucide-react";
import { Layout } from "@/components/layout";
import { useAuth, getAdminToken } from "@/lib/auth";
import { getCurrentFCMToken, initFCM } from "@/lib/fcm";
import { isAndroidWebView, supportsWebPush } from "@/lib/browser-support";
import { useLocation } from "wouter";
import {
  getGetAdminCustomerTransactionsQueryKey,
  useGetAdminCustomerTransactions,
} from "@workspace/api-client-react";
import {
  getStoredNotificationId,
  isAdminNotificationSoundEnabled,
  markNotificationsReadThrough,
  notificationEmoji,
  playAdminNotificationSound,
  setAdminNotificationSoundEnabled,
  NOTIFICATION_CLEARED_THROUGH_KEY,
  NOTIFICATION_LAST_SEEN_KEY,
  NOTIFICATION_POLL_INTERVAL_MS,
  type NotificationFeedItem,
  publishUnreadNotificationCount,
} from "@/lib/notifications";

const notificationIcons: Record<string, { Icon: LucideIcon; tone: string }> = {
  new_customer: { Icon: Users, tone: "bg-sky-500/10 text-sky-700 ring-sky-500/20 dark:text-sky-300" },
  new_station: { Icon: Store, tone: "bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:text-emerald-300" },
  station_message: { Icon: Store, tone: "bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:text-emerald-300" },
  approval_needed: { Icon: ClipboardCheck, tone: "bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-300" },
  fuel_low: { Icon: AlertTriangle, tone: "bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-300" },
  new_device: { Icon: Smartphone, tone: "bg-violet-500/10 text-violet-700 ring-violet-500/20 dark:text-violet-300" },
  redemption: { Icon: Gift, tone: "bg-rose-500/10 text-rose-700 ring-rose-500/20 dark:text-rose-300" },
};

function titleWithoutNotificationEmoji(item: NotificationFeedItem): string {
  const emoji = notificationEmoji(item.type);
  return item.title.startsWith(emoji)
    ? item.title.slice(emoji.length).trimStart()
    : item.title;
}

function formatPoints(value: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(value);
}

export default function NotificationsPage() {
  const { isAuthenticated, isMaster } = useAuth();
  const [, setLocation] = useLocation();
  const inAndroidWebView = isAndroidWebView();
  const [notifications, setNotifications] = useState<NotificationFeedItem[]>([]);
  const [lastSeenId, setLastSeenId] = useState(() =>
    getStoredNotificationId(NOTIFICATION_LAST_SEEN_KEY),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [soundEnabled, setSoundEnabled] = useState(isAdminNotificationSoundEnabled);
  const [soundError, setSoundError] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    () => (supportsWebPush() ? Notification.permission : "unsupported"),
  );
  const [deviceRegistration, setDeviceRegistration] = useState<
    "checking" | "unregistered" | "registered"
  >(() => (
    supportsWebPush() && Notification.permission === "granted"
      ? "checking"
      : "unregistered"
  ));
  const [pushSetup, setPushSetup] = useState<"idle" | "loading" | "error">("idle");
  const [selectedNotification, setSelectedNotification] = useState<NotificationFeedItem | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);
  const [deletedNotifications, setDeletedNotifications] = useState<NotificationFeedItem[]>([]);
  const [deletedLoading, setDeletedLoading] = useState(false);
  const [deletedError, setDeletedError] = useState("");
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [historyCustomer, setHistoryCustomer] = useState<NotificationFeedItem | null>(null);
  const [selectedImageUrl, setSelectedImageUrl] = useState("");
  const [imageLoading, setImageLoading] = useState(false);
  const [imageError, setImageError] = useState("");
  const didMarkInitialRead = useRef(false);
  const showingDeleted = isMaster && showDeleted;
  const historyCustomerId = historyCustomer?.customerId ?? 0;
  const historyQuery = useGetAdminCustomerTransactions(historyCustomerId, {
    query: {
      queryKey: getGetAdminCustomerTransactionsQueryKey(historyCustomerId),
      enabled: historyCustomer?.customerId != null,
    },
  });

  function openCustomerHistory(item: NotificationFeedItem) {
    if (!item.customerId) return;
    setSelectedNotification(null);
    setHistoryCustomer(item);
  }

  function openNotification(item: NotificationFeedItem) {
    if (item.type === "approval_needed") {
      setSelectedNotification(null);
      setLocation("/approvals");
      return;
    }
    setSelectedNotification(item);
  }

  async function archiveNotificationItem(item: NotificationFeedItem) {
    const token = getAdminToken();
    if (!token || !isMaster) return;
    setDeletingId(item.id);
    setDeletedError("");
    try {
      const response = await fetch(`/api/notifications/${item.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("Could not move this notification to Deleted.");
      const remaining = notifications.filter(notification => notification.id !== item.id);
      setNotifications(remaining);
      publishUnreadNotificationCount(remaining.filter(notification => notification.id > lastSeenId).length);
      setDeletedNotifications(current => [{ ...item, deletedAt: Date.now() }, ...current]);
    } catch (cause) {
      setDeletedError(cause instanceof Error ? cause.message : "Could not delete notification.");
    } finally {
      setDeletingId(null);
    }
  }

  useEffect(() => {
    if (!showDeleted || !isAuthenticated || !isMaster) return;
    let cancelled = false;
    setDeletedLoading(true);
    setDeletedError("");
    const token = getAdminToken();
    if (!token) {
      setDeletedError("Your admin session is unavailable. Sign in again.");
      setDeletedLoading(false);
      return;
    }
    fetch("/api/notifications/feed?view=deleted", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async response => {
        if (!response.ok) throw new Error("Could not load deleted notifications.");
        return response.json() as Promise<{ items?: NotificationFeedItem[] }>;
      })
      .then(payload => {
        if (!Array.isArray(payload.items)) throw new Error("The deleted notification list is invalid.");
        if (!cancelled) setDeletedNotifications(payload.items);
      })
      .catch(cause => {
        if (!cancelled) setDeletedError(cause instanceof Error ? cause.message : "Could not load deleted notifications.");
      })
      .finally(() => { if (!cancelled) setDeletedLoading(false); });
    return () => { cancelled = true; };
  }, [showDeleted, isAuthenticated, isMaster]);

  useEffect(() => {
    if (isMaster) return;
    setShowDeleted(false);
    setDeletedNotifications([]);
    setDeletedLoading(false);
    setDeletedError("");
  }, [isMaster]);

  async function toggleNotificationSound() {
    if (soundEnabled) {
      setAdminNotificationSoundEnabled(false);
      setSoundEnabled(false);
      setSoundError(false);
      return;
    }
    setAdminNotificationSoundEnabled(true);
    const started = await playAdminNotificationSound(true);
    setSoundEnabled(started);
    setAdminNotificationSoundEnabled(started);
    setSoundError(!started);
  }

  useEffect(() => {
    if (!isAuthenticated) setLocation("/login");
  }, [isAuthenticated, setLocation]);

  useEffect(() => {
    if (!isAuthenticated) return;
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
  }, [isAuthenticated]);

  useEffect(() => {
    if (!selectedNotification?.imageMediaKey) {
      setSelectedImageUrl("");
      setImageError("");
      setImageLoading(false);
      return;
    }
    let cancelled = false;
    let objectUrl = "";
    setSelectedImageUrl("");
    setImageLoading(true);
    setImageError("");
    void (async () => {
      try {
        const token = getAdminToken();
        if (!token) throw new Error("Your admin session is unavailable.");
        const response = await fetch(`/api/notifications/${selectedNotification.id}/image`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) throw new Error("Image could not be loaded.");
        objectUrl = URL.createObjectURL(await response.blob());
        if (!cancelled) setSelectedImageUrl(objectUrl);
      } catch (cause) {
        if (!cancelled) setImageError(cause instanceof Error ? cause.message : "Image could not be loaded.");
      } finally {
        if (!cancelled) setImageLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selectedNotification?.id, selectedNotification?.imageMediaKey]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;

    const checkDeviceRegistration = async () => {
      if (!supportsWebPush()) {
        setPermission("unsupported");
        setDeviceRegistration("unregistered");
        return;
      }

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
  }, [isAuthenticated]);

  if (!isAuthenticated) return null;

  const unreadCount = notifications.filter(item => item.id > lastSeenId).length;

  const enablePush = async () => {
    if (!supportsWebPush()) return;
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
        <header className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <div className="neumorphic relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/15 via-primary/5 to-background ring-1 ring-primary/15 sm:h-14 sm:w-14">
              <BellRing className="h-5 w-5 text-primary sm:h-6 sm:w-6" strokeWidth={2.1} />
              {unreadCount > 0 && (
                <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-card" aria-hidden="true" />
              )}
            </div>
            <div>
              <h1 className="whitespace-nowrap text-xl font-bold text-foreground sm:text-2xl md:text-3xl">Notifications</h1>
              <p className="mt-1 hidden text-sm text-muted-foreground md:block">
                Recent system updates for your loyalty program.
              </p>
            </div>
          </div>
          <div className="neumorphic flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 sm:min-w-24 sm:flex-col sm:gap-0 sm:rounded-2xl sm:px-4 sm:py-2.5 sm:text-right">
            <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground sm:text-[10px]">
              Unread
            </p>
            <p className="text-base font-black text-foreground sm:text-xl">{unreadCount}</p>
          </div>
        </header>

        {!inAndroidWebView && deviceRegistration === "unregistered" && (
          <section className="neumorphic flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="flex items-start gap-3">
              <div className="neumorphic-inset flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/5 text-primary ring-1 ring-primary/10">
                <BellRing className="h-5 w-5" strokeWidth={2.1} />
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
              <h2 className="font-bold text-foreground">{showingDeleted ? "Deleted notifications" : "Recent activity"}</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {showingDeleted ? "Archived notifications are kept here." : "This list refreshes automatically."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isMaster && (
                <div className="inline-flex rounded-full border border-border/60 bg-background/80 p-1">
                  <button type="button" onClick={() => setShowDeleted(false)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${!showDeleted ? "bg-primary text-white" : "text-muted-foreground"}`}>Recent</button>
                  <button type="button" onClick={() => setShowDeleted(true)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${showDeleted ? "bg-primary text-white" : "text-muted-foreground"}`}>Deleted</button>
                </div>
              )}
              <button
                type="button"
                onClick={() => void toggleNotificationSound()}
                aria-pressed={soundEnabled}
                aria-label={soundEnabled ? "Turn notification sound off" : "Enable notification sound"}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  soundEnabled
                    ? "border-primary/30 bg-primary/10 text-primary"
                    : "border-border/60 bg-background/80 text-muted-foreground hover:text-foreground"
                }`}
              >
                {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                {soundEnabled ? "Sound on" : "Enable sound"}
              </button>
              <div className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-background/80 px-2.5 py-1.5 text-xs text-muted-foreground">
                <Clock3 className="h-3.5 w-3.5 text-primary" />
                <span>{(showingDeleted ? deletedNotifications : notifications).length} {(showingDeleted ? deletedNotifications : notifications).length === 1 ? "notification" : "notifications"}</span>
              </div>
            </div>
          </div>
          {soundError && (
            <p role="status" className="text-xs text-destructive">
              Sound could not start in this browser. Check audio settings and try enabling it again.
            </p>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {deletedError && <p role="alert" className="text-sm text-destructive">{deletedError}</p>}

          {(showingDeleted ? deletedLoading : loading) && (showingDeleted ? deletedNotifications : notifications).length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading notifications…
            </div>
          ) : (showingDeleted ? deletedNotifications : notifications).length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="neumorphic-inset mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/5 text-primary/70 ring-1 ring-primary/10">
                <BellRing className="h-6 w-6" strokeWidth={1.9} />
              </div>
              <p className="font-semibold text-foreground">{showingDeleted ? "No deleted notifications" : "No notifications yet"}</p>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                {showingDeleted ? "Notifications archived by the Master Admin will appear here." : "New customer, station, redemption, approval, device, and fuel alerts will appear here."}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {(showingDeleted ? deletedNotifications : notifications).map(item => {
                const isUnread = !showingDeleted && item.id > lastSeenId;
                const date = new Date(item.timestamp);
                const { Icon, tone } = notificationIcons[item.type] ?? {
                  Icon: Bell,
                  tone: "bg-primary/10 text-primary ring-primary/20",
                };
                return (
                  <article
                    key={item.id}
                    data-testid={`article-notification-${item.id}`}
                    className={`neumorphic-inset rounded-2xl p-4 ${
                      isUnread ? "ring-1 ring-primary/25" : ""
                    }`}
                  >
                    <div className="w-full">
                      <button
                        type="button"
                        data-testid={`button-notification-${item.id}`}
                        className="w-full text-left"
                        onClick={() => openNotification(item)}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-start gap-2.5">
                            <div className={`mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-2xl shadow-sm ring-1 ${tone}`} aria-hidden="true">
                              <Icon className="h-[18px] w-[18px]" strokeWidth={2.1} />
                            </div>
                            <div className="min-w-0">
                              <h3 className="font-semibold leading-snug text-foreground">{item.stationName || titleWithoutNotificationEmoji(item)}</h3>
                              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                                {item.message || item.body}
                              </p>
                              {item.imageMediaKey && (
                                <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary">
                                  <ImagePlus className="h-3.5 w-3.5" /> Image attached · view details
                                </span>
                              )}
                              {item.type === "approval_needed" && (
                                <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary">
                                  <ClipboardCheck className="h-3.5 w-3.5" /> Tap to open Approvals
                                </span>
                              )}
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
                      </button>
                      {item.type === "station_message" && (
                        <div className="ml-[52px] mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-foreground/80">
                          {item.customerName && (
                            item.customerId ? (
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 font-semibold text-primary underline-offset-2 hover:underline"
                                onClick={() => openCustomerHistory(item)}
                                aria-label={`View transaction history for ${item.customerName}`}
                              >
                                Customer: {item.customerName} <History className="h-3.5 w-3.5" />
                              </button>
                            ) : (
                              <span>Customer: {item.customerName}</span>
                            )
                          )}
                          {item.pointsAdded != null && (
                            <span>
                              {item.pointsState === "pending" ? "Pending" : "+"}
                              {formatPoints(item.pointsAdded)} pts
                            </span>
                          )}
                          {item.currentPoints != null && <span>Current points: {formatPoints(item.currentPoints)}</span>}
                          {item.staffName && <span>Staff: {item.staffName}</span>}
                        </div>
                      )}
                      {isMaster && !showingDeleted && (
                        <div className="mt-2 flex justify-end">
                          <button
                            type="button"
                            title="Move notification to Deleted"
                            aria-label={`Delete notification from ${item.stationName || titleWithoutNotificationEmoji(item)}`}
                            disabled={deletingId === item.id}
                            onClick={() => void archiveNotificationItem(item)}
                            className="grid h-9 w-9 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                          >
                            {deletingId === item.id
                              ? <Loader2 className="h-4 w-4 animate-spin" />
                              : <Trash2 className="h-4 w-4" />}
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
      {selectedNotification && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelectedNotification(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="notification-detail-title"
            className="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-3xl bg-card p-5 shadow-2xl sm:p-7"
          >
            <header className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-primary">Station message</p>
                <h2 id="notification-detail-title" className="mt-1 text-xl font-bold text-foreground">
                  {selectedNotification.stationName || titleWithoutNotificationEmoji(selectedNotification)}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close notification details"
                onClick={() => setSelectedNotification(null)}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-background text-muted-foreground hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </header>
            <p className="mt-5 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
              {selectedNotification.message || selectedNotification.body}
            </p>
            {selectedNotification.type === "station_message" && (
              <>
                {selectedNotification.customerName ||
                selectedNotification.pointsAdded != null ||
                selectedNotification.currentPoints != null ||
                selectedNotification.staffName ? (
                  <dl className="mt-5 grid grid-cols-1 gap-3 rounded-2xl bg-secondary/50 p-4 sm:grid-cols-2">
                    <div>
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Station</dt>
                      <dd className="mt-1 text-sm font-semibold text-foreground">
                        {selectedNotification.stationName || "Not recorded"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Customer</dt>
                      <dd className="mt-1 text-sm font-semibold text-foreground">
                        {selectedNotification.customerName && selectedNotification.customerId ? (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
                            onClick={() => openCustomerHistory(selectedNotification)}
                            aria-label={`View transaction history for ${selectedNotification.customerName}`}
                          >
                            {selectedNotification.customerName}
                            <History className="h-3.5 w-3.5" />
                          </button>
                        ) : selectedNotification.customerName || "Not recorded"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        {selectedNotification.pointsState === "pending" ? "Points pending approval" : "Points added"}
                      </dt>
                      <dd className="mt-1 text-sm font-semibold text-foreground">
                        {selectedNotification.pointsAdded != null
                          ? `${formatPoints(selectedNotification.pointsAdded)} points`
                          : "Not recorded"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Current points at notification
                      </dt>
                      <dd className="mt-1 text-sm font-semibold text-foreground">
                        {selectedNotification.currentPoints != null
                          ? formatPoints(selectedNotification.currentPoints)
                          : "Not recorded"}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Staff</dt>
                      <dd className="mt-1 text-sm font-semibold text-foreground">
                        {selectedNotification.staffName || "Not recorded"}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="mt-5 rounded-xl bg-secondary/50 p-3 text-sm text-muted-foreground">
                    Earn details were not saved for this older notification.
                  </p>
                )}
              </>
            )}
            {selectedNotification.imageMediaKey && (
              <div className="mt-5">
                {imageLoading && <p className="text-sm text-muted-foreground">Loading image…</p>}
                {imageError && <p role="alert" className="text-sm text-destructive">{imageError}</p>}
                {selectedImageUrl && (
                  <img
                    src={selectedImageUrl}
                    alt={`Attachment from ${selectedNotification.stationName || "station"}`}
                    className="max-h-[55dvh] w-full rounded-2xl object-contain"
                  />
                )}
              </div>
            )}
            <time className="mt-5 block text-xs text-muted-foreground">
              {new Date(selectedNotification.timestamp).toLocaleString()}
            </time>
          </section>
        </div>
      )}
      {historyCustomer && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setHistoryCustomer(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="customer-history-title"
            className="max-h-[90dvh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-card p-5 shadow-2xl sm:p-7"
          >
            <header className="mb-5 flex items-start justify-between gap-4">
              <div>
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-primary">
                  <History className="h-4 w-4" /> Customer
                </p>
                <h2 id="customer-history-title" className="mt-1 text-xl font-bold text-foreground">
                  {historyCustomer.customerName || "Transaction history"}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  All recorded transactions for this customer
                </p>
              </div>
              <button
                type="button"
                aria-label="Close customer transaction history"
                onClick={() => setHistoryCustomer(null)}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-background text-muted-foreground hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </header>

            {historyQuery.data?.length ? (
              <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-secondary/50 px-4 py-3">
                <span className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
                  <History className="h-4 w-4 text-primary" /> Latest recorded balance
                </span>
                <strong className="font-mono text-primary">
                  {formatPoints(Number(historyQuery.data[0].balanceAfter))} pts
                </strong>
              </div>
            ) : null}

            <div className="space-y-3">
              {historyQuery.isLoading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading transaction history…
                </div>
              ) : historyQuery.isError ? (
                <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-center text-sm text-destructive">
                  Could not load this customer’s transaction history.
                  <button
                    type="button"
                    onClick={() => void historyQuery.refetch()}
                    className="ml-2 font-bold underline"
                  >
                    Try again
                  </button>
                </div>
              ) : !historyQuery.data?.length ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  No transaction history found for this customer.
                </p>
              ) : (
                historyQuery.data.map(transaction => {
                  const isEarn = transaction.type === "earn";
                  const points = Math.abs(Number(transaction.pointsEarned));
                  return (
                    <article
                      key={transaction.id}
                      className="rounded-2xl border border-border/60 bg-card/70 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <strong className="text-sm text-foreground">
                          {isEarn ? "Points earned" : "Points redeemed"}
                        </strong>
                        <strong className={`font-mono ${isEarn ? "text-emerald-600" : "text-red-600"}`}>
                          {isEarn ? "+" : "−"}{formatPoints(points)} pts
                        </strong>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {new Date(transaction.createdAt).toLocaleString()}
                      </p>
                      {transaction.fuelType && (
                        <p className="mt-2 text-xs text-muted-foreground">
                          Fuel: {transaction.fuelType}
                          {transaction.amount != null ? ` · Amount: ${transaction.amount}` : ""}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" />
                          {transaction.stationName || `Station ${transaction.stationId}`}
                        </span>
                        <span>Staff: {transaction.staffName || "—"}</span>
                        <span>
                          Balance after:{" "}
                          <strong className="text-foreground">
                            {formatPoints(Number(transaction.balanceAfter))} pts
                          </strong>
                        </span>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        </div>
      )}
    </Layout>
  );
}
