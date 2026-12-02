//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
// ── Session types ────────────────────────────────────────────────────────────

export interface StationSession {
  stationId: number;
  stationName: string;
  /** Short-lived access JWT (60 min). Used as Bearer token on API calls. */
  token: string;
  /** Rotating refresh token without an inactivity expiry. Stored in localStorage. */
  refreshToken?: string;
  deviceId?: string;
}

export interface StaffSession {
  staffId: number;
  staffName: string;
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
  localStorage.setItem('stationSession', JSON.stringify(session));
};

export const clearStationSession = () => {
  localStorage.removeItem('stationSession');
};

// ── Refresh-token flow ────────────────────────────────────────────────────────
// Called on every app open (Layout mount). Uses the stored refresh token to get
// a fresh access JWT. If the session was force-loggedout, the server returns 401
// and we clear the session so the user lands on the login screen.

let refreshInFlight: Promise<boolean> | null = null;

export function tryRefreshSession(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = refreshSessionOnce().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

async function refreshSessionOnce(): Promise<boolean> {
  const session = getStationSession();
  if (!session?.refreshToken) return false;

  try {
    const res = await fetch('/api/auth/station-refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        refreshToken: session.refreshToken,
        deviceId: session.deviceId,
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
      ...session,
      token: data.accessToken,
      refreshToken: data.refreshToken,
    });
    return true;
  } catch {
    // Network error — keep existing session (might still work offline)
    return false;
  }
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
    const { firebaseAuth } = await import('./firebase');
    if (firebaseAuth) {
      const { signOut } = await import('firebase/auth');
      await signOut(firebaseAuth);
    }
  } catch {
    // Best-effort — don't block logout if Firebase is unavailable
  }

  clearStationSession();
}

// ── Staff session (localStorage — persists across tab closes and app restarts) ──

export const getStaffSession = (): StaffSession | null => {
  try {
    const data = localStorage.getItem('staffSession');
    return data ? JSON.parse(data) : null;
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
