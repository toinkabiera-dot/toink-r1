//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useEffect, useState } from "react";
import { useLocation } from "wouter";

const LEGACY_ADMIN_TOKEN_KEY = "admin_token";
const LEGACY_ADMIN_SESSION_KEY = "admin_session";
const LEGACY_ADMIN_REFRESH_TOKEN_KEY = "admin_refresh_token";
const LEGACY_ADMIN_LAST_REFRESH_KEY = "admin_last_refresh_at";
const ACTIVE_ADMIN_SESSION_KEY = "admin_active_session_id";
const LAST_ADMIN_SESSION_KEY = "admin_last_session_id";
const ADMIN_AUTH_CHANGE_EVENT = "admin-auth-change";
const accessTokens = new Map<string, string>();

const sessionStorageKey = (name: string, sessionId: string) => `${name}:${sessionId}`;

function getActiveAdminSessionId(): string | null {
  const tabSession = sessionStorage.getItem(ACTIVE_ADMIN_SESSION_KEY);
  if (tabSession) return tabSession;

  const legacyToken = localStorage.getItem(LEGACY_ADMIN_TOKEN_KEY);
  const legacySessionId = readAdminTokenClaims(legacyToken)?.sessionId;
  if (legacySessionId) {
    const id = String(legacySessionId);
    for (const [legacyKey, scopedKey] of [
      [LEGACY_ADMIN_TOKEN_KEY, "admin_token"],
      [LEGACY_ADMIN_SESSION_KEY, "admin_session"],
      [LEGACY_ADMIN_REFRESH_TOKEN_KEY, "admin_refresh_token"],
      [LEGACY_ADMIN_LAST_REFRESH_KEY, "admin_last_refresh_at"],
    ]) {
      const value = localStorage.getItem(legacyKey);
      if (value !== null) localStorage.setItem(sessionStorageKey(scopedKey, id), value);
      localStorage.removeItem(legacyKey);
    }
    sessionStorage.setItem(ACTIVE_ADMIN_SESSION_KEY, id);
    localStorage.setItem(LAST_ADMIN_SESSION_KEY, id);
    return id;
  }

  const lastSessionId = localStorage.getItem(LAST_ADMIN_SESSION_KEY);
  if (lastSessionId && localStorage.getItem(sessionStorageKey("admin_session", lastSessionId))) {
    sessionStorage.setItem(ACTIVE_ADMIN_SESSION_KEY, lastSessionId);
    return lastSessionId;
  }
  return null;
}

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
  const id = getActiveAdminSessionId();
  if (!id) return null;
  const persisted = localStorage.getItem(sessionStorageKey("admin_token", id));
  if (persisted) {
    accessTokens.set(id, persisted);
    return persisted;
  }
  return accessTokens.get(id) ?? null;
}

export function setAdminToken(token: string) {
  const id = readAdminTokenClaims(token)?.sessionId;
  if (id) {
    const sessionId = String(id);
    sessionStorage.setItem(ACTIVE_ADMIN_SESSION_KEY, sessionId);
    localStorage.setItem(LAST_ADMIN_SESSION_KEY, sessionId);
    accessTokens.set(sessionId, token);
    localStorage.setItem(sessionStorageKey("admin_token", sessionId), token);
  }
  notifyAdminAuthChange();
}

export function getAdminRefreshToken() {
  const id = getActiveAdminSessionId();
  if (!id) return null;
  return localStorage.getItem(sessionStorageKey("admin_refresh_token", id)) ?? "refresh-cookie-available";
}

export function setAdminCredentials(token: string, refreshToken?: string) {
  const id = readAdminTokenClaims(token)?.sessionId;
  if (!id) throw new Error("Admin access token is missing its session ID.");
  const sessionId = String(id);
  sessionStorage.setItem(ACTIVE_ADMIN_SESSION_KEY, sessionId);
  localStorage.setItem(LAST_ADMIN_SESSION_KEY, sessionId);
  accessTokens.set(sessionId, token);
  localStorage.setItem(sessionStorageKey("admin_token", sessionId), token);
  if (refreshToken) localStorage.setItem(sessionStorageKey("admin_refresh_token", sessionId), refreshToken);
  localStorage.setItem(sessionStorageKey("admin_last_refresh_at", sessionId), String(Date.now()));
  notifyAdminAuthChange();
}

/** Save both mobile-independent Admin credentials under this session ID. */
export function saveAuthToken(token: string, refreshToken: string) {
  setAdminCredentials(token, refreshToken);
}

export function getAdminSession(): AdminSession {
  try {
    const id = getActiveAdminSessionId();
    const raw = id
      ? localStorage.getItem(sessionStorageKey("admin_session", id))
      : localStorage.getItem(LEGACY_ADMIN_SESSION_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return DEFAULT_MASTER_SESSION;
}

export function setAdminSession(session: AdminSession) {
  const id = getActiveAdminSessionId();
  if (id) localStorage.setItem(sessionStorageKey("admin_session", id), JSON.stringify(session));
  notifyAdminAuthChange();
}

export function removeAdminToken() {
  const id = getActiveAdminSessionId();
  if (id) {
    const refreshToken = localStorage.getItem(sessionStorageKey("admin_refresh_token", id));
    void fetch("/api/auth/admin-logout", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "x-admin-session-id": id },
      ...(refreshToken ? { body: JSON.stringify({ refreshToken }) } : {}),
      keepalive: true,
    }).catch(() => {});
    accessTokens.delete(id);
    localStorage.removeItem(sessionStorageKey("admin_token", id));
    localStorage.removeItem(sessionStorageKey("admin_session", id));
    localStorage.removeItem(sessionStorageKey("admin_refresh_token", id));
    localStorage.removeItem(sessionStorageKey("admin_last_refresh_at", id));
    if (localStorage.getItem(LAST_ADMIN_SESSION_KEY) === id) {
      localStorage.removeItem(LAST_ADMIN_SESSION_KEY);
    }
    sessionStorage.removeItem(ACTIVE_ADMIN_SESSION_KEY);
  }
  localStorage.removeItem(LEGACY_ADMIN_TOKEN_KEY);
  localStorage.removeItem(LEGACY_ADMIN_SESSION_KEY);
  localStorage.removeItem(LEGACY_ADMIN_REFRESH_TOKEN_KEY);
  localStorage.removeItem(LEGACY_ADMIN_LAST_REFRESH_KEY);
  notifyAdminAuthChange();
}

export function logoutUser() {
  removeAdminToken();
}

function notifyAdminAuthChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(ADMIN_AUTH_CHANGE_EVENT));
  }
}

interface AdminTokenClaims {
  sessionId?: number;
  accountType?: "master" | "sub";
  exp?: number;
}

function readAdminTokenClaims(token: string | null): AdminTokenClaims | null {
  if (!token) return null;
  try {
    const encodedPayload = token.split('.')[1];
    return JSON.parse(atob(encodedPayload.replace(/-/g, '+').replace(/_/g, '/'))) as AdminTokenClaims;
  } catch {
    return null;
  }
}

function accessTokenExpiresSoon(token: string | null): boolean {
  const exp = readAdminTokenClaims(token)?.exp;
  return typeof exp !== "number" || exp * 1000 <= Date.now() + 10 * 60 * 1000;
}

const refreshInFlight = new Map<string, Promise<boolean>>();

async function withAdminRefreshLock<T>(sessionKey: string, callback: () => Promise<T>): Promise<T | undefined> {
  const lockName = `r1-admin-session-refresh-${sessionKey}`;
  if (typeof navigator !== "undefined" && navigator.locks) {
    return navigator.locks.request(lockName, callback);
  }

  // Fallback for browsers without Web Locks: use a per-session localStorage
  // lease to serialize tabs. The lease covers the bounded retry sequence.
  const lockKey = `admin_refresh_lock:${sessionKey}`;
  const owner = `${Date.now()}-${Math.random()}`;
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    let lease: { owner?: string; expiresAt?: number } | null = null;
    try {
      lease = JSON.parse(localStorage.getItem(lockKey) ?? "null");
    } catch {}
    if (!lease || !lease.expiresAt || lease.expiresAt <= Date.now()) {
      localStorage.setItem(lockKey, JSON.stringify({ owner, expiresAt: Date.now() + 60_000 }));
      let savedOwner: string | undefined;
      try {
        savedOwner = (JSON.parse(localStorage.getItem(lockKey) ?? "null") as { owner?: string })?.owner;
      } catch {}
      if (savedOwner === owner) {
        try {
          return await callback();
        } finally {
          try {
            const currentOwner = (JSON.parse(localStorage.getItem(lockKey) ?? "null") as { owner?: string })?.owner;
            if (currentOwner === owner) localStorage.removeItem(lockKey);
          } catch {}
        }
      }
    }
    await sleep(100);
  }
  return undefined;
}

function logRefreshAttempt(accountType: string, result: string, errorType?: string) {
  console.info("[admin-auth] refresh", {
    timestamp: new Date().toISOString(),
    accountType,
    result,
    ...(errorType ? { errorType } : {}),
  });
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function requestRefreshWithRetry(sessionId: string, accountType: string, legacyRefreshToken?: string): Promise<Response | null> {
  const retryDelays = [0, 2000, 5000, 15000];
  for (let attempt = 0; attempt < retryDelays.length; attempt++) {
    if (retryDelays[attempt]) await sleep(retryDelays[attempt]);
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      logRefreshAttempt(accountType, "paused-offline", "network");
      return null;
    }
    try {
      const response = await fetch("/api/auth/admin-refresh", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "x-admin-session-id": sessionId },
        ...(legacyRefreshToken ? { body: JSON.stringify({ refreshToken: legacyRefreshToken }) } : {}),
      });
      if (response.status < 500 || attempt === retryDelays.length - 1) return response;
      logRefreshAttempt(accountType, `retry-${attempt + 1}`, `http-${response.status}`);
    } catch (error) {
      const errorType = error instanceof Error ? error.name : "network";
      logRefreshAttempt(accountType, `retry-${attempt + 1}`, errorType);
      if (attempt === retryDelays.length - 1) return null;
    }
  }
  return null;
}

/** Rotate the current admin refresh token; network errors never clear credentials. */
export async function tryRefreshAdminSession(): Promise<boolean> {
  const token = getAdminToken();
  const sessionId = getActiveAdminSessionId();
  if (!sessionId) return false;
  const claims = readAdminTokenClaims(token);
  const sessionKey = String(claims?.sessionId ?? sessionId);
  const accountType = claims?.accountType ?? (getAdminSession().isMaster ? "master" : "sub");
  const refreshToken = localStorage.getItem(sessionStorageKey("admin_refresh_token", sessionId)) ?? undefined;
  const activeRequest = refreshInFlight.get(sessionKey);
  if (activeRequest) return activeRequest;

  const request = (async () => {
    const lockedResult = await withAdminRefreshLock(sessionKey, async () => {
      logRefreshAttempt(accountType, "started");

      const response = await requestRefreshWithRetry(sessionId, accountType, refreshToken);
      if (!response) return false;
      if (response.status === 401 || response.status === 403) {
        logRefreshAttempt(accountType, "rejected", `http-${response.status}`);
        removeAdminToken();
        return false;
      }
      if (!response.ok) {
        logRefreshAttempt(accountType, "failed", `http-${response.status}`);
        return false;
      }

      try {
        const result = await response.json() as {
          token?: string;
          refreshToken?: string;
          isMaster?: boolean;
          fullName?: string;
          allowedStations?: number[];
          permissions?: Record<string, boolean>;
        };
        if (!result.token || !result.refreshToken) {
          logRefreshAttempt(accountType, "failed", "invalid-response");
          return false;
        }

        setAdminCredentials(result.token, result.refreshToken);
        setAdminSession({
          isMaster: result.isMaster ?? true,
          fullName: result.fullName ?? "HQ Admin",
          allowedStations: result.allowedStations ?? [],
          permissions: result.permissions ?? {},
        });
        logRefreshAttempt(result.isMaster === false ? "sub" : "master", "success");
        return true;
      } catch (error) {
        logRefreshAttempt(accountType, "failed", error instanceof Error ? error.name : "response");
        return false;
      }
    });
    return lockedResult ?? false;
  })();

  refreshInFlight.set(sessionKey, request);
  try {
    return await request;
  } finally {
    if (refreshInFlight.get(sessionKey) === request) refreshInFlight.delete(sessionKey);
  }
}

/** Return a current admin access JWT, rotating the refresh token before expiry. */
export async function getAdminAccessToken(): Promise<string | null> {
  const token = getAdminToken();
  const id = getActiveAdminSessionId();
  if (!id) return token;
  const lastRefresh = Number(
    id ? localStorage.getItem(sessionStorageKey("admin_last_refresh_at", id)) ?? 0 : 0,
  );
  const refreshDue =
    !lastRefresh ||
    Date.now() - lastRefresh >= 45 * 60 * 1000 ||
    !token ||
    (readAdminTokenClaims(token)?.exp ?? 0) * 1000 <= Date.now() + 8 * 60 * 1000;
  if (refreshDue) await tryRefreshAdminSession();
  return getAdminToken();
}

export async function getAuthToken(): Promise<string | null> {
  return getAdminAccessToken();
}

export async function validateAndRefreshToken(): Promise<boolean> {
  return !!(await getAdminAccessToken());
}

let maintenanceStarted = false;
let maintenanceTimer: ReturnType<typeof setTimeout> | undefined;

/** Periodically checks session freshness and resumes immediately after tab/network wake. */
export function startAdminSessionMaintenance() {
  if (maintenanceStarted || typeof window === "undefined") return;
  maintenanceStarted = true;
  const check = async () => {
    const token = getAdminToken();
    if (getAdminRefreshToken() && navigator.onLine) {
      const accessToken = await getAdminAccessToken();
      if (accessToken) {
        try {
          const response = await fetch("/api/auth/admin-session", {
            credentials: "same-origin",
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (response.status === 401 && getAdminRefreshToken()) {
            await tryRefreshAdminSession();
          } else if (!response.ok && response.status >= 500) {
            logRefreshAttempt(readAdminTokenClaims(accessToken)?.accountType ?? "unknown", "heartbeat-failed", `http-${response.status}`);
          }
        } catch (error) {
          logRefreshAttempt(
            readAdminTokenClaims(accessToken)?.accountType ?? "unknown",
            "heartbeat-failed",
            error instanceof Error ? error.name : "network",
          );
        }
      }
    }
    maintenanceTimer = setTimeout(check, 8 * 60 * 1000);
  };
  const resume = () => {
    if (maintenanceTimer) clearTimeout(maintenanceTimer);
    void check();
  };
  window.addEventListener("online", resume);
  window.addEventListener("focus", resume);
  window.addEventListener("pageshow", resume);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") resume();
  });
  void check();
}

startAdminSessionMaintenance();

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
