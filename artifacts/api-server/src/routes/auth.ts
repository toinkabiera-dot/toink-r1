import { Router } from "express";
import bcrypt from "bcryptjs";
import { eq, and } from "drizzle-orm";
import {
  db,
  stationsTable,
  staffTable,
  stationDevicesTable,
  stationSettingsTable,
  adminSubaccountsTable,
} from "@workspace/db";
import { StationLoginBody, AdminLoginBody, VerifyPinBody } from "@workspace/api-zod";
import { signStationToken, signAdminToken } from "../lib/jwt";
import { sendPushNotification } from "../lib/fcm";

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

    if (!existingDevice[0]) {
      const maxDevices = await getMaxDevices(safeStation.id);
      const activeDevices = await db
        .select()
        .from(stationDevicesTable)
        .where(
          and(
            eq(stationDevicesTable.stationId, safeStation.id),
            eq(stationDevicesTable.isActive, true),
          ),
        );

      if (activeDevices.length >= maxDevices) {
        return res.status(403).json({
          error: `Maximum ${maxDevices} device${maxDevices !== 1 ? "s" : ""} allowed for this station.`,
        });
      }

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

  const token = signStationToken(safeStation.id, safeStation.name);
  return res.json({
    station: {
      id: safeStation.id,
      name: safeStation.name,
      username: safeStation.username,
      createdAt: safeStation.createdAt,
    },
    token,
  });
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

  let allowedStations: number[] = [];
  let permissions: Record<string, boolean> = {};
  try { allowedStations = JSON.parse(account.allowedStations); } catch {}
  try { permissions = JSON.parse(account.permissionsJson); } catch {}

  const isMaster = account.accountType === "master";
  const token = signAdminToken({
    adminId: account.id,
    username: account.username,
    accountType: isMaster ? "master" : "sub",
    fullName: account.fullName,
    allowedStations: isMaster ? [] : allowedStations,
    permissions: isMaster ? {} : permissions,
  });

  return res.json({
    token,
    isMaster,
    fullName: account.fullName,
    allowedStations: isMaster ? [] : allowedStations,
    permissions: isMaster ? {} : permissions,
  });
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
