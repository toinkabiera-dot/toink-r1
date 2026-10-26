import { createHash, randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { adminSessionsTable, adminSubaccountsTable, db } from "@workspace/db";
import { AdminTokenPayload, signAdminToken, SUBACCOUNT_ADMIN_PERMISSIONS } from "./jwt";
import { tenYearSessionExpiry } from "./session-expiry";
import bcrypt from "bcryptjs";

type AdminAccount = typeof adminSubaccountsTable.$inferSelect;

export interface AdminAuthResult {
  token: string;
  refreshToken: string;
  sessionId: number;
  isMaster: boolean;
  fullName: string;
  allowedStations: number[];
  permissions: Record<string, boolean>;
}

function hashRefreshToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

function createRefreshToken(): string {
  return randomBytes(48).toString("hex");
}

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function makeAuthResult(account: AdminAccount, refreshToken: string, sessionId: number): AdminAuthResult {
  const isMaster = account.accountType === "master";
  const allowedStations: number[] = [];
  const permissions = isMaster ? {} : { ...SUBACCOUNT_ADMIN_PERMISSIONS };

  const claims: AdminTokenPayload = {
    adminId: account.id,
    sessionId,
    username: account.username,
    accountType: isMaster ? "master" : "sub",
    fullName: account.fullName,
    allowedStations,
    permissions,
  };

  return {
    token: signAdminToken(claims),
    refreshToken,
    sessionId,
    isMaster,
    fullName: account.fullName,
    allowedStations,
    permissions,
  };
}

export async function verifyAdminAccountPassword(adminId: number, password: string): Promise<boolean> {
  const [account] = await db
    .select({ passwordHash: adminSubaccountsTable.passwordHash, password: adminSubaccountsTable.password })
    .from(adminSubaccountsTable)
    .where(eq(adminSubaccountsTable.id, adminId))
    .limit(1);
  if (!account) return false;
  if (account.passwordHash) return bcrypt.compare(password, account.passwordHash);
  return account.password === password;
}

export async function createAdminSession(account: AdminAccount): Promise<AdminAuthResult> {
  const createdAt = new Date();
  const refreshToken = createRefreshToken();
  const [session] = await db.insert(adminSessionsTable).values({
    adminId: account.id,
    refreshTokenHash: hashRefreshToken(refreshToken),
    expiresAt: tenYearSessionExpiry(createdAt),
    lastUsedAt: createdAt,
    createdAt,
    isRevoked: false,
  }).returning({ id: adminSessionsTable.id });
  if (!session) throw new Error("Admin session could not be created");
  return makeAuthResult(account, refreshToken, session.id);
}

/**
 * Rotates a refresh token and reloads current account permissions before
 * issuing a new short-lived access token. The conditional update prevents
 * the same refresh token from being accepted twice.
 */
export async function rotateAdminSession(rawToken: string): Promise<AdminAuthResult | null> {
  const oldHash = hashRefreshToken(rawToken);
  const [session] = await db
    .select()
    .from(adminSessionsTable)
    .where(eq(adminSessionsTable.refreshTokenHash, oldHash))
    .limit(1);

  const now = new Date();
  const absoluteExpiresAt = session ? tenYearSessionExpiry(session.createdAt) : null;
  if (!session || session.isRevoked || !absoluteExpiresAt || absoluteExpiresAt <= now) return null;

  const [account] = await db
    .select()
    .from(adminSubaccountsTable)
    .where(eq(adminSubaccountsTable.id, session.adminId))
    .limit(1);

  if (!account || !account.isActive) {
    await db
      .update(adminSessionsTable)
      .set({ isRevoked: true })
      .where(eq(adminSessionsTable.id, session.id));
    return null;
  }

  const refreshToken = createRefreshToken();
  const updated = await db
    .update(adminSessionsTable)
    .set({
      refreshTokenHash: hashRefreshToken(refreshToken),
      expiresAt: absoluteExpiresAt,
      lastUsedAt: now,
    })
    .where(
      and(
        eq(adminSessionsTable.id, session.id),
        eq(adminSessionsTable.refreshTokenHash, oldHash),
        eq(adminSessionsTable.isRevoked, false),
      ),
    )
    .returning({ id: adminSessionsTable.id });

  if (!updated[0]) return null;
  return makeAuthResult(account, refreshToken, session.id);
}

export async function revokeAdminSession(rawToken: string): Promise<void> {
  await db
    .update(adminSessionsTable)
    .set({ isRevoked: true })
    .where(eq(adminSessionsTable.refreshTokenHash, hashRefreshToken(rawToken)));
}

export async function revokeAdminSessions(adminId: number): Promise<void> {
  await db
    .update(adminSessionsTable)
    .set({ isRevoked: true })
    .where(eq(adminSessionsTable.adminId, adminId));
}
