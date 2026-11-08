//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useEffect, useState } from "react";
import { useLocation } from "wouter";

const ADMIN_TOKEN_KEY = "admin_token";
const ADMIN_SESSION_KEY = "admin_session";

export interface AdminSession {
  adminId?: number;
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
}

export function removeAdminToken() {
  localStorage.removeItem(ADMIN_TOKEN_KEY);
  localStorage.removeItem(ADMIN_SESSION_KEY);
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
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  const logout = () => {
    const token = getAdminToken();
    removeAdminToken();
    setTokenState(null);
    setLocation("/login");
    if (token) {
      void fetch("/api/auth/admin-logout", {
        method: "POST",
        keepalive: true,
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {
        // Offline logout still clears this device's local session.
      });
    }
  };

  return {
    isAuthenticated: !!token,
    token,
    adminId: session.adminId,
    logout,
    isMaster: session.isMaster,
    fullName: session.fullName,
    allowedStations: session.allowedStations,
    permissions: session.permissions,
  };
}
