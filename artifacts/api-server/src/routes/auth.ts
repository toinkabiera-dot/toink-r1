//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Router } from "express";
import bcrypt from "bcryptjs";
import { eq, and } from "drizzle-orm";
import { createHash, randomBytes } from "crypto";
import {
  db,
  stationsTable,
  staffTable,
  stationDevicesTable,
  stationSettingsTable,
  adminSubaccountsTable,
  stationSessionsTable,
} from "@workspace/db";
import { StationLoginBody, AdminLoginBody, VerifyPinBody } from "@workspace/api-zod";
import { signStationToken } from "../lib/jwt";
import { createAdminSession, revokeAdminSession, rotateAdminSession } from "../lib/admin-sessions";
import { sendPushNotification } from "../lib/fcm";
import { getFirebaseAuth } from "../lib/firebase-admin";
import { deactivateStationDevice, getConnectedStationDeviceIds } from "../lib/station-devices";
import { tenYearSessionExpiry } from "../lib/session-expiry";
import { requireAdminAuth } from "../middleware/adminAuth";
import { authCookieName, clearAuthCookie, readAuthCookie, requestSessionId, setAuthCookie } from "../lib/auth-cookies";

// ── Refresh-token helpers ────────────────────────────────────────────────────

function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

function generateRefreshToken(): string {
  return randomBytes(48).toString("hex"); // 96-char hex string
}

function stationSessionExpiry(from = new Date()): Date {
  return tenYearSessionExpiry(from);
}

/** Create (or rotate) a session row. Returns the raw refresh token to send to client. */
async function createSession(stationId: number, deviceId: string): Promise<{ refreshToken: string; sessionId: number }> {
  const rawToken = generateRefreshToken();
  const tokenHash = hashToken(rawToken);
  const createdAt = new Date();
  const expiresAt = stationSessionExpiry(createdAt);

  // Delete any previous session for this station+device (rotate)
  await db
    .delete(stationSessionsTable)
    .where(
      and(
        eq(stationSessionsTable.stationId, stationId),
        eq(stationSessionsTable.deviceId, deviceId),
      ),
    );

  const [session] = await db.insert(stationSessionsTable).values({
    stationId,
    deviceId,
    refreshTokenHash: tokenHash,
    expiresAt,
    lastUsedAt: createdAt,
    createdAt,
    isRevoked: false,
  }).returning({ id: stationSessionsTable.id });

  if (!session) throw new Error("Station session could not be created");
  return { refreshToken: rawToken, sessionId: session.id };
}

const router = Router();

async function getMaxDevices(stationId: number): Promise<number> {
  const settings = await db
    .select()
    .from(stationSettingsTable)
    .where(eq(stationSettingsTable.stationId, stationId))
    .limit(1);
  return settings[0]?.maxDevices ?? 3;
}

// ── Station login ─────────────────────────────────────────────────────────

router.post("/auth/station-login", async (req, res) => {
  const parsed = StationLoginBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request body" });
  }
  const { username, password } = parsed.data;
  const { deviceId, brandModel } = req.body as { deviceId?: string; brandModel?: string };

  const station = await db
    .select()
    .from(stationsTable)
    .where(eq(stationsTable.username, username))
    .limit(1);

  if (!station[0]) {
    return res.status(401).json({ error: "Invalid username or password" });
  }

  // Prefer bcrypt hash; fall back to legacy plaintext for stations not yet re-hashed
  const passwordOk = station[0].passwordHash
    ? await bcrypt.compare(password, station[0].passwordHash)
    : station[0].password === password;

  if (!passwordOk) {
    return res.status(401).json({ error: "Invalid username or password" });
  }

  const { password: _pw, passwordHash: _ph, ...safeStation } = station[0];

  // Device limit check (only when deviceId is provided)
  if (deviceId) {
    const existingDevice = await db
      .select()
      .from(stationDevicesTable)
      .where(
        and(
          eq(stationDevicesTable.stationId, safeStation.id),
          eq(stationDevicesTable.deviceId, deviceId),
        ),
      )
      .limit(1);

    const connectedDeviceIds = await getConnectedStationDeviceIds(safeStation.id);
    if (!connectedDeviceIds.has(deviceId)) {
      const maxDevices = await getMaxDevices(safeStation.id);
      if (connectedDeviceIds.size >= maxDevices) {
        return res.status(403).json({
          error: `Maximum ${maxDevices} device${maxDevices !== 1 ? "s" : ""} allowed for this station.`,
        });
      }
    }

    if (!existingDevice[0]) {
      await db.insert(stationDevicesTable).values({
        stationId: safeStation.id,
        deviceId,
        brandModel: brandModel ?? null,
        lastActive: new Date(),
        isActive: true,
      });
      sendPushNotification(
        "📱 New Device Logged In",
        `A new device connected to station "${safeStation.name}"${brandModel ? ` (${brandModel})` : ""}.`,
        { type: "new_device", stationId: String(safeStation.id) },
      ).catch(() => {});
    } else {
      await db
        .update(stationDevicesTable)
        .set({ lastActive: new Date(), isActive: true, brandModel: brandModel ?? existingDevice[0].brandModel })
        .where(
          and(
            eq(stationDevicesTable.stationId, safeStation.id),
            eq(stationDevicesTable.deviceId, deviceId),
          ),
        );
    }
  }

  // Issue a long-lived refresh token (stored server-side as a hash)
  const effectiveDeviceId = deviceId ?? "unknown";
  const { refreshToken, sessionId } = await createSession(safeStation.id, effectiveDeviceId);
  const accessToken = signStationToken(safeStation.id, safeStation.name, sessionId);
  setAuthCookie(res, "station", sessionId, refreshToken);

  // Generate Firebase custom token so the mobile PWA can sign into Firebase
  // with browserLocalPersistence (best-effort — doesn't block login on failure)
  let firebaseToken: string | undefined;
  try {
    const fbAuth = getFirebaseAuth();
    if (fbAuth) {
      firebaseToken = await fbAuth.createCustomToken(`station-${safeStation.id}`);
    }
  } catch (err) {
    console.warn("[Firebase] Custom token generation failed:", err);
  }

  return res.json({
    station: {
      id: safeStation.id,
      name: safeStation.name,
      username: safeStation.username,
      createdAt: safeStation.createdAt,
    },
    accessToken,
    refreshToken,
    sessionId,
    ...(firebaseToken ? { firebaseToken } : {}),
  });
});

// ── Station token refresh ─────────────────────────────────────────────────────
// Validates the stored refresh token, issues a new access token, and rotates
// the refresh token (one-time-use — each valid call extends the session by 10 years).

router.post("/auth/station-refresh", async (req, res) => {
  const { refreshToken: legacyRefreshToken, deviceId } = req.body as {
    refreshToken?: string;
    deviceId?: string;
  };
  const sessionId = requestSessionId(req, "x-station-session-id");
  const cookieRefreshToken = sessionId ? readAuthCookie(req, "station", sessionId) : undefined;
  let refreshToken = legacyRefreshToken ?? cookieRefreshToken;
  if (!refreshToken) {
    if (sessionId) clearAuthCookie(res, "station", sessionId);
    return res.status(sessionId ? 401 : 400).json({ error: "Session expired or revoked. Please log in again." });
  }

  const tokenHash = hashToken(refreshToken);

  let sessions = await db
    .select()
    .from(stationSessionsTable)
    .where(eq(stationSessionsTable.refreshTokenHash, tokenHash))
    .limit(1);

  if (!sessions[0] && legacyRefreshToken && cookieRefreshToken && legacyRefreshToken !== cookieRefreshToken) {
    refreshToken = cookieRefreshToken;
    sessions = await db
      .select()
      .from(stationSessionsTable)
      .where(eq(stationSessionsTable.refreshTokenHash, hashToken(cookieRefreshToken)))
      .limit(1);
  }

  const session = sessions[0];
  if (sessionId && session?.id !== sessionId) {
    if (sessionId) clearAuthCookie(res, "station", sessionId);
    return res.status(401).json({ error: "Session expired or revoked. Please log in again." });
  }
  const now = new Date();
  const absoluteExpiresAt = session ? stationSessionExpiry(session.createdAt) : null;

  if (!session) {
    return res.status(401).json({ error: "Session expired or revoked. Please log in again." });
  }
  if (session.isRevoked || !absoluteExpiresAt || absoluteExpiresAt <= now) {
    if (!session.isRevoked) {
      await db
        .update(stationSessionsTable)
        .set({ isRevoked: true })
        .where(eq(stationSessionsTable.id, session.id));
    }
    await deactivateStationDevice(session.stationId, session.deviceId);
    if (sessionId) clearAuthCookie(res, "station", sessionId);
    return res.status(401).json({ error: "Session expired or revoked. Please log in again." });
  }

  // Load station to build the access token payload
  const stations = await db
    .select()
    .from(stationsTable)
    .where(eq(stationsTable.id, session.stationId))
    .limit(1);

  if (!stations[0]) {
    return res.status(401).json({ error: "Station not found" });
  }

  // Rotate the token without extending the fixed 10-year lifetime from login.
  const newRawToken = generateRefreshToken();
  const newHash = hashToken(newRawToken);
  const newExpiresAt = absoluteExpiresAt;

  await db
    .update(stationSessionsTable)
    .set({
      refreshTokenHash: newHash,
      expiresAt: newExpiresAt,
      lastUsedAt: now,
      deviceId: deviceId ?? session.deviceId,
    })
    .where(eq(stationSessionsTable.id, session.id));

  const accessToken = signStationToken(session.stationId, stations[0].name, session.id);
  setAuthCookie(res, "station", session.id, newRawToken);

  return res.json({ accessToken, refreshToken: newRawToken });
});

// ── Station logout ────────────────────────────────────────────────────────────
// Immediately revokes the session so the refresh token can never be used again.

router.post("/auth/station-logout", async (req, res) => {
  const { refreshToken: legacyRefreshToken } = req.body as { refreshToken?: string };
  const sessionId = requestSessionId(req, "x-station-session-id");
  const cookieRefreshToken = sessionId ? readAuthCookie(req, "station", sessionId) : undefined;
  const refreshToken = legacyRefreshToken ?? cookieRefreshToken;

  if (refreshToken) {
    const tokenHash = hashToken(refreshToken);
    let [session] = await db
      .select({
        id: stationSessionsTable.id,
        stationId: stationSessionsTable.stationId,
        deviceId: stationSessionsTable.deviceId,
      })
      .from(stationSessionsTable)
      .where(eq(stationSessionsTable.refreshTokenHash, tokenHash))
      .limit(1);
    if (!session && legacyRefreshToken && cookieRefreshToken && legacyRefreshToken !== cookieRefreshToken) {
      [session] = await db
        .select({
          id: stationSessionsTable.id,
          stationId: stationSessionsTable.stationId,
          deviceId: stationSessionsTable.deviceId,
        })
        .from(stationSessionsTable)
        .where(eq(stationSessionsTable.refreshTokenHash, hashToken(cookieRefreshToken)))
        .limit(1);
    }
    if (session) {
      await db
        .update(stationSessionsTable)
        .set({ isRevoked: true })
        .where(eq(stationSessionsTable.id, session.id));
      await deactivateStationDevice(session.stationId, session.deviceId);
    }
  }
  if (sessionId) clearAuthCookie(res, "station", sessionId);

  return res.json({ ok: true });
});

// ── Admin remembered sessions ────────────────────────────────────────────────

router.get("/auth/admin-session", requireAdminAuth, (req, res) => {
  return res.json({ ok: true, accountType: req.admin?.accountType ?? "master" });
});

router.post("/auth/admin-refresh", async (req, res) => {
  const { refreshToken: legacyRefreshToken } = req.body as { refreshToken?: string };
  const sessionId = requestSessionId(req, "x-admin-session-id");
  const cookieRefreshToken = sessionId ? readAuthCookie(req, "admin", sessionId) : undefined;
  const refreshToken = legacyRefreshToken ?? cookieRefreshToken;
  if (!refreshToken) {
    if (sessionId) clearAuthCookie(res, "admin", sessionId);
    return res.status(401).json({ error: "Session expired or revoked. Please log in again." });
  }

  let session = await rotateAdminSession(refreshToken);
  if (!session && legacyRefreshToken && cookieRefreshToken && legacyRefreshToken !== cookieRefreshToken) {
    session = await rotateAdminSession(cookieRefreshToken);
  }
  if (!session) {
    if (sessionId) clearAuthCookie(res, "admin", sessionId);
    return res.status(401).json({ error: "Session expired or revoked. Please log in again." });
  }
  setAuthCookie(res, "admin", session.sessionId, session.refreshToken);
  return res.json(session);
});

router.post("/auth/admin-logout", async (req, res) => {
  const { refreshToken: legacyRefreshToken } = req.body as { refreshToken?: string };
  const sessionId = requestSessionId(req, "x-admin-session-id");
  const cookieRefreshToken = sessionId ? readAuthCookie(req, "admin", sessionId) : undefined;
  const refreshToken = legacyRefreshToken ?? cookieRefreshToken;
  if (refreshToken) await revokeAdminSession(refreshToken);
  if (legacyRefreshToken && cookieRefreshToken && legacyRefreshToken !== cookieRefreshToken) {
    await revokeAdminSession(cookieRefreshToken);
  }
  if (sessionId) clearAuthCookie(res, "admin", sessionId);
  return res.json({ ok: true });
});

// ── Admin login ───────────────────────────────────────────────────────────
//
// Single unified endpoint handles both master admin and sub-accounts.
// Both are rows in adminSubaccountsTable distinguished by accountType.

router.post("/auth/admin-login", async (req, res) => {
  const parsed = AdminLoginBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request body" });
  }
  const { username, password } = parsed.data;

  const rows = await db
    .select()
    .from(adminSubaccountsTable)
    .where(
      and(
        eq(adminSubaccountsTable.username, username),
        eq(adminSubaccountsTable.isActive, true),
      ),
    )
    .limit(1);

  const account = rows[0];
  if (!account) {
    return res.status(401).json({ error: "Invalid admin credentials" });
  }

  // Prefer bcrypt hash; fall back to legacy plaintext for old sub-accounts not yet migrated
  const passwordOk = account.passwordHash
    ? await bcrypt.compare(password, account.passwordHash)
    : account.password === password;

  if (!passwordOk) {
    return res.status(401).json({ error: "Invalid admin credentials" });
  }

  const result = await createAdminSession(account);
  setAuthCookie(res, "admin", result.sessionId, result.refreshToken);
  return res.json(result);
});

// ── Verify staff PIN ──────────────────────────────────────────────────────

router.post("/auth/verify-pin", async (req, res) => {
  const parsed = VerifyPinBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request body" });
  }
  const { stationId, pin } = parsed.data;
  const staffList = await db
    .select()
    .from(staffTable)
    .where(and(eq(staffTable.stationId, stationId), eq(staffTable.pinCode, pin), eq(staffTable.active, true)))
    .limit(1);
  if (!staffList[0]) {
    return res.status(401).json({ error: "Invalid PIN" });
  }
  const staff = staffList[0];
  return res.json({
    valid: true,
    staff: {
      id: staff.id,
      stationId: staff.stationId,
      fullName: staff.fullName,
      active: staff.active,
      createdAt: staff.createdAt,
    },
  });
});

export default router;
