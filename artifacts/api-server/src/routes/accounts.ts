/**
 * /api/accounts/* — master-admin-only account management
 *
 * Covers:
 *  - Listing / creating / updating / deleting admin sub-accounts (bcrypt hashed)
 *  - Resetting station login passwords (stored as bcrypt hash)
 *  - Resetting another admin account's password
 *
 * Every route requires a valid admin JWT (requireAdminAuth) and, for
 * write operations, master-admin role (requireMasterAdmin).
 */
import { Router } from "express";
import bcrypt from "bcryptjs";
import { eq, asc } from "drizzle-orm";
import { db, adminSubaccountsTable, stationsTable } from "@workspace/db";
import { requireAdminAuth, requireMasterAdmin } from "../middleware/adminAuth";
import { signAdminToken } from "../lib/jwt";
import { logger } from "../lib/logger";

const router = Router();

// ── Helper ────────────────────────────────────────────────────────────────

function safeAccount(row: typeof adminSubaccountsTable.$inferSelect) {
  // Strip both legacy plaintext and hash — never expose either to the client
  const { password: _pw, passwordHash: _ph, ...safe } = row;
  return safe;
}

// ── Admin account management (master only) ────────────────────────────────

/** GET /api/accounts/admins — list all admin accounts */
router.get("/accounts/admins", requireAdminAuth, requireMasterAdmin, async (_req, res) => {
  const rows = await db
    .select()
    .from(adminSubaccountsTable)
    .orderBy(asc(adminSubaccountsTable.createdAt));
  return res.json(rows.map(safeAccount));
});

/** POST /api/accounts/admins — create a new sub-account */
router.post("/accounts/admins", requireAdminAuth, requireMasterAdmin, async (req, res) => {
  const { username, accountPassword, fullName, permissionsJson, allowedStations } = req.body as {
    username?: string;
    accountPassword?: string;
    fullName?: string;
    permissionsJson?: Record<string, boolean>;
    allowedStations?: number[];
  };

  if (!username || !accountPassword || !fullName) {
    return res.status(400).json({ error: "username, accountPassword, and fullName are required" });
  }
  if (accountPassword.length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters" });
  }

  const passwordHash = await bcrypt.hash(accountPassword, 12);
  try {
    const [row] = await db
      .insert(adminSubaccountsTable)
      .values({
        username,
        password: "",
        passwordHash,
        accountType: "sub",
        fullName,
        permissionsJson: JSON.stringify(permissionsJson ?? {}),
        allowedStations: JSON.stringify(allowedStations ?? []),
        isActive: true,
      })
      .returning();
    return res.status(201).json(safeAccount(row));
  } catch (err: any) {
    if (err?.code === "23505") return res.status(409).json({ error: "Username already taken" });
    throw err;
  }
});

/** PUT /api/accounts/admins/:id — update a sub-account (profile or password) */
router.put("/accounts/admins/:id", requireAdminAuth, requireMasterAdmin, async (req, res) => {
  const id = parseInt(String(req.params.id));
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const { accountPassword, fullName, permissionsJson, allowedStations, isActive } = req.body as {
    accountPassword?: string;
    fullName?: string;
    permissionsJson?: Record<string, boolean>;
    allowedStations?: number[];
    isActive?: boolean;
  };

  const updates: Record<string, unknown> = {};
  if (accountPassword !== undefined) {
    if (accountPassword.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters" });
    updates.passwordHash = await bcrypt.hash(accountPassword, 12);
    updates.password = ""; // clear legacy plaintext
  }
  if (fullName !== undefined) updates.fullName = fullName;
  if (permissionsJson !== undefined) updates.permissionsJson = JSON.stringify(permissionsJson);
  if (allowedStations !== undefined) updates.allowedStations = JSON.stringify(allowedStations);
  if (isActive !== undefined) updates.isActive = isActive;

  const [updated] = await db
    .update(adminSubaccountsTable)
    .set(updates as any)
    .where(eq(adminSubaccountsTable.id, id))
    .returning();
  if (!updated) return res.status(404).json({ error: "Account not found" });
  return res.json(safeAccount(updated));
});

/** DELETE /api/accounts/admins/:id — delete a sub-account (cannot delete master) */
router.delete("/accounts/admins/:id", requireAdminAuth, requireMasterAdmin, async (req, res) => {
  const id = parseInt(String(req.params.id));
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const [target] = await db
    .select({ accountType: adminSubaccountsTable.accountType })
    .from(adminSubaccountsTable)
    .where(eq(adminSubaccountsTable.id, id))
    .limit(1);
  if (!target) return res.status(404).json({ error: "Account not found" });
  if (target.accountType === "master") return res.status(400).json({ error: "Cannot delete the master admin account" });

  await db.delete(adminSubaccountsTable).where(eq(adminSubaccountsTable.id, id));
  return res.json({ deleted: true });
});

/** POST /api/accounts/admins/:id/reset-password — reset an admin account's password */
router.post(
  "/accounts/admins/:id/reset-password",
  requireAdminAuth,
  requireMasterAdmin,
  async (req, res) => {
    const id = parseInt(String(req.params.id));
    if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

    const { newPassword } = req.body as { newPassword?: string };
    if (!newPassword || newPassword.length < 8) {
      return res.status(400).json({ error: "New password must be at least 8 characters" });
    }

    const [target] = await db
      .select({ id: adminSubaccountsTable.id, accountType: adminSubaccountsTable.accountType })
      .from(adminSubaccountsTable)
      .where(eq(adminSubaccountsTable.id, id))
      .limit(1);
    if (!target) return res.status(404).json({ error: "Account not found" });
    // Master can reset own password; cannot delete master via this route
    if (target.accountType === "master" && req.admin?.adminId !== id) {
      return res.status(400).json({ error: "Use change-own-password to update the master admin password" });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await db
      .update(adminSubaccountsTable)
      .set({ passwordHash, password: "" })
      .where(eq(adminSubaccountsTable.id, id));

    logger.info({ adminId: req.admin?.adminId, targetId: id }, "Admin password reset");
    return res.json({ success: true });
  },
);

// ── Station account management (master only) ──────────────────────────────

/** GET /api/accounts/stations — list all stations (id, name, username) */
router.get("/accounts/stations", requireAdminAuth, requireMasterAdmin, async (_req, res) => {
  const rows = await db
    .select({
      id: stationsTable.id,
      name: stationsTable.name,
      username: stationsTable.username,
      hasPasswordHash: stationsTable.passwordHash,
      createdAt: stationsTable.createdAt,
    })
    .from(stationsTable)
    .orderBy(asc(stationsTable.name));

  return res.json(
    rows.map(({ hasPasswordHash, ...r }) => ({
      ...r,
      isSecured: !!hasPasswordHash, // true = station has a bcrypt hash, false = still legacy plaintext
    })),
  );
});

/** POST /api/accounts/stations/:id/reset-password — bcrypt-hash a new station password */
router.post(
  "/accounts/stations/:id/reset-password",
  requireAdminAuth,
  requireMasterAdmin,
  async (req, res) => {
    const id = parseInt(String(req.params.id));
    if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

    const { newPassword } = req.body as { newPassword?: string };
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ error: "New password must be at least 6 characters" });
    }

    const [station] = await db
      .select({ id: stationsTable.id })
      .from(stationsTable)
      .where(eq(stationsTable.id, id))
      .limit(1);
    if (!station) return res.status(404).json({ error: "Station not found" });

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await db
      .update(stationsTable)
      .set({ passwordHash, password: newPassword }) // keep password in sync for any legacy clients
      .where(eq(stationsTable.id, id));

    logger.info({ adminId: req.admin?.adminId, stationId: id }, "Station password reset");
    return res.json({ success: true });
  },
);

export default router;
