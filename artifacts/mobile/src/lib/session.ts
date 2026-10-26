//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { clearCachedCustomers } from '@/lib/offline-store';
// ── Session types ────────────────────────────────────────────────────────────

export interface StationSession {
  stationId: number;
  stationName: string;
  sessionId: number;
  /** Access JWT exists only in the current page's JavaScript memory. */
  token: string;
  deviceId?: string;
}

export interface StaffSession {
  staffId: number;
  staffName: string;
  /** Station where this staff member's PIN was verified online. */
  stationId?: number;
}

// Persist only identifying metadata. Bearer and refresh tokens remain out of Web Storage.
const accessTokens = new Map<number, string>();
const legacyRefreshTokens = new Map<number, string>();

function tokenSessionId(token?: string): number | undefined {
  if (!token) return undefined;
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return Number.isSafeInteger(payload.sessionId) ? payload.sessionId : undefined;
  } catch {
    return undefined;
  }
}

export const getStationSession = (): StationSession | null => {
  try {
    const raw = localStorage.getItem('stationSession');
    if (!raw) return null;
    const saved = JSON.parse(raw);
    const sessionId = saved.sessionId ?? tokenSessionId(saved.token);
    if (!Number.isSafeInteger(sessionId) || sessionId <= 0) return null;
    if (saved.token) accessTokens.set(sessionId, saved.token);
    if (saved.refreshToken) legacyRefreshTokens.set(sessionId, saved.refreshToken);
    const safe = {
      stationId: saved.stationId,
      stationName: saved.stationName,
      sessionId,
      deviceId: saved.deviceId,
    };
    if (saved.token || saved.refreshToken || saved.sessionId !== sessionId) {
      localStorage.setItem('stationSession', JSON.stringify({
        ...safe,
        ...(saved.refreshToken ? { refreshToken: saved.refreshToken } : {}),
      }));
    }
    return { ...safe, token: accessTokens.get(sessionId) ?? '' };
  } catch {
    return null;
  }
};

export const setStationSession = (session: StationSession) => {
  accessTokens.set(session.sessionId, session.token);
  legacyRefreshTokens.delete(session.sessionId);
  localStorage.setItem('stationSession', JSON.stringify({
    stationId: session.stationId,
    stationName: session.stationName,
    sessionId: session.sessionId,
    deviceId: session.deviceId,
  }));
};

export const clearStationSession = () => {
  const session = getStationSession();
  if (session) {
    accessTokens.delete(session.sessionId);
    legacyRefreshTokens.delete(session.sessionId);
  }
  localStorage.removeItem('stationSession');
  localStorage.removeItem('staffSession');
  void clearCachedCustomers().catch(() => {});
};

// Refresh happens on startup/focus and before the access JWT has 8 minutes left.
const refreshInFlight = new Map<number, Promise<boolean>>();

async function withStationRefreshLock<T>(sessionId: number, callback: () => Promise<T>): Promise<T | undefined> {
  if (typeof navigator !== "undefined" && navigator.locks) {
    return navigator.locks.request(`r1-station-refresh-${sessionId}`, callback);
  }
  const key = `station_refresh_lock:${sessionId}`;
  const owner = `${Date.now()}-${Math.random()}`;
  for (let attempt = 0; attempt < 150; attempt++) {
    let lease: { owner?: string; expiresAt?: number } | null = null;
    try { lease = JSON.parse(localStorage.getItem(key) ?? "null"); } catch {}
    if (!lease || !lease.expiresAt || lease.expiresAt <= Date.now()) {
      localStorage.setItem(key, JSON.stringify({ owner, expiresAt: Date.now() + 60000 }));
      try {
        if ((JSON.parse(localStorage.getItem(key) ?? "null") as { owner?: string }).owner === owner) {
          try { return await callback(); }
          finally {
            try {
              if ((JSON.parse(localStorage.getItem(key) ?? "null") as { owner?: string }).owner === owner) localStorage.removeItem(key);
            } catch {}
          }
        }
      } catch {}
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return undefined;
}

export async function tryRefreshSession(): Promise<boolean> {
  const session = getStationSession();
  if (!session?.sessionId) return false;
  const active = refreshInFlight.get(session.sessionId);
  if (active) return active;
  const legacyRefreshToken = legacyRefreshTokens.get(session.sessionId);
  const request = (async () => {
    const result = await withStationRefreshLock(session.sessionId, async () => {
      for (const delay of [0, 2000, 5000, 15000]) {
        if (delay) await new Promise(resolve => setTimeout(resolve, delay));
        if (!navigator.onLine) return false;
        try {
          const res = await fetch('/api/auth/station-refresh', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'Content-Type': 'application/json',
              'x-station-session-id': String(session.sessionId),
            },
            body: JSON.stringify({
              deviceId: session.deviceId,
              ...(legacyRefreshToken ? { refreshToken: legacyRefreshToken } : {}),
            }),
          });
          if (res.status >= 500) continue;
          if (!res.ok) {
            if (res.status === 401 || res.status === 403) clearStationSession();
            return false;
          }
          const data = await res.json() as { accessToken: string };
          setStationSession({ ...session, token: data.accessToken });
          legacyRefreshTokens.delete(session.sessionId);
          return true;
        } catch {
          if (delay === 15000) return false;
        }
      }
      return false;
    });
    return result ?? false;
  })();
  refreshInFlight.set(session.sessionId, request);
  try { return await request; }
  finally {
    if (refreshInFlight.get(session.sessionId) === request) refreshInFlight.delete(session.sessionId);
  }
}

function accessTokenExpiresSoon(token: string): boolean {
  try {
    const encodedPayload = token.split('.')[1];
    const payload = JSON.parse(atob(encodedPayload.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now() + 8 * 60 * 1000;
  } catch {
    return true;
  }
}

/** Return a current station access token, refreshing before it expires when possible. */
export async function getStationAccessToken(): Promise<string | null> {
  const session = getStationSession();
  if (!session) return null;

  const refreshDue = !session.token || accessTokenExpiresSoon(session.token);
  if (refreshDue) await tryRefreshSession();

  return getStationSession()?.token ?? null;
}

// ── Server-side logout ────────────────────────────────────────────────────────
// Revokes this station session cookie, signs out of Firebase, then clears metadata.

export async function logoutStation(): Promise<void> {
  const session = getStationSession();

  // 1. Revoke refresh token server-side
  if (session?.sessionId) {
    try {
      await fetch('/api/auth/station-logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'x-station-session-id': String(session.sessionId) },
        body: JSON.stringify({
          ...(legacyRefreshTokens.get(session.sessionId)
            ? { refreshToken: legacyRefreshTokens.get(session.sessionId) }
            : {}),
        }),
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
