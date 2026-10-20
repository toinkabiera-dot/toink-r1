//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { clearCachedCustomers } from '@/lib/offline-store';
// ── Session types ────────────────────────────────────────────────────────────

export interface StationSession {
  stationId: number;
  stationName: string;
  /** Short-lived access JWT (60 min). Used as Bearer token on API calls. */
  token: string;
  /** Long-lived opaque refresh token (10 years, auto-renewed). Stored in localStorage. */
  refreshToken?: string;
  deviceId?: string;
  lastRefreshedAt?: number;
}

export interface StaffSession {
  staffId: number;
  staffName: string;
  /** Station where this staff member's PIN was verified online. */
  stationId?: number;
}

// ── Station session (localStorage — survives app close, recents clear) ───────

export const getStationSession = (): StationSession | null => {
  try {
    const data = localStorage.getItem('stationSession');
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
};

export const setStationSession = (session: StationSession) => {
  const next = session.refreshToken && !session.lastRefreshedAt
    ? { ...session, lastRefreshedAt: Date.now() }
    : session;
  localStorage.setItem('stationSession', JSON.stringify(next));
};

export const clearStationSession = () => {
  localStorage.removeItem('stationSession');
  localStorage.removeItem('staffSession');
  void clearCachedCustomers().catch(() => {});
};

// ── Refresh-token flow ────────────────────────────────────────────────────────
// Called on every app open (Layout mount). Uses the stored refresh token to get
// a fresh access JWT. If the session was force-loggedout, the server returns 401
// and we clear the session so the user lands on the login screen.

let refreshInFlight: Promise<boolean> | null = null;

async function withStationRefreshLock<T>(callback: () => Promise<T>): Promise<T> {
  if (typeof navigator === "undefined" || !navigator.locks) return callback();
  return navigator.locks.request("r1-station-session-refresh", callback);
}

export async function tryRefreshSession(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;

  const session = getStationSession();
  if (!session?.refreshToken) return false;

  const request = (async () => {
    return withStationRefreshLock(async () => {
      const currentSession = getStationSession();
      if (!currentSession?.refreshToken) return false;
      // Another tab may have rotated the shared localStorage token while this
      // tab waited for the browser-wide lock.
      if (currentSession.refreshToken !== session.refreshToken) return true;

      try {
        const res = await fetch('/api/auth/station-refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            refreshToken: currentSession.refreshToken,
            deviceId: currentSession.deviceId,
          }),
        });

        if (!res.ok) {
          // Only clear the session when the server explicitly rejected the token
          // (revoked / expired). Transient server errors (5xx) must NOT log out.
          if (res.status === 401 || res.status === 403) {
            clearStationSession();
          }
          return false;
        }

        const data = await res.json() as { accessToken: string; refreshToken: string };
        setStationSession({
          ...currentSession,
          token: data.accessToken,
          refreshToken: data.refreshToken,
          lastRefreshedAt: Date.now(),
        });
        return true;
      } catch {
        // Network error — keep existing session (might still work offline)
        return false;
      }
    });
  })();

  refreshInFlight = request;
  try {
    return await request;
  } finally {
    if (refreshInFlight === request) refreshInFlight = null;
  }
}

function accessTokenExpiresSoon(token: string): boolean {
  try {
    const encodedPayload = token.split('.')[1];
    const payload = JSON.parse(atob(encodedPayload.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now() + 5 * 60 * 1000;
  } catch {
    return true;
  }
}

/** Return a current station access token, refreshing before it expires when possible. */
export async function getStationAccessToken(): Promise<string | null> {
  const session = getStationSession();
  if (!session) return null;

  const refreshDue = Boolean(session.refreshToken) && (
    !session.lastRefreshedAt ||
    Date.now() - session.lastRefreshedAt >= 45 * 60 * 1000 ||
    accessTokenExpiresSoon(session.token)
  );
  if (refreshDue) await tryRefreshSession();

  return getStationSession()?.token ?? null;
}

// ── Server-side logout ────────────────────────────────────────────────────────
// Revokes the refresh token on the server, signs out of Firebase, then clears localStorage.

export async function logoutStation(): Promise<void> {
  const session = getStationSession();

  // 1. Revoke refresh token server-side
  if (session?.refreshToken) {
    try {
      await fetch('/api/auth/station-logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
    } catch {
      // Best-effort — clear locally regardless
    }
  }

  // 2. Sign out of Firebase (clears browserLocalPersistence session)
  try {
    const { signOut } = await import('firebase/auth');
    const { firebaseAuth } = await import('./firebase');
    await signOut(firebaseAuth);
  } catch {
    // Best-effort — don't block logout if Firebase is unavailable
  }

  clearStationSession();
}

// ── Staff session (localStorage — persists across tab closes and app restarts) ──

export const getStaffSession = (stationId?: number): StaffSession | null => {
  try {
    const data = localStorage.getItem('staffSession');
    const session = data ? JSON.parse(data) as StaffSession : null;
    const activeStationId = stationId ?? getStationSession()?.stationId;
    if (activeStationId === undefined || session?.stationId !== activeStationId) return null;
    return session;
  } catch {
    return null;
  }
};

export const setStaffSession = (session: StaffSession) => {
  localStorage.setItem('staffSession', JSON.stringify(session));
};

export const clearStaffSession = () => {
  localStorage.removeItem('staffSession');
};
