import { Router } from "express";
import { eq, and } from "drizzle-orm";
import { db, stationsTable, staffTable, stationDevicesTable, stationSettingsTable, adminSubaccountsTable } from "@workspace/db";
import { StationLoginBody, AdminLoginBody, VerifyPinBody } from "@workspace/api-zod";
import { signStationToken } from "../lib/jwt";
import { sendPushNotification } from "../lib/fcm";

const router = Router();

const ADMIN_USERNAME = "admin";
const ADMIN_PASSWORD = "09099252884";

async function getMaxDevices(stationId: number): Promise<number> {
  const settings = await db
    .select()
    .from(stationSettingsTable)
    .where(eq(stationSettingsTable.stationId, stationId))
    .limit(1);
  return settings[0]?.maxDevices ?? 3;
}

router.post("/auth/station-login", async (req, res) => {
  const parsed = StationLoginBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request body" });
  }
  const { username, password } = parsed.data;

  // Accept optional device tracking fields
  const { deviceId, brandModel } = req.body as { deviceId?: string; brandModel?: string };

  const station = await db
    .select()
    .from(stationsTable)
    .where(eq(stationsTable.username, username))
    .limit(1);
  if (!station[0] || station[0].password !== password) {
    return res.status(401).json({ error: "Invalid username or password" });
  }
  const { password: _pw, ...safeStation } = station[0];

  // Device limit check (only when deviceId is provided)
  if (deviceId) {
    // Check if this device is already registered (re-login)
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
      // New device — check limit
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

      // Register new device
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
      // Existing device — update lastActive and ensure it's active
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

  // Issue a signed JWT — stationId is embedded and cryptographically verified on
  // every subsequent earn/redeem/add-customer request. Stations cannot forge or
  // alter their stationId without invalidating the signature.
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

router.post("/auth/admin-login", async (req, res) => {
  const parsed = AdminLoginBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request body" });
  }
  const { username, password } = parsed.data;

  // ── 1. Check master admin first (existing logic, unchanged) ──────────────
  if (username === ADMIN_USERNAME && password === ADMIN_PASSWORD) {
    return res.json({
      token: "admin-token",
      isMaster: true,
      fullName: "HQ Admin",
      allowedStations: [] as number[],
      permissions: {} as Record<string, boolean>,
    });
  }

  // ── 2. Check sub-accounts table ───────────────────────────────────────────
  const found = await db
    .select()
    .from(adminSubaccountsTable)
    .where(
      and(
        eq(adminSubaccountsTable.username, username),
        eq(adminSubaccountsTable.password, password),
        eq(adminSubaccountsTable.isActive, true),
      ),
    )
    .limit(1);

  if (!found[0]) {
    return res.status(401).json({ error: "Invalid admin credentials" });
  }

  const acc = found[0];
  let allowedStations: number[] = [];
  let permissions: Record<string, boolean> = {};
  try { allowedStations = JSON.parse(acc.allowedStations); } catch {}
  try { permissions = JSON.parse(acc.permissionsJson); } catch {}

  return res.json({
    token: `subaccount-${acc.id}-token`,
    isMaster: false,
    fullName: acc.fullName,
    allowedStations,
    permissions,
  });
});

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
