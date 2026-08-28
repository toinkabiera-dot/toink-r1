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
 * Returns null if the token is missing, tampered, or expired.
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
  username: string;
  accountType: "master" | "sub";
  fullName: string;
  allowedStations: number[];
  permissions: Record<string, boolean>;
}

/** Issue a signed JWT for an admin account. Expires in 30 days. */
export function signAdminToken(payload: AdminTokenPayload): string {
  return jwt.sign(payload, SECRET!, { expiresIn: "30d" });
}

/**
 * Verify an admin JWT and return its payload.
 * Returns null if the token is missing, tampered, or expired.
 */
export function verifyAdminToken(token: string): AdminTokenPayload | null {
  try {
    const p = jwt.verify(token, SECRET!) as jwt.JwtPayload & AdminTokenPayload;
    if (typeof p.adminId !== "number" || !p.username) return null;
    return {
      adminId: p.adminId,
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
