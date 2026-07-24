import { useState, useEffect, useCallback, useRef } from "react";
import { Bell, X, CheckCheck } from "lucide-react";
import { initFCM, listenForegroundMessages, type FCMMessage } from "@/lib/fcm";
import { useAuth } from "@/lib/auth";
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

function NotificationItem({ msg }: { msg: FCMMessage }) {
  return (
    <div className="neumorphic-inset rounded-2xl px-3 py-2.5 space-y-0.5">
      <div className="flex items-center gap-1.5">
        <span className="text-base leading-none">{eventEmoji(msg.type)}</span>
        <p className="font-semibold text-sm text-foreground leading-tight">{msg.title}</p>
      </div>
      <p className="text-xs text-muted-foreground leading-relaxed">{msg.body}</p>
      <p className="text-[10px] text-muted-foreground/50">
        {new Date(msg.timestamp).toLocaleTimeString()}
      </p>
    </div>
  );
}

export function NotificationCenter() {
  const { isMaster } = useAuth();
  const [location] = useLocation();
  const [notifications, setNotifications] = useState<FCMMessage[]>([]);
  const [open, setOpen] = useState(false);
  const [popup, setPopup] = useState<FCMMessage | null>(null);
  const popupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const push = useCallback((msg: FCMMessage) => {
    setNotifications((prev) => [msg, ...prev].slice(0, 50));
    setPopup(msg);
    if (popupTimer.current) clearTimeout(popupTimer.current);
    popupTimer.current = setTimeout(() => setPopup(null), 6000);
  }, []);

  useEffect(() => {
    if (!isMaster || location !== "/dashboard") return;
    initFCM();
    const unsub = listenForegroundMessages(push);
    return unsub;
  }, [isMaster, location, push]);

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

  if (!isMaster || location !== "/dashboard") return null;

  const unread = notifications.length;

  return (
    <>
      {/* ── Bell button ─────────────────────────────────────────────────────── */}
      <div ref={panelRef} className="fixed top-4 right-4 z-50 flex flex-col items-end gap-2">
        <button
          onClick={() => setOpen((v) => !v)}
          className="relative w-11 h-11 rounded-2xl neumorphic flex items-center justify-center text-foreground hover:text-primary transition-colors"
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
          <div className="w-80 neumorphic rounded-3xl p-4 space-y-2 shadow-2xl max-h-[70vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-foreground text-sm">Notifications</h3>
              <button
                onClick={() => { setNotifications([]); setOpen(false); }}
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
                {notifications.map((n, i) => (
                  <NotificationItem key={`${n.timestamp}-${i}`} msg={n} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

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
