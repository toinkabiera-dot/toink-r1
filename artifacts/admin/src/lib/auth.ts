//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useEffect, useState } from "react";
import { useLocation } from "wouter";

const ADMIN_TOKEN_KEY = "admin_token";
const ADMIN_SESSION_KEY = "admin_session";
const ADMIN_REFRESH_TOKEN_KEY = "admin_refresh_token";
const ADMIN_LAST_REFRESH_KEY = "admin_last_refresh_at";
const ADMIN_AUTH_CHANGE_EVENT = "admin-auth-change";

export interface AdminSession {
  isMaster: boolean;
  fullName: string;
  allowedStations: number[];
  permissions: Record<string, boolean>;
}

// Legacy tokens (stored before sub-account support) default to master access.
const DEFAULT_MASTER_SESSION: AdminSession = {
  isMaster: true,
  fullName: "HQ Admin",
  allowedStations: [],
  permissions: {},
};

export function getAdminToken() {
  return localStorage.getItem(ADMIN_TOKEN_KEY);
}

export function setAdminToken(token: string) {
  localStorage.setItem(ADMIN_TOKEN_KEY, token);
  notifyAdminAuthChange();
}

export function getAdminRefreshToken() {
  return localStorage.getItem(ADMIN_REFRESH_TOKEN_KEY);
}

export function setAdminCredentials(token: string, refreshToken: string) {
  localStorage.setItem(ADMIN_TOKEN_KEY, token);
  localStorage.setItem(ADMIN_REFRESH_TOKEN_KEY, refreshToken);
  localStorage.setItem(ADMIN_LAST_REFRESH_KEY, String(Date.now()));
  notifyAdminAuthChange();
}

export function getAdminSession(): AdminSession {
  try {
    const raw = localStorage.getItem(ADMIN_SESSION_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return DEFAULT_MASTER_SESSION;
}

export function setAdminSession(session: AdminSession) {
  localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
  notifyAdminAuthChange();
}

export function removeAdminToken() {
  localStorage.removeItem(ADMIN_TOKEN_KEY);
  localStorage.removeItem(ADMIN_SESSION_KEY);
  localStorage.removeItem(ADMIN_REFRESH_TOKEN_KEY);
  localStorage.removeItem(ADMIN_LAST_REFRESH_KEY);
  notifyAdminAuthChange();
}

function notifyAdminAuthChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(ADMIN_AUTH_CHANGE_EVENT));
  }
}

function accessTokenExpiresSoon(token: string | null): boolean {
  if (!token) return true;
  try {
    const encodedPayload = token.split('.')[1];
    const payload = JSON.parse(atob(encodedPayload.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.exp !== "number" || payload.exp * 1000 <= Date.now() + 5 * 60 * 1000;
  } catch {
    return true;
  }
}

let refreshInFlight: Promise<boolean> | null = null;

async function withAdminRefreshLock<T>(callback: () => Promise<T>): Promise<T> {
  if (typeof navigator === "undefined" || !navigator.locks) return callback();
  return navigator.locks.request("r1-admin-session-refresh", callback);
}

/** Rotate the current admin refresh token; revoked sessions are cleared locally. */
export async function tryRefreshAdminSession(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  const refreshToken = getAdminRefreshToken();
  if (!refreshToken) return false;

  const request = (async () => {
    return withAdminRefreshLock(async () => {
      const currentRefreshToken = getAdminRefreshToken();
      if (!currentRefreshToken) return false;
      // Another tab may have rotated the shared localStorage token while this
      // tab waited for the browser-wide lock.
      if (currentRefreshToken !== refreshToken) return Boolean(getAdminToken());

      try {
        const response = await fetch("/api/auth/admin-refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken: currentRefreshToken }),
        });

        if (response.status === 401 || response.status === 403) {
          removeAdminToken();
          return false;
        }
        if (!response.ok) return false;

        const result = await response.json() as {
          token?: string;
          refreshToken?: string;
          isMaster?: boolean;
          fullName?: string;
          allowedStations?: number[];
          permissions?: Record<string, boolean>;
        };
        if (!result.token || !result.refreshToken) return false;

        setAdminCredentials(result.token, result.refreshToken);
        setAdminSession({
          isMaster: result.isMaster ?? true,
          fullName: result.fullName ?? "HQ Admin",
          allowedStations: result.allowedStations ?? [],
          permissions: result.permissions ?? {},
        });
        return true;
      } catch {
        // Do not erase a saved session for temporary network/server failures.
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

/** Return a current admin access JWT, rotating the refresh token before expiry. */
export async function getAdminAccessToken(): Promise<string | null> {
  const token = getAdminToken();
  const refreshToken = getAdminRefreshToken();
  if (!refreshToken) return token;

  const lastRefresh = Number(localStorage.getItem(ADMIN_LAST_REFRESH_KEY) ?? 0);
  const refreshDue =
    !lastRefresh ||
    Date.now() - lastRefresh >= 45 * 60 * 1000 ||
    accessTokenExpiresSoon(token);
  if (refreshDue) await tryRefreshAdminSession();
  return getAdminToken();
}

export function useAuth() {
  const [token, setTokenState] = useState<string | null>(getAdminToken());
  const [session, setSessionState] = useState<AdminSession>(getAdminSession());
  const [, setLocation] = useLocation();

  useEffect(() => {
    const handleStorageChange = () => {
      setTokenState(getAdminToken());
      setSessionState(getAdminSession());
    };
    window.addEventListener("storage", handleStorageChange);
    window.addEventListener(ADMIN_AUTH_CHANGE_EVENT, handleStorageChange);
    return () => {
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener(ADMIN_AUTH_CHANGE_EVENT, handleStorageChange);
    };
  }, []);

  const logout = () => {
    const refreshToken = getAdminRefreshToken();
    if (refreshToken) {
      void fetch("/api/auth/admin-logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
        keepalive: true,
      }).catch(() => {});
    }
    removeAdminToken();
    setTokenState(null);
    setLocation("/login");
  };

  return {
    isAuthenticated: !!token,
    token,
    logout,
    isMaster: session.isMaster,
    fullName: session.fullName,
    allowedStations: session.allowedStations,
    permissions: session.permissions,
  };
}
