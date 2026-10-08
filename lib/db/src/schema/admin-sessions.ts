import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { boolean, integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

// Admin refresh tokens are stored only as SHA-256 hashes so a database read
// cannot be used to replay a remembered login.
export const adminSessionsTable = pgTable("admin_sessions", {
  id: serial("id").primaryKey(),
  adminId: integer("admin_id").notNull(),
  deviceId: text("device_id").notNull().default("admin-web"),
  refreshTokenHash: text("refresh_token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  lastUsedAt: timestamp("last_used_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  isRevoked: boolean("is_revoked").default(false).notNull(),
});

export const insertAdminSessionSchema = createInsertSchema(adminSessionsTable).omit({
  id: true,
  createdAt: true,
});
export type InsertAdminSession = z.infer<typeof insertAdminSessionSchema>;
export type AdminSessionRow = typeof adminSessionsTable.$inferSelect;
