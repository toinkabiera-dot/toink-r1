//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { RefreshCw } from 'lucide-react';
import { getStationAccessToken, getStationSession, tryRefreshSession, clearStationSession } from '@/lib/session';
import { LegalFooter } from '@/components/LegalFooter';
import { ApkUpdatePrompt } from '@/components/ApkUpdatePrompt';
import { syncOfflineEarns } from '@/lib/offline-sync';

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

      if (session.sessionId) {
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
        // No usable server session identifier; leave the current route unchanged.
        if (!cancelled) {
          setInitializing(false);
          if (location === '/login') setLocation('/dashboard');
        }
      }
    }

    init();
    return () => { cancelled = true; };
  }, []); // Run once on mount

  // Keep an open PWA session fresh as well as refreshing on app launch.
  useEffect(() => {
    const refreshIfDue = () => {
      if (document.visibilityState === 'visible') {
        void getStationAccessToken();
      }
    };
    const timer = window.setInterval(refreshIfDue, 8 * 60 * 1000);
    document.addEventListener('visibilitychange', refreshIfDue);
    window.addEventListener('pageshow', refreshIfDue);
    window.addEventListener('online', refreshIfDue);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfDue);
      window.removeEventListener('pageshow', refreshIfDue);
      window.removeEventListener('online', refreshIfDue);
    };
  }, []);

  useEffect(() => {
    const sync = () => {
      const session = getStationSession();
      if (navigator.onLine && session) void syncOfflineEarns(session.stationId).catch(() => {});
    };
    window.addEventListener('online', sync);
    window.addEventListener('pageshow', sync);
    sync();
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('pageshow', sync);
    };
  }, []);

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

  useEffect(() => {
    const handleSessionExpired = () => setLocation('/login');
    window.addEventListener('station-session-expired', handleSessionExpired);
    return () => window.removeEventListener('station-session-expired', handleSessionExpired);
  }, [setLocation]);

  function handleRefresh() {
    setSpinning(true);
    setTimeout(() => window.location.reload(), 300);
  }

  // ── Splash / loading screen ───────────────────────────────────────────────
  if (initializing) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-background gap-5">
        <div className="neumorphic w-24 h-24 rounded-full flex items-center justify-center">
          <img src={`${import.meta.env.BASE_URL}r1-mobile-header-logo.png`} alt="R1 Loyalty" className="w-16 h-16 object-contain animate-pulse" />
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
      <ApkUpdatePrompt />
      {location !== '/login' && location !== '/' && <LegalFooter />}

      {/* Small refresh button — bottom-right corner */}
      <button
        onClick={handleRefresh}
        aria-label="Refresh app"
        className="mobile-refresh-fab fixed bottom-24 right-4 z-50 w-12 h-12 flex items-center justify-center bg-card rounded-2xl shadow-neumorphic text-muted-foreground hover:text-primary transition-colors"
      >
        <RefreshCw className={`w-4 h-4 ${spinning ? 'animate-spin' : ''}`} />
      </button>
    </div>
  );
}
