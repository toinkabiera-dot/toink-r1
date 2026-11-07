//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { pgTable, serial, text, integer, boolean, timestamp, real, unique, index, uniqueIndex } from "drizzle-orm/pg-core";
export { unique };
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const stationsTable = pgTable("stations", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  username: text("username").notNull().unique(),
  password: text("password").notNull().default(""), // legacy plaintext — kept for old stations not yet re-hashed
  passwordHash: text("password_hash"), // bcrypt hash — preferred when non-null
  createdAt: timestamp("created_at").defaultNow().notNull(),
  // Token countdown — starts at 365, decremented by 1 each day automatically.
  // Only the master admin can modify this value.
  tokens: integer("tokens").default(365).notNull(),
});

export const insertStationSchema = createInsertSchema(stationsTable).omit({ id: true, createdAt: true });
export type InsertStation = z.infer<typeof insertStationSchema>;
export type Station = typeof stationsTable.$inferSelect;

export const staffTable = pgTable("staff", {
  id: serial("id").primaryKey(),
  stationId: integer("station_id").references(() => stationsTable.id, { onDelete: "cascade" }).notNull(),
  fullName: text("full_name").notNull(),
  pinCode: text("pin_code").notNull(),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertStaffSchema = createInsertSchema(staffTable).omit({ id: true, createdAt: true });
export type InsertStaff = z.infer<typeof insertStaffSchema>;
export type Staff = typeof staffTable.$inferSelect;

export const customersTable = pgTable("customers", {
  id: serial("id").primaryKey(),
  stationId: integer("station_id").references(() => stationsTable.id, { onDelete: "cascade" }).notNull(),
  fullName: text("full_name").notNull(),
  phone: text("phone").notNull().unique(),
  points: real("points").default(0).notNull(),
  qrCode: text("qr_code").notNull().unique(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  // Tracks the last time points were added or updated for this customer.
  // Used by the daily inactive-customer cleanup to permanently delete records
  // that have not had any points activity for 365+ days.
  lastUpdatedDate: timestamp("last_updated_date").defaultNow(),
});

export const insertCustomerSchema = createInsertSchema(customersTable).omit({ id: true, createdAt: true, points: true, qrCode: true });
export type InsertCustomer = z.infer<typeof insertCustomerSchema>;
export type Customer = typeof customersTable.$inferSelect;

export const customerNameEditsTable = pgTable("customer_name_edits", {
  id: serial("id").primaryKey(),
  customerId: integer("customer_id").references(() => customersTable.id, { onDelete: "cascade" }).notNull(),
  previousName: text("previous_name").notNull(),
  newName: text("new_name").notNull(),
  staffId: integer("staff_id"),
  staffName: text("staff_name").notNull(),
  stationId: integer("station_id"),
  stationName: text("station_name").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertCustomerNameEditSchema = createInsertSchema(customerNameEditsTable).omit({ id: true, createdAt: true });
export type InsertCustomerNameEdit = z.infer<typeof insertCustomerNameEditSchema>;
export type CustomerNameEdit = typeof customerNameEditsTable.$inferSelect;

export const transactionsTable = pgTable("transactions", {
  id: serial("id").primaryKey(),
  stationId: integer("station_id").references(() => stationsTable.id).notNull(),
  customerId: integer("customer_id").references(() => customersTable.id).notNull(),
  staffId: integer("staff_id").references(() => staffTable.id),
  staffName: text("staff_name"),
  type: text("type", { enum: ["earn", "redeem"] }).notNull(),
  fuelType: text("fuel_type"),
  amount: real("amount"),
  pointsEarned: real("points_earned").notNull(),
  staffMessage: text("staff_message"),
  balanceAfter: real("balance_after").notNull(),
  // Offline-sync duplicate protection: clients supply a stable UUID per transaction attempt.
  // The server rejects (409) any second insert with the same key for the same station.
  idempotencyKey: text("idempotency_key").unique(),
  // Origin of the transaction: 'mobile_otp' = mobile-web SMS-verified redemption,
  // 'station_api' = station offline-sync API. NULL = legacy rows (pre-tagging;
  // all legacy redeems came from the mobile OTP flow).
  source: text("source"),
  // Voided ledger entries remain visible for audit, but their point effect is reversed.
  voidedAt: timestamp("voided_at"),
  voidedBy: integer("voided_by"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type Transaction = typeof transactionsTable.$inferSelect;

export const duplicateAlertsTable = pgTable("duplicate_alerts", {
  id: serial("id").primaryKey(),
  stationId: integer("station_id").references(() => stationsTable.id, { onDelete: "cascade" }).notNull(),
  customerId: integer("customer_id").references(() => customersTable.id, { onDelete: "cascade" }).notNull(),
  staffId: integer("staff_id").references(() => staffTable.id),
  customerName: text("customer_name").notNull(),
  staffName: text("staff_name"),
  fuelType: text("fuel_type").notNull(),
  amount: real("amount").notNull(),
  points: real("points").notNull(),
  staffMessage: text("staff_message"),
  idempotencyKey: text("idempotency_key").unique(),
  status: text("status", { enum: ["pending", "deleted"] }).notNull().default("pending"),
  deletedAt: timestamp("deleted_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  index("duplicate_alerts_station_status_created_idx").on(table.stationId, table.status, table.createdAt),
]);
export type DuplicateAlert = typeof duplicateAlertsTable.$inferSelect;

// ── NEW TABLES ────────────────────────────────────────────────────────────

export const pointRatesTable = pgTable("point_rates", {
  id: serial("id").primaryKey(),
  fuelType: text("fuel_type", { enum: ["unleaded", "diesel", "premium"] }).notNull().unique(),
  multiplier: real("multiplier").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type PointRate = typeof pointRatesTable.$inferSelect;

export const rewardsTable = pgTable("rewards", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  imageUrl: text("image_url"),
  pointsRequired: real("points_required").notNull(),
  description: text("description"),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type Reward = typeof rewardsTable.$inferSelect;

export const stationDevicesTable = pgTable("station_devices", {
  id: serial("id").primaryKey(),
  stationId: integer("station_id").references(() => stationsTable.id, { onDelete: "cascade" }).notNull(),
  deviceId: text("device_id").notNull(),
  brandModel: text("brand_model"),
  lastActive: timestamp("last_active").defaultNow().notNull(),
  isActive: boolean("is_active").default(true).notNull(),
});

export type StationDevice = typeof stationDevicesTable.$inferSelect;

export const stationSettingsTable = pgTable("station_settings", {
  id: serial("id").primaryKey(),
  stationId: integer("station_id").references(() => stationsTable.id, { onDelete: "cascade" }).notNull().unique(),
  maxDevices: integer("max_devices").default(3).notNull(),
  pointsPrice: real("points_price").default(0).notNull(),
});

export type StationSettings = typeof stationSettingsTable.$inferSelect;

export const adminSubaccountsTable = pgTable("admin_subaccounts", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  password: text("password").notNull().default(""), // legacy plaintext — kept for old rows; never populated for new accounts
  passwordHash: text("password_hash").notNull().default(""), // bcrypt hash (cost 12) — authoritative
  accountType: text("account_type").notNull().default("sub"), // 'master' | 'sub'
  fullName: text("full_name").notNull(),
  permissionsJson: text("permissions_json").notNull().default('{}'),
  allowedStations: text("allowed_stations").notNull().default('[]'),
  isActive: boolean("is_active").default(true).notNull(),
  notificationsReadAt: timestamp("notifications_read_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type AdminSubaccount = typeof adminSubaccountsTable.$inferSelect;

// ── BLOGGER WEBSITE SETTINGS ────────────────────────────────────────────────

export const bloggerSettingsTable = pgTable("blogger_settings", {
  id: serial("id").primaryKey(),
  blogUrl: text("blog_url").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type BloggerSettings = typeof bloggerSettingsTable.$inferSelect;

// ── FUEL MANAGEMENT TABLES ────────────────────────────────────────────────────

export const fuelLevelsTable = pgTable("fuel_levels", {
  id: serial("id").primaryKey(),
  stationId: integer("station_id").references(() => stationsTable.id, { onDelete: "cascade" }).notNull(),
  staffId: integer("staff_id").references(() => staffTable.id).notNull(),
  shift: text("shift", { enum: ["06:00-13:00", "13:00-17:30", "17:30-06:00"] }).notNull(),
  shiftDate: text("shift_date").notNull(),
  fuelType: text("fuel_type", { enum: ["unleaded", "diesel", "premium"] }).notNull(),
  beginningLevel: real("beginning_level").notNull(),
  dischargeLevel: real("discharge_level").default(0).notNull(),
  sales: real("sales").notNull(),
  calculatedEnding: real("calculated_ending").notNull(),
  actualEnding: real("actual_ending").notNull(),
  variance: real("variance").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type FuelLevel = typeof fuelLevelsTable.$inferSelect;

export const stationTankSettingsTable = pgTable("station_tank_settings", {
  id: serial("id").primaryKey(),
  stationId: integer("station_id").references(() => stationsTable.id, { onDelete: "cascade" }).notNull().unique(),
  unleadedLimit: real("unleaded_limit").default(6000).notNull(),
  dieselLimit: real("diesel_limit").default(6000).notNull(),
  premiumLimit: real("premium_limit").default(6000).notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type StationTankSettings = typeof stationTankSettingsTable.$inferSelect;

// ── STATION SESSIONS (refresh-token persistence) ──────────────────────────────
// Stores one row per logged-in device. The raw refresh token never touches the
// DB — only a SHA-256 hex digest is stored so a compromised DB can't be replayed.

export const stationSessionsTable = pgTable("station_sessions", {
  id: serial("id").primaryKey(),
  stationId: integer("station_id").references(() => stationsTable.id, { onDelete: "cascade" }).notNull(),
  deviceId: text("device_id").notNull(),
  refreshTokenHash: text("refresh_token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  lastUsedAt: timestamp("last_used_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  isRevoked: boolean("is_revoked").default(false).notNull(),
});

export type StationSessionRow = typeof stationSessionsTable.$inferSelect;

// ── AUDIT LOG ─────────────────────────────────────────────────────────────────
// Tracks every significant admin action so the master admin can review history.

export const auditLogTable = pgTable("audit_log", {
  id:                serial("id").primaryKey(),
  accountId:         integer("account_id"),          // null = master admin
  accountUsername:   text("account_username").notNull(),
  action:            text("action").notNull(),        // "delete_customers", "restore_customer", etc.
  entityType:        text("entity_type"),             // "customer", "account"
  entityIds:         text("entity_ids"),              // JSON array of affected IDs
  details:           text("details"),                 // JSON — extra human-readable context
  createdAt:         timestamp("created_at").defaultNow().notNull(),
});

export type AuditLog = typeof auditLogTable.$inferSelect;

// ── DELETED CUSTOMERS (soft-delete store) ─────────────────────────────────────
// When a customer is "deleted" the row is archived here. Master admin can restore.

export const deletedCustomersTable = pgTable("deleted_customers", {
  id:                  serial("id").primaryKey(),
  originalId:          integer("original_id").notNull(),
  stationId:           integer("station_id").notNull(),
  stationName:         text("station_name").notNull().default(""),
  fullName:            text("full_name").notNull(),
  phone:               text("phone").notNull(),
  points:              real("points").notNull(),
  qrCode:              text("qr_code").notNull(),
  originalCreatedAt:   timestamp("original_created_at"),
  deletedAt:           timestamp("deleted_at").defaultNow().notNull(),
  deletedBy:           text("deleted_by").notNull(),
  deletedByAccountId:  integer("deleted_by_account_id"), // null = master
  restoredAt:          timestamp("restored_at"),          // null until restored
  restoredBy:          text("restored_by"),
});

export type DeletedCustomer = typeof deletedCustomersTable.$inferSelect;

export const deletedCustomerTransactionsTable = pgTable("deleted_customer_transactions", {
  id: serial("id").primaryKey(),
  deletedCustomerId: integer("deleted_customer_id")
    .references(() => deletedCustomersTable.id, { onDelete: "cascade" })
    .notNull(),
  originalTransactionId: integer("original_transaction_id").notNull(),
  stationId: integer("station_id").notNull(),
  staffId: integer("staff_id"),
  staffName: text("staff_name"),
  type: text("type", { enum: ["earn", "redeem"] }).notNull(),
  fuelType: text("fuel_type"),
  amount: real("amount"),
  pointsEarned: real("points_earned").notNull(),
  staffMessage: text("staff_message"),
  balanceAfter: real("balance_after").notNull(),
  idempotencyKey: text("idempotency_key"),
  source: text("source"),
  voidedAt: timestamp("voided_at"),
  voidedBy: integer("voided_by"),
  createdAt: timestamp("created_at").notNull(),
}, (table) => [
  index("deleted_customer_transactions_archive_idx").on(table.deletedCustomerId, table.createdAt),
]);

export type DeletedCustomerTransaction = typeof deletedCustomerTransactionsTable.$inferSelect;

// Preserve existing operational tables that predate this schema snapshot.
// Keeping them represented here prevents schema pushes from dropping their data.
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

export const earnApprovalsTable = pgTable("earn_approvals", {
  id: serial("id").primaryKey(),
  stationId: integer("station_id").references(() => stationsTable.id).notNull(),
  customerId: integer("customer_id").references(() => customersTable.id).notNull(),
  staffId: integer("staff_id").references(() => staffTable.id).notNull(),
  fuelType: text("fuel_type").notNull(),
  amount: real("amount").notNull(),
  pointsEarned: real("points_earned").notNull(),
  idempotencyKey: text("idempotency_key").unique(),
  status: text("status").notNull().default("pending"),
  matchedTransactionId: integer("matched_transaction_id").references(() => transactionsTable.id),
  matchedApprovalId: integer("matched_approval_id"),
  transactionId: integer("transaction_id").references(() => transactionsTable.id).unique(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  decidedAt: timestamp("decided_at"),
  decidedById: integer("decided_by_id"),
  decidedByUsername: text("decided_by_username"),
  decidedByName: text("decided_by_name"),
  decidedByType: text("decided_by_type"),
});

export const socialPostsTable = pgTable("social_posts", {
  id: serial("id").primaryKey(),
  postType: text("post_type").notNull().default("post"),
  content: text("content").notNull().default(""),
  mediaKey: text("media_key"),
  mediaType: text("media_type"),
  createdBy: text("created_by").notNull().default("HQ Admin"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
  index("social_posts_created_at_idx").on(table.createdAt),
]);

export const socialPostLikesTable = pgTable("social_post_likes", {
  id: serial("id").primaryKey(),
  postId: integer("post_id").references(() => socialPostsTable.id, { onDelete: "cascade" }).notNull(),
  visitorId: text("visitor_id").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  uniqueIndex("social_post_likes_post_visitor_idx").on(table.postId, table.visitorId),
]);
