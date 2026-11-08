import { createHash, randomBytes } from "crypto";
import { db, adminSessionsTable } from "@workspace/db";
import { eq } from "drizzle-orm";

/** Create a per-login session with no inactivity expiry. Only a logout revokes it. */
export async function createAdminSession(adminId: number): Promise<number> {
  const [session] = await db
    .insert(adminSessionsTable)
    .values({
      adminId,
      deviceId: `admin-web-${randomBytes(12).toString("hex")}`,
      refreshTokenHash: createHash("sha256").update(randomBytes(48)).digest("hex"),
      expiresAt: null,
      lastUsedAt: new Date(),
      isRevoked: false,
    })
    .returning({ id: adminSessionsTable.id });

  return session.id;
}

export async function revokeAdminSession(sessionId: number): Promise<void> {
  await db
    .update(adminSessionsTable)
    .set({ isRevoked: true, lastUsedAt: new Date() })
    .where(eq(adminSessionsTable.id, sessionId));
}
