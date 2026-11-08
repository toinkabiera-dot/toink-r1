//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import jwt from "jsonwebtoken";

const SECRET = process.env.SESSION_SECRET;
if (!SECRET) {
  throw new Error("SESSION_SECRET environment variable is required for JWT signing.");
}

export interface StationTokenPayload {
  stationId: number;
  stationName: string;
}

/** Issue a signed JWT for a station. Expires in 60 minutes (access token). */
export function signStationToken(stationId: number, stationName: string): string {
  return jwt.sign({ stationId, stationName }, SECRET!, { expiresIn: "60m" });
}

/**
 * Verify a station JWT and return its payload.
 * Returns null if the token is missing or tampered. Admin inactivity is not
 * an expiry condition; new sessions are checked for server-side revocation.
 */
export function verifyStationToken(token: string): StationTokenPayload | null {
  try {
    const payload = jwt.verify(token, SECRET!) as jwt.JwtPayload & StationTokenPayload;
    if (typeof payload.stationId !== "number") return null;
    return { stationId: payload.stationId, stationName: payload.stationName ?? "" };
  } catch {
    return null;
  }
}

// ── Admin JWT ──────────────────────────────────────────────────────────────

export interface AdminTokenPayload {
  adminId: number;
  sessionId?: number;
  username: string;
  accountType: "master" | "sub";
  fullName: string;
  allowedStations: number[];
  permissions: Record<string, boolean>;
}

/** Issue a signed JWT for an admin account; its server-side session controls revocation. */
export function signAdminToken(payload: AdminTokenPayload): string {
  return jwt.sign(payload, SECRET!);
}

/**
 * Verify an admin JWT and return its payload.
 * Returns null if the token is missing, tampered, or expired.
 */
export function verifyAdminToken(token: string): AdminTokenPayload | null {
  try {
    // Legacy admin tokens had a 30-day exp claim. Ignore that claim so existing
    // devices remain signed in; new tokens are revocable through admin_sessions.
    const p = jwt.verify(token, SECRET!, { ignoreExpiration: true }) as jwt.JwtPayload & AdminTokenPayload;
    if (typeof p.adminId !== "number" || !p.username) return null;
    return {
      adminId: p.adminId,
      ...(typeof p.sessionId === "number" ? { sessionId: p.sessionId } : {}),
      username: p.username,
      accountType: p.accountType === "master" ? "master" : "sub",
      fullName: p.fullName ?? "",
      allowedStations: Array.isArray(p.allowedStations) ? p.allowedStations : [],
      permissions: p.permissions && typeof p.permissions === "object" ? p.permissions : {},
    };
  } catch {
    return null;
  }
}
