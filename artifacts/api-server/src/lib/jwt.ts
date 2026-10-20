//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import jwt from "jsonwebtoken";

const SECRET = process.env.SESSION_SECRET;
if (!SECRET) {
  throw new Error("SESSION_SECRET environment variable is required for JWT signing.");
}

export interface StationTokenPayload {
  stationId: number;
  stationName: string;
  sessionId: number;
}

/** Issue a signed JWT bound to its server-side session. Expires in 60 minutes. */
export function signStationToken(stationId: number, stationName: string, sessionId: number): string {
  return jwt.sign({ stationId, stationName, sessionId }, SECRET!, { expiresIn: "60m" });
}

/**
 * Verify a station JWT and return its payload.
 * Returns null if the token is missing, tampered, or expired.
 */
export function verifyStationToken(token: string): StationTokenPayload | null {
  try {
    const payload = jwt.verify(token, SECRET!) as jwt.JwtPayload & StationTokenPayload;
    if (typeof payload.stationId !== "number" || typeof payload.sessionId !== "number") return null;
    return {
      stationId: payload.stationId,
      stationName: payload.stationName ?? "",
      sessionId: payload.sessionId,
    };
  } catch {
    return null;
  }
}

// ── Admin JWT ──────────────────────────────────────────────────────────────

export interface AdminTokenPayload {
  adminId: number;
  sessionId: number;
  username: string;
  accountType: "master" | "sub";
  fullName: string;
  allowedStations: number[];
  permissions: Record<string, boolean>;
}

/** Subaccounts now receive full admin capabilities except station creation. */
export const SUBACCOUNT_ADMIN_PERMISSIONS: Record<string, boolean> = {
  addStation: false,
  editStations: true,
  editCustomers: true,
  manageStaff: true,
  adjustPointRates: true,
  manageRewards: true,
  canLogout: true,
};

/** Issue a short-lived access JWT for an admin account. */
export function signAdminToken(payload: AdminTokenPayload): string {
  return jwt.sign(payload, SECRET!, { expiresIn: "60m" });
}

/**
 * Verify an admin JWT and return its payload.
 * Returns null if the token is missing, tampered, or expired.
 */
export function verifyAdminToken(token: string): AdminTokenPayload | null {
  try {
    const p = jwt.verify(token, SECRET!) as jwt.JwtPayload & AdminTokenPayload;
    if (typeof p.adminId !== "number" || typeof p.sessionId !== "number" || !p.username) return null;
    // Before subaccounts were introduced, every signed admin token belonged to
    // the master admin and did not include role/scope claims. Keep those still-
    // valid tokens compatible with the client, which treats legacy sessions as
    // master sessions. New tokens always include an explicit accountType.
    const accountType = p.accountType === undefined ? "master" : p.accountType;
    if (accountType !== "master" && accountType !== "sub") return null;
    return {
      adminId: p.adminId,
      sessionId: p.sessionId,
      username: p.username,
      accountType,
      fullName: p.fullName ?? "",
      // Subaccounts are now station-wide. Empty scope means no station filter
      // in the API; normalize older tokens here so their old assignments do
      // not continue restricting access.
      allowedStations: accountType === "sub"
        ? []
        : (Array.isArray(p.allowedStations) ? p.allowedStations : []),
      permissions: accountType === "sub"
        ? { ...SUBACCOUNT_ADMIN_PERMISSIONS }
        : (p.permissions && typeof p.permissions === "object" ? p.permissions : {}),
    };
  } catch {
    return null;
  }
}
