//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Router } from "express";
import { sendPushNotification } from "../lib/fcm";
import { eq, and, desc, gt } from "drizzle-orm";
import {
  db,
  stationsTable,
  customersTable,
  pointRatesTable,
  rewardsTable,
  stationDevicesTable,
  stationSettingsTable,
  adminSubaccountsTable,
  stationSessionsTable,
} from "@workspace/db";
import { logger } from "../lib/logger";
import bcrypt from "bcryptjs";
import { verifyMasterPassword } from "../lib/seed-admin";
import { createAdminSession, revokeAdminSessions } from "../lib/admin-sessions";
import { requireAdminAuth, requireMasterAdmin } from "../middleware/adminAuth";
import { SUBACCOUNT_ADMIN_PERMISSIONS } from "../lib/jwt";
import { getConnectedStationDeviceIds } from "../lib/station-devices";
import { setAuthCookie } from "../lib/auth-cookies";

const router = Router();

// ── Helpers ──────────────────────────────────────────────────────────────

/** Accepts either the HQ master password OR any active sub-account's password. */
async function verifyAdminOrSubPassword(input: string | undefined): Promise<boolean> {
  if (!input) return false;
  if (await verifyMasterPassword(input)) return true;
  // Check every active sub-account
  const accounts = await db
    .select({ passwordHash: adminSubaccountsTable.passwordHash, password: adminSubaccountsTable.password })
    .from(adminSubaccountsTable)
    .where(eq(adminSubaccountsTable.isActive, true));
  for (const acc of accounts) {
    if (acc.passwordHash && await bcrypt.compare(input, acc.passwordHash)) return true;
    if (!acc.passwordHash && acc.password === input) return true; // legacy plaintext fallback
  }
  return false;
}

function generateQrCode(): string {
  return `R1-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

function normalizePhone(raw: string): string | null {
  let phone = raw.trim().replace(/[\s\-()]/g, "");
  if (phone.startsWith("+63")) phone = "0" + phone.slice(3);
  else if (phone.startsWith("63") && phone.length === 12) phone = "0" + phone.slice(2);
  else if (phone.startsWith("9") && phone.length === 10) phone = "0" + phone;
  if (!/^09\d{9}$/.test(phone)) return null;
  return phone;
}

async function getOrCreateStationSettings(stationId: number) {
  const existing = await db
    .select()
    .from(stationSettingsTable)
    .where(eq(stationSettingsTable.stationId, stationId))
    .limit(1);
  if (existing[0]) return existing[0];
  const [created] = await db
    .insert(stationSettingsTable)
    .values({ stationId, maxDevices: 3 })
    .returning();
  return created;
}

// ── Seed default point rates if not present ───────────────────────────────

async function seedPointRatesIfNeeded() {
  const existing = await db.select().from(pointRatesTable);
  if (existing.length === 0) {
    await db.insert(pointRatesTable).values([
      { fuelType: "unleaded", multiplier: 1 },
      { fuelType: "diesel", multiplier: 1 },
      { fuelType: "premium", multiplier: 2 },
    ]);
  }
}

// Call seed on module load
seedPointRatesIfNeeded().catch((err) => logger.error({ err }, "Failed to seed point rates"));

// ── Point Rates ──────────────────────────────────────────────────────────

router.get("/point-rates", async (_req, res) => {
  const rates = await db.select().from(pointRatesTable);
  return res.json(rates);
});

router.put("/point-rates", async (req, res) => {
  const { password, rates } = req.body as {
    password?: string;
    rates?: { fuelType: string; multiplier: number }[];
  };
  if (!await verifyMasterPassword(password)) return res.status(401).json({ error: "Invalid admin password" });
  if (!Array.isArray(rates)) return res.status(400).json({ error: "rates must be an array" });

  const results = [];
  for (const r of rates) {
    const { fuelType, multiplier } = r;
    if (!["unleaded", "diesel", "premium"].includes(fuelType)) continue;
    if (typeof multiplier !== "number" || multiplier <= 0) continue;
    const [updated] = await db
      .update(pointRatesTable)
      .set({ multiplier, updatedAt: new Date() })
      .where(eq(pointRatesTable.fuelType as any, fuelType))
      .returning();
    if (updated) results.push(updated);
  }
  return res.json(results);
});

// ── Rewards ───────────────────────────────────────────────────────────────

router.get("/rewards", async (_req, res) => {
  const rewards = await db.select().from(rewardsTable).orderBy(desc(rewardsTable.createdAt));
  return res.json(rewards);
});

router.get("/rewards/active", async (_req, res) => {
  const rewards = await db
    .select()
    .from(rewardsTable)
    .where(eq(rewardsTable.isActive, true))
    .orderBy(desc(rewardsTable.createdAt));
  return res.json(rewards);
});

router.post("/rewards", async (req, res) => {
  const { password, name, imageUrl, pointsRequired, description } = req.body as {
    password?: string;
    name?: string;
    imageUrl?: string;
    pointsRequired?: number;
    description?: string;
  };
  if (!await verifyAdminOrSubPassword(password)) return res.status(401).json({ error: "Invalid admin password" });
  if (!name || typeof pointsRequired !== "number") {
    return res.status(400).json({ error: "name and pointsRequired are required" });
  }
  const [reward] = await db
    .insert(rewardsTable)
    .values({ name, imageUrl: imageUrl ?? null, pointsRequired, description: description ?? null, isActive: true })
    .returning();
  return res.json(reward);
});

router.put("/rewards/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
  const { password, name, imageUrl, pointsRequired, description, isActive } = req.body as {
    password?: string;
    name?: string;
    imageUrl?: string;
    pointsRequired?: number;
    description?: string;
    isActive?: boolean;
  };
  if (!await verifyAdminOrSubPassword(password)) return res.status(401).json({ error: "Invalid admin password" });
  const updates: Record<string, unknown> = {};
  if (name !== undefined) updates.name = name;
  if (imageUrl !== undefined) updates.imageUrl = imageUrl;
  if (pointsRequired !== undefined) updates.pointsRequired = pointsRequired;
  if (description !== undefined) updates.description = description;
  if (isActive !== undefined) updates.isActive = isActive;
  const [updated] = await db.update(rewardsTable).set(updates).where(eq(rewardsTable.id, id)).returning();
  if (!updated) return res.status(404).json({ error: "Reward not found" });
  return res.json(updated);
});

router.delete("/rewards/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
  const { password } = req.body as { password?: string };
  if (!await verifyAdminOrSubPassword(password)) return res.status(401).json({ error: "Invalid admin password" });
  const [deleted] = await db.delete(rewardsTable).where(eq(rewardsTable.id, id)).returning();
  if (!deleted) return res.status(404).json({ error: "Reward not found" });
  return res.json({ deleted: true });
});

// ── Device Management ─────────────────────────────────────────────────────

router.post("/devices/heartbeat", async (req, res) => {
  const { stationId, deviceId } = req.body as { stationId?: number; deviceId?: string };
  if (!stationId || !deviceId) return res.status(400).json({ error: "stationId and deviceId required" });
  await db
    .update(stationDevicesTable)
    .set({ lastActive: new Date() })
    .where(
      and(
        eq(stationDevicesTable.stationId, stationId),
        eq(stationDevicesTable.deviceId, deviceId),
        eq(stationDevicesTable.isActive, true),
      ),
    );
  return res.json({ ok: true });
});

router.get("/admin/devices", async (req, res) => {
  const { stationId: stId } = req.query as { stationId?: string };
  const stationId = stId ? parseInt(stId) : null;

  const query = db
    .select({
      id: stationDevicesTable.id,
      stationId: stationDevicesTable.stationId,
      stationName: stationsTable.name,
      deviceId: stationDevicesTable.deviceId,
      brandModel: stationDevicesTable.brandModel,
      lastActive: stationDevicesTable.lastActive,
      isActive: stationDevicesTable.isActive,
    })
    .from(stationDevicesTable)
    .leftJoin(stationsTable, eq(stationDevicesTable.stationId, stationsTable.id))
    .orderBy(desc(stationDevicesTable.lastActive));

  const rows = stationId
    ? await query.where(eq(stationDevicesTable.stationId, stationId))
    : await query;

  // Enrich each device with refresh-token session status
  const now = new Date();
  const activeSessions = await db
    .select({
      stationId: stationSessionsTable.stationId,
      deviceId: stationSessionsTable.deviceId,
      lastUsedAt: stationSessionsTable.lastUsedAt,
      expiresAt: stationSessionsTable.expiresAt,
    })
    .from(stationSessionsTable)
    .where(eq(stationSessionsTable.isRevoked, false));

  const sessionMap = new Map<string, { lastUsedAt: Date; expiresAt: Date }>();
  for (const s of activeSessions) {
    if (s.expiresAt > now) {
      sessionMap.set(`${s.stationId}:${s.deviceId}`, {
        lastUsedAt: s.lastUsedAt,
        expiresAt: s.expiresAt,
      });
    }
  }

  const enriched = rows.map((d) => {
    const sess = sessionMap.get(`${d.stationId}:${d.deviceId}`);
    const hasActiveSession = d.isActive && !!sess;
    return {
      ...d,
      isActive: hasActiveSession,
      hasActiveSession,
      sessionLastUsed: hasActiveSession ? sess?.lastUsedAt ?? null : null,
    };
  });

  return res.json(enriched);
});

router.post("/admin/devices/force-logout", async (req, res) => {
  const { password, stationId, deviceId } = req.body as {
    password?: string;
    stationId?: number;
    deviceId?: string;
  };
  // Accept master admin password OR any active sub-account password
  if (!await verifyAdminOrSubPassword(password)) return res.status(401).json({ error: "Invalid admin password" });
  if (!stationId) return res.status(400).json({ error: "stationId required" });

  if (deviceId) {
    // Force logout single device — mark inactive + revoke its refresh-token session
    await db
      .update(stationDevicesTable)
      .set({ isActive: false })
      .where(
        and(
          eq(stationDevicesTable.stationId, stationId),
          eq(stationDevicesTable.deviceId, deviceId),
        ),
      );
    await db
      .update(stationSessionsTable)
      .set({ isRevoked: true })
      .where(
        and(
          eq(stationSessionsTable.stationId, stationId),
          eq(stationSessionsTable.deviceId, deviceId),
        ),
      );
    return res.json({ loggedOut: 1 });
  } else {
    // Force logout ALL devices for station
    const result = await db
      .update(stationDevicesTable)
      .set({ isActive: false })
      .where(eq(stationDevicesTable.stationId, stationId))
      .returning();
    await db
      .update(stationSessionsTable)
      .set({ isRevoked: true })
      .where(eq(stationSessionsTable.stationId, stationId));
    return res.json({ loggedOut: result.length });
  }
});

router.get("/admin/stations/:stationId/device-settings", async (req, res) => {
  const stationId = parseInt(req.params.stationId);
  if (isNaN(stationId)) return res.status(400).json({ error: "Invalid stationId" });
  const settings = await getOrCreateStationSettings(stationId);
  return res.json(settings);
});

router.put("/admin/stations/:stationId/points-price", requireAdminAuth, async (req, res) => {
  const stationId = Number(req.params.stationId);
  const pointsPrice = req.body?.pointsPrice;
  if (!Number.isInteger(stationId) || stationId <= 0) {
    return res.status(400).json({ error: "Invalid stationId" });
  }
  if (typeof pointsPrice !== "number" || !Number.isFinite(pointsPrice) || pointsPrice < 0) {
    return res.status(400).json({ error: "pointsPrice must be a non-negative number" });
  }

  await getOrCreateStationSettings(stationId);
  const [updated] = await db.update(stationSettingsTable)
    .set({ pointsPrice })
    .where(eq(stationSettingsTable.stationId, stationId))
    .returning({ stationId: stationSettingsTable.stationId, pointsPrice: stationSettingsTable.pointsPrice });
  if (!updated) return res.status(404).json({ error: "Station settings not found" });
  return res.json(updated);
});

router.put("/admin/stations/:stationId/device-settings", async (req, res) => {
  const stationId = parseInt(req.params.stationId);
  if (isNaN(stationId)) return res.status(400).json({ error: "Invalid stationId" });
  const { password, maxDevices } = req.body as { password?: string; maxDevices?: number };
  if (!await verifyMasterPassword(password)) return res.status(401).json({ error: "Invalid admin password" });
  if (typeof maxDevices !== "number" || maxDevices < 1 || maxDevices > 10) {
    return res.status(400).json({ error: "maxDevices must be 1–10" });
  }

  await getOrCreateStationSettings(stationId);
  const [updated] = await db
    .update(stationSettingsTable)
    .set({ maxDevices })
    .where(eq(stationSettingsTable.stationId, stationId))
    .returning();
  return res.json(updated);
});

// ── Sub-Accounts ──────────────────────────────────────────────────────────

router.get("/admin/subaccounts", requireAdminAuth, requireMasterAdmin, async (_req, res) => {
  const accounts = await db.select().from(adminSubaccountsTable).orderBy(desc(adminSubaccountsTable.createdAt));
  // Never expose passwords
  return res.json(
    accounts.map(({ password: _pw, passwordHash: _ph, ...rest }) => rest),
  );
});

router.post("/admin/subaccounts", requireAdminAuth, requireMasterAdmin, async (req, res) => {
  const { password, username, accountPassword, fullName } = req.body as {
    password?: string;
    username?: string;
    accountPassword?: string;
    fullName?: string;
    permissionsJson?: Record<string, boolean>;
    allowedStations?: number[];
  };
  if (!await verifyMasterPassword(password)) return res.status(401).json({ error: "Invalid admin password" });
  if (!username || !accountPassword || !fullName) {
    return res.status(400).json({ error: "username, accountPassword, and fullName required" });
  }
  try {
    const passwordHash = await bcrypt.hash(accountPassword, 12);
    const [account] = await db
      .insert(adminSubaccountsTable)
      .values({
        username,
        password: "",
        passwordHash,
        accountType: "sub",
        fullName,
        permissionsJson: JSON.stringify(SUBACCOUNT_ADMIN_PERMISSIONS),
        allowedStations: JSON.stringify([]),
        isActive: true,
      })
      .returning();
    const { password: _pw, passwordHash: _ph, ...safe } = account;
    return res.json(safe);
  } catch (err: any) {
    if (err?.code === "23505") return res.status(409).json({ error: "Username already taken" });
    throw err;
  }
});

router.put("/admin/subaccounts/:id", requireAdminAuth, requireMasterAdmin, async (req, res) => {
  const id = parseInt(String(req.params.id));
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
  const { password, accountPassword, fullName, isActive } = req.body as {
    password?: string;
    accountPassword?: string;
    fullName?: string;
    permissionsJson?: Record<string, boolean>;
    allowedStations?: number[];
    isActive?: boolean;
  };
  if (!await verifyMasterPassword(password)) return res.status(401).json({ error: "Invalid admin password" });
  const updates: Record<string, unknown> = {};
  if (accountPassword !== undefined) {
    updates.passwordHash = await bcrypt.hash(accountPassword, 12);
    updates.password = ""; // clear legacy plaintext
  }
  if (fullName !== undefined) updates.fullName = fullName;
  updates.permissionsJson = JSON.stringify(SUBACCOUNT_ADMIN_PERMISSIONS);
  updates.allowedStations = JSON.stringify([]);
  if (isActive !== undefined) updates.isActive = isActive;
  const [updated] = await db
    .update(adminSubaccountsTable)
    .set(updates)
    .where(eq(adminSubaccountsTable.id, id))
    .returning();
  if (!updated) return res.status(404).json({ error: "Account not found" });
  if (accountPassword !== undefined || isActive === false) {
    await revokeAdminSessions(id);
  }
  const { password: _pw, passwordHash: _ph, ...safe } = updated;
  return res.json(safe);
});

router.delete("/admin/subaccounts/:id", requireAdminAuth, requireMasterAdmin, async (req, res) => {
  const id = parseInt(String(req.params.id));
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
  const { password } = req.body as { password?: string };
  if (!await verifyMasterPassword(password)) return res.status(401).json({ error: "Invalid admin password" });
  await revokeAdminSessions(id);
  const [deleted] = await db.delete(adminSubaccountsTable).where(eq(adminSubaccountsTable.id, id)).returning();
  if (!deleted) return res.status(404).json({ error: "Account not found" });
  return res.json({ deleted: true });
});

router.post("/auth/subaccount-login", async (req, res) => {
  const { username, password } = req.body as { username?: string; password?: string };
  if (!username || !password) return res.status(400).json({ error: "username and password required" });
  const accounts = await db
    .select()
    .from(adminSubaccountsTable)
    .where(and(eq(adminSubaccountsTable.username, username), eq(adminSubaccountsTable.isActive, true)))
    .limit(1);
  const account = accounts[0];
  if (!account) return res.status(401).json({ error: "Invalid credentials" });

  // Prefer bcrypt hash; fall back to legacy plaintext for unmigrated accounts
  const pwOk = account.passwordHash
    ? await bcrypt.compare(password, account.passwordHash)
    : account.password === password;
  if (!pwOk) return res.status(401).json({ error: "Invalid credentials" });

  const result = await createAdminSession(account);
  setAuthCookie(res, "admin", result.sessionId, result.refreshToken);
  const { refreshToken: _refreshToken, ...safeResult } = result;
  return res.json(safeResult);
});

// ── Public endpoints (Customer Web) ──────────────────────────────────────

router.get("/public/stations", async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const stations = await db
    .select({ id: stationsTable.id, name: stationsTable.name })
    .from(stationsTable)
    .orderBy(stationsTable.name);
  return res.json(stations);
});

router.get("/public/customers/search", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const { q } = req.query as { q?: string };
  if (!q || q.trim().length < 2) return res.json([]);

  const term = q.trim();
  const { ilike, or } = await import("drizzle-orm");

  // Normalize the search term so +63/63/0/9 phone prefixes all match
  // regardless of which format was stored during registration
  const normalizedTerm = normalizePhone(term);

  const phoneConditions = [ilike(customersTable.phone, `%${term}%`)];
  if (normalizedTerm && normalizedTerm !== term) {
    phoneConditions.push(ilike(customersTable.phone, `%${normalizedTerm}%`));
  }

  const rows = await db
    .select({
      id: customersTable.id,
      full_name: customersTable.fullName,
      phone: customersTable.phone,
      station_id: customersTable.stationId,
      points: customersTable.points,
      qr_code: customersTable.qrCode,
      registered_at: customersTable.createdAt,
      station_name: stationsTable.name,
    })
    .from(customersTable)
    .leftJoin(stationsTable, eq(customersTable.stationId, stationsTable.id))
    .where(
      or(
        ilike(customersTable.fullName, `%${term}%`),
        ...phoneConditions,
      )!,
    )
    .limit(20);

  return res.json(rows);
});

router.post("/public/customers/register", async (req, res) => {
  const { fullName, phone, stationId } = req.body as {
    fullName?: string;
    phone?: string;
    stationId?: number;
  };
  if (!fullName?.trim() || !phone || !stationId) {
    return res.status(400).json({ error: "fullName, phone, and stationId are required" });
  }

  const normalized = normalizePhone(phone);
  if (!normalized) {
    return res.status(400).json({ error: "Invalid Philippine phone number" });
  }

  // Check station exists
  const station = await db.select().from(stationsTable).where(eq(stationsTable.id, stationId)).limit(1);
  if (!station[0]) return res.status(404).json({ error: "Station not found" });

  // Check duplicate phone
  const existing = await db.select().from(customersTable).where(eq(customersTable.phone, normalized)).limit(1);
  if (existing[0]) return res.status(409).json({ error: "Phone number already registered" });

  const [customer] = await db
    .insert(customersTable)
    .values({
      stationId,
      fullName: fullName.trim(),
      phone: normalized,
      points: 0,
      qrCode: generateQrCode(),
    })
    .returning();

  sendPushNotification(
    "👤 New Customer Registered",
    `${customer.fullName} (${customer.phone}) registered online.`,
    { type: "new_customer", customerId: String(customer.id) },
  ).catch(() => {});

  res.setHeader("Cache-Control", "no-store");
  return res.status(201).json({
    id: customer.id,
    full_name: customer.fullName,
    phone: customer.phone,
    station_id: customer.stationId,
    points: customer.points,
    qr_code: customer.qrCode,
    registered_at: customer.createdAt,
  });
});

// ── Admin station settings list (all at once) ─────────────────────────────

router.get("/admin/station-settings", async (_req, res) => {
  const stations = await db.select().from(stationsTable).orderBy(stationsTable.name);
  const settings = await Promise.all(
    stations.map(async (s) => {
      const cfg = await getOrCreateStationSettings(s.id);
      const connectedDeviceIds = await getConnectedStationDeviceIds(s.id);
      return { ...cfg, stationName: s.name, activeDeviceCount: connectedDeviceIds.size };
    }),
  );
  return res.json(settings);
});

export default router;
