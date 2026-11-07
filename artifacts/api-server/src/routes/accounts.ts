//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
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
import { eq, asc, desc, isNull, or, inArray, count } from "drizzle-orm";
import { db, adminSubaccountsTable, stationsTable, customersTable, transactionsTable, auditLogTable, deletedCustomersTable, deletedCustomerTransactionsTable } from "@workspace/db";
import { requireAdminAuth, requireMasterAdmin } from "../middleware/adminAuth";
import { signAdminToken } from "../lib/jwt";
import { logger } from "../lib/logger";

const router = Router();

// ── Helper ────────────────────────────────────────────────────────────────

function safeAccount(row: typeof adminSubaccountsTable.$inferSelect) {
  // Strip both legacy plaintext and hash — never expose either to the client
  const { password: _pw, passwordHash: _ph, notificationsReadAt: _notificationsReadAt, ...safe } = row;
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

  const [deleted] = await db.select({ username: adminSubaccountsTable.username, fullName: adminSubaccountsTable.fullName })
    .from(adminSubaccountsTable).where(eq(adminSubaccountsTable.id, id)).limit(1);
  await db.delete(adminSubaccountsTable).where(eq(adminSubaccountsTable.id, id));
  await db.insert(auditLogTable).values({
    accountId: req.admin!.adminId, accountUsername: req.admin!.username,
    action: "delete_account", entityType: "account", entityIds: JSON.stringify([id]),
    details: JSON.stringify({ username: deleted?.username, fullName: deleted?.fullName }),
  });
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

// ── Audit log (master only) ───────────────────────────────────────────────────

/** GET /api/accounts/audit-log — last 500 entries, optionally filtered by accountId */
router.get("/accounts/audit-log", requireAdminAuth, requireMasterAdmin, async (req, res) => {
  const { accountId, limit: lStr } = req.query as { accountId?: string; limit?: string };
  const limit = Math.min(500, parseInt(lStr ?? "200") || 200);

  const rows = await db
    .select()
    .from(auditLogTable)
    .where(
      accountId && !isNaN(parseInt(accountId))
        ? eq(auditLogTable.accountId, parseInt(accountId))
        : undefined,
    )
    .orderBy(desc(auditLogTable.createdAt))
    .limit(limit);

  return res.json(rows);
});

// ── Deleted customers archive (master only) ───────────────────────────────────

/** GET /api/accounts/deleted-customers — list all not-yet-restored soft-deleted customers */
router.get("/accounts/deleted-customers", requireAdminAuth, requireMasterAdmin, async (_req, res) => {
  const rows = await db
    .select()
    .from(deletedCustomersTable)
    .where(isNull(deletedCustomersTable.restoredAt))
    .orderBy(desc(deletedCustomersTable.deletedAt))
    .limit(500);
  const transactionCounts = rows.length
    ? await db
        .select({
          deletedCustomerId: deletedCustomerTransactionsTable.deletedCustomerId,
          count: count(),
        })
        .from(deletedCustomerTransactionsTable)
        .where(inArray(deletedCustomerTransactionsTable.deletedCustomerId, rows.map((row) => row.id)))
        .groupBy(deletedCustomerTransactionsTable.deletedCustomerId)
    : [];
  const countByArchiveId = new Map(transactionCounts.map((row) => [row.deletedCustomerId, row.count]));
  return res.json(rows.map((row) => ({
    ...row,
    transactionCount: countByArchiveId.get(row.id) ?? 0,
  })));
});

/** POST /api/accounts/deleted-customers/:id/restore — re-insert the customer row */
router.post(
  "/accounts/deleted-customers/:id/restore",
  requireAdminAuth,
  requireMasterAdmin,
  async (req, res) => {
    const id = parseInt(String(req.params.id));
    if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

    // Find the archived record (must not be already restored)
    const [archived] = await db
      .select()
      .from(deletedCustomersTable)
      .where(eq(deletedCustomersTable.id, id))
      .limit(1);
    if (!archived) return res.status(404).json({ error: "Deleted customer not found" });
    if (archived.restoredAt) return res.status(409).json({ error: "Customer was already restored" });

    // Reject if phone or QR code is already in use
    const conflict = await db
      .select({ id: customersTable.id })
      .from(customersTable)
      .where(or(eq(customersTable.phone, archived.phone), eq(customersTable.qrCode, archived.qrCode)))
      .limit(1);
    if (conflict.length > 0) {
      return res.status(409).json({
        error: "Cannot restore: phone number or QR code already belongs to another customer",
      });
    }

    // Check station still exists
    const [station] = await db
      .select({ id: stationsTable.id })
      .from(stationsTable)
      .where(eq(stationsTable.id, archived.stationId))
      .limit(1);
    if (!station) return res.status(400).json({ error: "Original station no longer exists" });

    // Re-insert the customer row
    const [restored] = await db
      .transaction(async (tx) => {
        const [customer] = await tx
          .insert(customersTable)
          .values({
            stationId: archived.stationId,
            fullName: archived.fullName,
            phone: archived.phone,
            points: archived.points,
            qrCode: archived.qrCode,
            createdAt: archived.originalCreatedAt ?? new Date(),
            lastUpdatedDate: new Date(),
          })
          .returning();

        const archivedTransactions = await tx
          .select()
          .from(deletedCustomerTransactionsTable)
          .where(eq(deletedCustomerTransactionsTable.deletedCustomerId, id))
          .orderBy(deletedCustomerTransactionsTable.createdAt);

        if (archivedTransactions.length) {
          const restoredTransactions = archivedTransactions.map((transaction) => ({
              customerId: customer.id,
              stationId: transaction.stationId,
              staffId: transaction.staffId,
              staffName: transaction.staffName,
              type: transaction.type,
              fuelType: transaction.fuelType,
              amount: transaction.amount,
              pointsEarned: transaction.pointsEarned,
              staffMessage: transaction.staffMessage,
              balanceAfter: transaction.balanceAfter,
              // Archived keys remain in the archive; restored ledger rows should
              // not collide with idempotency keys used after the customer was deleted.
              idempotencyKey: null,
              source: transaction.source,
              voidedAt: transaction.voidedAt,
              voidedBy: transaction.voidedBy,
              createdAt: transaction.createdAt,
            }));
          for (let offset = 0; offset < restoredTransactions.length; offset += 500) {
            await tx
              .insert(transactionsTable)
              .values(restoredTransactions.slice(offset, offset + 500));
          }
        }

        await tx
          .update(deletedCustomersTable)
          .set({ restoredAt: new Date(), restoredBy: req.admin!.username })
          .where(eq(deletedCustomersTable.id, id));

        await tx.insert(auditLogTable).values({
          accountId: req.admin!.adminId,
          accountUsername: req.admin!.username,
          action: "restore_customer",
          entityType: "customer",
          entityIds: JSON.stringify([customer.id]),
          details: JSON.stringify({
            originalId: archived.originalId,
            name: archived.fullName,
            phone: archived.phone,
            points: archived.points,
            transactionsRestored: archivedTransactions.length,
          }),
        });

        return [customer] as const;
      });

    return res.json({ restored, message: "Customer restored successfully" });
  },
);

export default router;
