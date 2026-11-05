//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Router } from "express";
import { and, desc, eq, gte, inArray, isNull } from "drizzle-orm";
import { db, adminSubaccountsTable, customersTable, duplicateAlertsTable, staffTable, stationsTable, transactionsTable } from "@workspace/db";
import {
  GetAdminNotificationAlertsQueryParams,
  GetAdminNotificationAlertsResponse,
} from "@workspace/api-zod";
import { addFCMToken, getConfig, getNotificationHistory } from "../lib/fcm";
import { requireAdminAuth } from "../middleware/adminAuth";

const router = Router();

router.get("/admin/notifications/alerts", requireAdminAuth, async (req, res): Promise<void> => {
  const parsed = GetAdminNotificationAlertsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const limit = parsed.data.limit ?? 200;
  const allowedStations = req.admin?.allowedStations ?? [];
  const isScoped = req.admin?.accountType !== "master" && allowedStations.length > 0;
  const stationFilter = isScoped ? inArray(stationsTable.id, allowedStations) : undefined;

  const [duplicates, highPointTransactions, accountRows] = await Promise.all([
    db.select({
      id: duplicateAlertsTable.id,
      stationId: duplicateAlertsTable.stationId,
      customerId: duplicateAlertsTable.customerId,
      stationName: stationsTable.name,
      customerName: duplicateAlertsTable.customerName,
      customerPhone: customersTable.phone,
      staffName: duplicateAlertsTable.staffName,
      points: duplicateAlertsTable.points,
      staffMessage: duplicateAlertsTable.staffMessage,
      createdAt: duplicateAlertsTable.createdAt,
      status: duplicateAlertsTable.status,
    })
      .from(duplicateAlertsTable)
      .leftJoin(stationsTable, eq(duplicateAlertsTable.stationId, stationsTable.id))
      .leftJoin(customersTable, eq(duplicateAlertsTable.customerId, customersTable.id))
      .where(isScoped ? inArray(duplicateAlertsTable.stationId, allowedStations) : undefined)
      .orderBy(desc(duplicateAlertsTable.createdAt))
      .limit(limit),
    db.select({
      id: transactionsTable.id,
      stationId: transactionsTable.stationId,
      customerId: transactionsTable.customerId,
      stationName: stationsTable.name,
      customerName: customersTable.fullName,
      customerPhone: customersTable.phone,
      staffName: staffTable.fullName,
      points: transactionsTable.pointsEarned,
      staffMessage: transactionsTable.staffMessage,
      createdAt: transactionsTable.createdAt,
    })
      .from(transactionsTable)
      .leftJoin(stationsTable, eq(transactionsTable.stationId, stationsTable.id))
      .leftJoin(customersTable, eq(transactionsTable.customerId, customersTable.id))
      .leftJoin(staffTable, eq(transactionsTable.staffId, staffTable.id))
      .where(and(
        eq(transactionsTable.type, "earn"),
        gte(transactionsTable.pointsEarned, 500),
        isNull(transactionsTable.voidedAt),
        stationFilter,
      ))
      .orderBy(desc(transactionsTable.createdAt))
      .limit(limit),
    db.select({ notificationsReadAt: adminSubaccountsTable.notificationsReadAt })
      .from(adminSubaccountsTable)
      .where(eq(adminSubaccountsTable.id, req.admin!.adminId))
      .limit(1),
  ]);
  const notificationsReadAt = accountRows[0]?.notificationsReadAt ?? null;

  const alerts = [
    ...duplicates.map(row => ({
      id: `duplicate-${row.id}`,
      type: "duplicate" as const,
      stationId: row.stationId,
      customerId: row.customerId,
      stationName: row.stationName,
      customerName: row.customerName,
      customerPhone: row.customerPhone,
      staffName: row.staffName,
      points: row.points,
      staffMessage: row.staffMessage,
      createdAt: row.createdAt,
      status: row.status,
    })),
    ...highPointTransactions.map(row => ({
      id: `high-points-${row.id}`,
      type: "high_points" as const,
      stationId: row.stationId,
      customerId: row.customerId,
      stationName: row.stationName,
      customerName: row.customerName,
      customerPhone: row.customerPhone,
      staffName: row.staffName,
      points: row.points,
      staffMessage: row.staffMessage,
      createdAt: row.createdAt,
      status: "recorded" as const,
    })),
  ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, limit);

  res.json(GetAdminNotificationAlertsResponse.parse(alerts.map(alert => ({
    ...alert,
    isRead: notificationsReadAt !== null && alert.createdAt <= notificationsReadAt,
  }))));
});

router.post("/admin/notifications/read", requireAdminAuth, async (req, res): Promise<void> => {
  const [account] = await db.update(adminSubaccountsTable)
    .set({ notificationsReadAt: new Date() })
    .where(eq(adminSubaccountsTable.id, req.admin!.adminId))
    .returning({ notificationsReadAt: adminSubaccountsTable.notificationsReadAt });
  if (!account) {
    res.status(404).json({ error: "Admin account not found" });
    return;
  }
  res.json(account);
});

/**
 * GET /notifications/feed?sinceId=<n>
 * Returns recent notification events (newest first) for the admin bell.
 * With sinceId, returns only events newer than that id.
 */
router.get("/notifications/feed", requireAdminAuth, (req, res) => {
  const sinceIdRaw = req.query.sinceId;
  const sinceId = sinceIdRaw !== undefined ? Number(sinceIdRaw) : undefined;
  const items = getNotificationHistory(
    sinceId !== undefined && Number.isFinite(sinceId) && sinceId > 0 ? sinceId : undefined,
  );
  return res.json({ items });
});

/**
 * POST /notifications/fcm-token
 * Admin browser calls this after receiving its FCM registration token.
 * Token is persisted so the server can send push messages to it.
 */
router.post("/notifications/fcm-token", (req, res) => {
  const { token } = req.body as { token?: string };
  if (!token || typeof token !== "string" || !token.trim()) {
    return res.status(400).json({ error: "token required" });
  }
  addFCMToken(token.trim());
  return res.json({ ok: true });
});

/**
 * GET /notifications/settings
 * Returns current notification configuration (threshold, registered token count).
 */
router.get("/notifications/settings", (_req, res) => {
  const cfg = getConfig();
  return res.json({
    tokenCount: cfg.fcmTokens.length,
  });
});

export default router;
