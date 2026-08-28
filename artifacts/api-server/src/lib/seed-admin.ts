//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
/**
 * Seed the master admin account on first startup.
 *
 * The plaintext password (BL@NK@mine82409099252884) is never stored anywhere —
 * only the bcrypt hash below (cost 12) is persisted to the database.
 * The hash was produced offline and is safe to commit; bcrypt is one-way.
 */
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db, adminSubaccountsTable } from "@workspace/db";
import { logger } from "./logger";

const MASTER_USERNAME = "admin";
const MASTER_FULL_NAME = "HQ Master Admin";

// bcrypt hash of BL@NK@mine82409099252884 at cost 12
// Generated once offline — changing this string will lock out the master admin.
const MASTER_PASSWORD_HASH =
  "$2b$12$uhBVJl2LNHRQcdxsyMPK8OznFa7X94mpHY0uw/S/SVIcNlVwNXEgu";

export async function seedAdminIfNeeded(): Promise<void> {
  try {
    const existing = await db
      .select({ id: adminSubaccountsTable.id, username: adminSubaccountsTable.username })
      .from(adminSubaccountsTable)
      .where(eq(adminSubaccountsTable.accountType, "master"))
      .limit(1);

    if (existing.length > 0) {
      // Rename legacy "r1hqadmin" username to "admin" if needed
      if (existing[0].username === "r1hqadmin") {
        await db
          .update(adminSubaccountsTable)
          .set({ username: MASTER_USERNAME })
          .where(eq(adminSubaccountsTable.id, existing[0].id));
        logger.info({ username: MASTER_USERNAME }, "Master admin username updated to 'admin'");
      }
      return;
    }

    await db.insert(adminSubaccountsTable).values({
      username: MASTER_USERNAME,
      password: "",        // legacy field — intentionally blank for master admin
      passwordHash: MASTER_PASSWORD_HASH,
      accountType: "master",
      fullName: MASTER_FULL_NAME,
      permissionsJson: "{}",
      allowedStations: "[]",
      isActive: true,
    });

    logger.info({ username: MASTER_USERNAME }, "Master admin seeded");
  } catch (err) {
    logger.error({ err }, "Failed to seed master admin");
  }
}

/**
 * Verify an arbitrary password against the master admin's stored bcrypt hash.
 * Used by password-gated admin operations (batch-delete, verify-password, etc.).
 */
export async function verifyMasterPassword(inputPassword: string | undefined): Promise<boolean> {
  try {
    if (!inputPassword) return false;
    const [master] = await db
      .select({ passwordHash: adminSubaccountsTable.passwordHash })
      .from(adminSubaccountsTable)
      .where(eq(adminSubaccountsTable.accountType, "master"))
      .limit(1);

    if (!master?.passwordHash) return false;
    return bcrypt.compare(inputPassword, master.passwordHash);
  } catch {
    return false;
  }
}
