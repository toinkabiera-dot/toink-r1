import type { Request, Response } from "express";

const AUTH_COOKIE_MAX_AGE = 30 * 24 * 60 * 60 * 1000;
const AUTH_COOKIE_PATH = "/api/auth";

export type AuthCookieScope = "admin" | "station";

export function authCookieName(scope: AuthCookieScope, sessionId: number): string {
  if (!Number.isSafeInteger(sessionId) || sessionId <= 0) {
    throw new Error("Invalid authentication session ID");
  }
  return `r1_${scope}_refresh_${sessionId}`;
}

export function readAuthCookie(req: Request, scope: AuthCookieScope, sessionId: number): string | null {
  const name = authCookieName(scope, sessionId);
  const cookieHeader = req.headers.cookie ?? "";
  for (const pair of cookieHeader.split(";")) {
    const separator = pair.indexOf("=");
    if (separator < 0 || pair.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(pair.slice(separator + 1).trim()) || null;
    } catch {
      return null;
    }
  }
  return null;
}

export function setAuthCookie(res: Response, scope: AuthCookieScope, sessionId: number, token: string): void {
  res.cookie(authCookieName(scope, sessionId), token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: AUTH_COOKIE_MAX_AGE,
    path: AUTH_COOKIE_PATH,
  });
}

export function clearAuthCookie(res: Response, scope: AuthCookieScope, sessionId: number): void {
  res.clearCookie(authCookieName(scope, sessionId), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: AUTH_COOKIE_PATH,
  });
}

export function requestSessionId(req: Request, headerName: string): number | null {
  const value = req.get(headerName);
  if (!value || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}
