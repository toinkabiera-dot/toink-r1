//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { clearCachedCustomers } from '@/lib/offline-store';
import { sendAuthTokenToAndroid } from '@/lib/android-bridge';
// ── Session types ────────────────────────────────────────────────────────────

export interface StationSession {
  stationId: number;
  stationName: string;
  sessionId: number;
  token: string;
  refreshToken?: string;
  deviceId?: string;
}

export interface StaffSession {
  staffId: number;
  staffName: string;
  /** Station where this staff member's PIN was verified online. */
  stationId?: number;
}

const accessTokens = new Map<number, string>();
const refreshTokens = new Map<number, string>();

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
    if (saved.refreshToken) refreshTokens.set(sessionId, saved.refreshToken);
    const safe = {
      stationId: saved.stationId,
      stationName: saved.stationName,
      sessionId,
      token: accessTokens.get(sessionId) ?? '',
      ...(refreshTokens.get(sessionId) ? { refreshToken: refreshTokens.get(sessionId) } : {}),
      deviceId: saved.deviceId,
    };
    if (saved.sessionId !== sessionId || saved.token !== safe.token || saved.refreshToken !== safe.refreshToken) {
      localStorage.setItem('stationSession', JSON.stringify(safe));
    }
    return safe;
  } catch {
    return null;
  }
};

export const setStationSession = (session: StationSession) => {
  accessTokens.set(session.sessionId, session.token);
  if (session.refreshToken) refreshTokens.set(session.sessionId, session.refreshToken);
  localStorage.setItem('stationSession', JSON.stringify({
    stationId: session.stationId,
    stationName: session.stationName,
    sessionId: session.sessionId,
    token: session.token,
    ...(session.refreshToken ? { refreshToken: session.refreshToken } : {}),
    deviceId: session.deviceId,
  }));
  sendAuthTokenToAndroid(session.token);
};

/** Save token pair after a session is established; optionally provide its station metadata. */
export function saveAuthToken(
  token: string,
  refreshToken: string,
  sessionDetails?: Omit<StationSession, 'token' | 'refreshToken'>,
) {
  const current = getStationSession();
  const base = current ?? (sessionDetails ? { ...sessionDetails, token: '' } : null);
  if (!base) throw new Error('A station session is required before saving auth tokens.');
  setStationSession({ ...base, ...sessionDetails, token, refreshToken });
}

export const clearStationSession = () => {
  const session = getStationSession();
  if (session) {
    accessTokens.delete(session.sessionId);
    refreshTokens.delete(session.sessionId);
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
  const currentRefreshToken = refreshTokens.get(session.sessionId) ?? session.refreshToken;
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
              ...(currentRefreshToken ? { refreshToken: currentRefreshToken } : {}),
            }),
          });
          if (res.status >= 500) continue;
          if (!res.ok) {
            if (res.status === 401 || res.status === 403) clearStationSession();
            return false;
          }
          const data = await res.json() as { accessToken: string; refreshToken: string };
          if (!data.accessToken || !data.refreshToken) return false;
          setStationSession({ ...session, token: data.accessToken, refreshToken: data.refreshToken });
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

export async function getAuthToken(): Promise<string | null> {
  return getStationAccessToken();
}

export async function validateAndRefreshToken(): Promise<boolean> {
  return !!(await getStationAccessToken());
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
            ...(refreshTokens.get(session.sessionId)
              ? { refreshToken: refreshTokens.get(session.sessionId) }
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

export async function logoutUser(): Promise<void> {
  await logoutStation();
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
