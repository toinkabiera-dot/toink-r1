//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { RefreshCw } from 'lucide-react';
import { getStationSession, tryRefreshSession, clearStationSession } from '@/lib/session';

export function Layout({ children }: { children: React.ReactNode }) {
  const [location, setLocation] = useLocation();
  const [spinning, setSpinning] = useState(false);
  /**
   * "initializing" is true while we verify the stored session on every app open.
   * We show a splash screen instead of a flash of protected content or a premature
   * redirect to login before the refresh attempt completes.
   */
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      const session = getStationSession();

      if (!session) {
        // No local session at all — go straight to login
        if (!cancelled) {
          setInitializing(false);
          if (location !== '/login') setLocation('/login');
        }
        return;
      }

      if (session.refreshToken) {
        const ok = await tryRefreshSession();
        if (!cancelled) {
          if (!ok && !getStationSession()) {
            setLocation('/login');
          } else if (location === '/login') {
            setLocation('/dashboard');
          }
          setInitializing(false);
        }
      } else {
        // Old-format session without a refreshToken (pre-upgrade) — trust as-is
        if (!cancelled) {
          setInitializing(false);
          if (location === '/login') setLocation('/dashboard');
        }
      }
    }

    init();
    return () => { cancelled = true; };
  }, []); // Run once on mount

  // Keep the 60-minute access JWT fresh while the app stays open. Failed
  // refreshes caused by offline connectivity leave the saved session intact.
  useEffect(() => {
    const refreshWhenOnline = () => {
      if (navigator.onLine && getStationSession()?.refreshToken) {
        void tryRefreshSession();
      }
    };
    const interval = window.setInterval(refreshWhenOnline, 45 * 60 * 1000);
    window.addEventListener("online", refreshWhenOnline);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("online", refreshWhenOnline);
    };
  }, []);

  // Keep the device's last-ping timestamp current while the station app is open.
  // Online status is separate from whether its long-lived session still exists.
  useEffect(() => {
    if (initializing) return;

    const sendHeartbeat = () => {
      const session = getStationSession();
      if (!navigator.onLine || !session?.deviceId || !session.token) return;

      void fetch("/api/devices/heartbeat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({ deviceId: session.deviceId }),
      }).catch(() => {
        // A missed heartbeat should not interrupt station work.
      });
    };
    const resumeAndPing = async () => {
      const session = getStationSession();
      if (session?.refreshToken) await tryRefreshSession();
      sendHeartbeat();
    };
    const onOnline = () => {
      void resumeAndPing();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void resumeAndPing();
    };

    sendHeartbeat();
    const interval = window.setInterval(sendHeartbeat, 60_000);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [initializing, location]);

  // After init, keep routing consistent when the user navigates
  useEffect(() => {
    if (initializing) return;
    const session = getStationSession();
    if (!session && location !== '/login') {
      setLocation('/login');
    } else if (session && location === '/login') {
      setLocation('/dashboard');
    }
  }, [location, initializing]);

  function handleRefresh() {
    setSpinning(true);
    setTimeout(() => window.location.reload(), 300);
  }

  // ── Splash / loading screen ───────────────────────────────────────────────
  if (initializing) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-background gap-5">
        <div className="neumorphic w-24 h-24 rounded-full flex items-center justify-center">
          <img src="/r1-logo.png?v=20261104-logo" alt="R1 Loyalty" className="w-16 h-16 object-contain animate-pulse" />
        </div>
        <div className="text-center space-y-1">
          <p className="text-base font-black text-foreground">R1 Loyalty</p>
          <p className="text-xs text-muted-foreground">Checking session…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] w-full bg-background text-foreground pb-safe">
      {children}

      {/* Small refresh button — bottom-right corner */}
      <button
        onClick={handleRefresh}
        aria-label="Refresh app"
        className="fixed bottom-24 right-4 z-50 w-10 h-10 flex items-center justify-center bg-card rounded-2xl shadow-neumorphic text-muted-foreground hover:text-primary transition-colors"
      >
        <RefreshCw className={`w-4 h-4 ${spinning ? 'animate-spin' : ''}`} />
      </button>
    </div>
  );
}
