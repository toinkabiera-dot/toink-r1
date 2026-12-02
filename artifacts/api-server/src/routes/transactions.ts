//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Router } from "express";
import { eq, desc, and, gte, gt, lte, sql, isNull } from "drizzle-orm";
import { db, customersTable, transactionsTable, staffTable, pointRatesTable, duplicateAlertsTable } from "@workspace/db";
import { EarnPointsBody, GetStationHighPointAlertsResponse, RedeemPointsBody } from "@workspace/api-zod";
import { requireStation } from "../middleware/requireStation";
import { sendPushNotification } from "../lib/fcm";
import {
  approvePendingDuplicateAlert,
  restoreDeletedDuplicateAlert,
  softDeletePendingDuplicateAlert,
} from "../lib/duplicate-alert-review";

const router = Router();

async function calcPoints(fuelType: string, amount: number): Promise<number> {
  // Use live rates from DB; fall back to defaults if not seeded yet
  const rates = await db.select().from(pointRatesTable);
  const rateMap: Record<string, number> = { unleaded: 1, diesel: 1, premium: 2 };
  for (const r of rates) {
    rateMap[r.fuelType] = r.multiplier;
  }
  const multiplier = rateMap[fuelType] ?? 1;
  return amount * multiplier;
}

// requireStation verifies the JWT and attaches req.verifiedStation.
// The stationId for the transaction is taken ONLY from the verified token —
// never from the request body — so a station cannot assign points to another branch.
router.post("/customers/:customerId/earn", requireStation, async (req, res) => {
  const customerId = parseInt(String(req.params.customerId), 10);
  if (isNaN(customerId)) return res.status(400).json({ error: "Invalid customerId" });

  const parsed = EarnPointsBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request body" });

  // stationId comes from the verified JWT — ignore any stationId in the body
  const stationId = req.verifiedStation!.stationId;
  const { staffId, fuelType, amount } = parsed.data;
  const staffMessage = parsed.data.staffMessage?.trim() || null;

  // Offline-sync duplicate protection: if client supplies an idempotencyKey,
  // return the existing transaction instead of inserting a duplicate.
  const idempotencyKey = typeof req.body.idempotencyKey === "string" && req.body.idempotencyKey.trim()
    ? req.body.idempotencyKey.trim()
    : null;

  if (idempotencyKey) {
    const existing = await db
      .select()
      .from(transactionsTable)
      .where(eq(transactionsTable.idempotencyKey, idempotencyKey))
      .limit(1);
    if (existing[0]) {
      const cust = await db.select().from(customersTable).where(eq(customersTable.id, customerId)).limit(1);
      const staffRow = await db.select({ fullName: staffTable.fullName }).from(staffTable).where(eq(staffTable.id, staffId)).limit(1);
      return res.status(200).json({
        transaction: {
          ...existing[0],
          customerName: cust[0]?.fullName ?? null,
          customerPhone: cust[0]?.phone ?? null,
          customerQrCode: cust[0]?.qrCode ?? null,
          staffName: staffRow[0]?.fullName ?? null,
        },
        newBalance: existing[0].balanceAfter,
        deduplicated: true,
      });
    }
    const [existingAlert] = await db.select().from(duplicateAlertsTable)
      .where(and(
        eq(duplicateAlertsTable.stationId, stationId),
        eq(duplicateAlertsTable.idempotencyKey, idempotencyKey),
      )).limit(1);
    if (existingAlert) {
      if (existingAlert.status === "deleted") {
        return res.status(409).json({ error: "This duplicate submission was already deleted" });
      }
      const [cust] = await db.select().from(customersTable).where(eq(customersTable.id, customerId)).limit(1);
      return res.status(200).json({
        transaction: null,
        newBalance: cust?.points ?? 0,
        duplicatePending: true,
        alertId: existingAlert.id,
        pointsToReview: existingAlert.points,
        deduplicated: true,
      });
    }
  }

  const pointsEarned = await calcPoints(fuelType, amount);
  if (pointsEarned >= 500 && !staffMessage) {
    return res.status(400).json({ error: "A message is required for point additions of 500 or more" });
  }
  const earned = await db.transaction(async (tx) => {
    const [customer] = await tx.select().from(customersTable)
      .where(eq(customersTable.id, customerId)).for("update").limit(1);
    if (!customer) return { kind: "not_found" as const };

    // Serialize same-station, same-name, same-points attempts so two concurrent
    // submissions cannot both pass the 5-second duplicate check.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(
      ${stationId}::text || '|' || lower(trim(${customer.fullName})) || '|' || ${pointsEarned}::text
    ))`);
    const duplicateSince = new Date(Date.now() - 5_000);
    const [recentMatch] = await tx.select({ id: transactionsTable.id })
      .from(transactionsTable)
      .innerJoin(customersTable, eq(transactionsTable.customerId, customersTable.id))
      .where(and(
        eq(transactionsTable.stationId, stationId),
        eq(transactionsTable.type, "earn"),
        eq(transactionsTable.pointsEarned, pointsEarned),
        isNull(transactionsTable.voidedAt),
        gte(transactionsTable.createdAt, duplicateSince),
        sql`lower(trim(${customersTable.fullName})) = lower(trim(${customer.fullName}))`,
      ))
      .orderBy(desc(transactionsTable.createdAt))
      .limit(1);

    if (recentMatch) {
      const [staff] = await tx.select({ fullName: staffTable.fullName })
        .from(staffTable).where(eq(staffTable.id, staffId)).limit(1);
      const [alert] = await tx.insert(duplicateAlertsTable).values({
        stationId, customerId, staffId, customerName: customer.fullName,
        staffName: staff?.fullName ?? null, fuelType, amount, points: pointsEarned, staffMessage,
        idempotencyKey,
      }).returning({ id: duplicateAlertsTable.id });
      return { kind: "duplicate" as const, customer, alertId: alert.id };
    }

    const [updatedCustomer] = await tx.update(customersTable)
      .set({
        points: sql`${customersTable.points} + ${pointsEarned}`,
        lastUpdatedDate: new Date(),
      })
      .where(eq(customersTable.id, customerId))
      .returning();
    if (!updatedCustomer) return { kind: "not_found" as const };

    const [transaction] = await tx.insert(transactionsTable).values({
      stationId, customerId, staffId, type: "earn", fuelType, amount,
      pointsEarned, staffMessage, balanceAfter: updatedCustomer.points, idempotencyKey,
    }).returning();
    return { kind: "earned" as const, customer: updatedCustomer, transaction };
  });

  if (earned.kind === "not_found") return res.status(404).json({ error: "Customer not found" });
  const { customer } = earned;
  if (earned.kind === "duplicate") {
    sendPushNotification(
      "Possible duplicate points entry",
      `${customer.fullName} has a matching ${pointsEarned}-point entry at station ${stationId}.`,
      { type: "duplicate_transaction", stationId: String(stationId), customerId: String(customerId), alertId: String(earned.alertId) },
    ).catch(() => {});
    return res.json({
      transaction: null,
      newBalance: customer.points,
      duplicatePending: true,
      alertId: earned.alertId,
      pointsToReview: pointsEarned,
    });
  }
  const { transaction } = earned;

  const staffRow = await db.select({ fullName: staffTable.fullName }).from(staffTable).where(eq(staffTable.id, staffId)).limit(1);

  if (pointsEarned >= 500) {
    sendPushNotification(
      "Large points addition",
      `${customer.fullName} received ${pointsEarned} points at station ${stationId}. ${staffMessage}`,
      { type: "high_points", stationId: String(stationId), customerId: String(customerId), transactionId: String(transaction.id) },
    ).catch(() => {});
  }

  return res.json({
    transaction: {
      ...transaction,
      customerName: customer.fullName,
      customerPhone: customer.phone,
      customerQrCode: customer.qrCode,
      staffName: staffRow[0]?.fullName ?? null,
    },
    newBalance: customer.points,
  });
});

// Duplicate review is tied to the station JWT, never a caller-supplied station ID.
router.get("/station/duplicate-alerts", requireStation, async (req, res) => {
  const stationId = req.verifiedStation!.stationId;
  const rows = await db.select().from(duplicateAlertsTable)
    .where(eq(duplicateAlertsTable.stationId, stationId))
    .orderBy(desc(duplicateAlertsTable.createdAt));
  return res.json(rows);
});

router.get("/station/high-point-alerts", requireStation, async (req, res): Promise<void> => {
  const stationId = req.verifiedStation!.stationId;
  const rows = await db.select({
    transactionId: transactionsTable.id,
    customerId: customersTable.id,
    customerName: customersTable.fullName,
    customerPhone: customersTable.phone,
    points: transactionsTable.pointsEarned,
    staffName: staffTable.fullName,
    staffMessage: transactionsTable.staffMessage,
    createdAt: transactionsTable.createdAt,
  })
    .from(transactionsTable)
    .innerJoin(customersTable, eq(transactionsTable.customerId, customersTable.id))
    .leftJoin(staffTable, eq(transactionsTable.staffId, staffTable.id))
    .where(and(
      eq(transactionsTable.stationId, stationId),
      eq(transactionsTable.type, "earn"),
      gte(transactionsTable.pointsEarned, 1000),
      isNull(transactionsTable.voidedAt),
    ))
    .orderBy(desc(transactionsTable.createdAt))
    .limit(100);
  res.json(GetStationHighPointAlertsResponse.parse(rows));
});

router.post("/station/duplicate-alerts/:alertId/approve", requireStation, async (req, res) => {
  const stationId = req.verifiedStation!.stationId;
  const alertId = Number(req.params.alertId);
  if (!Number.isInteger(alertId) || alertId <= 0) return res.status(400).json({ error: "Invalid alert ID" });

  const result = await db.transaction(async (tx) => {
    return approvePendingDuplicateAlert({
      findPendingAlertForUpdate: async (reviewStationId, reviewAlertId) => {
        const [alert] = await tx.select().from(duplicateAlertsTable)
          .where(and(
            eq(duplicateAlertsTable.id, reviewAlertId),
            eq(duplicateAlertsTable.stationId, reviewStationId),
            eq(duplicateAlertsTable.status, "pending"),
          ))
          .for("update").limit(1);
        return alert;
      },
      addCustomerPoints: async (customerId, points) => {
        const [customer] = await tx.update(customersTable)
          .set({
            points: sql`${customersTable.points} + ${points}`,
            lastUpdatedDate: new Date(),
          })
          .where(eq(customersTable.id, customerId))
          .returning({ points: customersTable.points });
        return customer?.points;
      },
      insertEarnTransaction: async (alert, balanceAfter) => {
        const [transaction] = await tx.insert(transactionsTable).values({
          stationId,
          customerId: alert.customerId,
          staffId: alert.staffId!,
          type: "earn",
          fuelType: alert.fuelType,
          amount: alert.amount,
          pointsEarned: alert.points,
          staffMessage: alert.staffMessage,
          balanceAfter,
          idempotencyKey: alert.idempotencyKey,
          createdAt: alert.createdAt,
        }).returning({ id: transactionsTable.id });
        return transaction.id;
      },
      removeAlert: async (reviewAlertId) => {
        await tx.delete(duplicateAlertsTable).where(eq(duplicateAlertsTable.id, reviewAlertId));
      },
    }, stationId, alertId);
  });
  if (result.kind === "not_found") return res.status(404).json({ error: "Pending duplicate alert not found" });
  if (result.kind === "staff_not_found") return res.status(409).json({ error: "Staff record no longer exists" });
  if (result.kind === "customer_not_found") return res.status(409).json({ error: "Customer no longer exists" });
  if (result.kind === "approved" && result.points > 500) {
    sendPushNotification(
      "Large points addition",
      `${result.customerName} received ${result.points} points at station ${stationId}.`,
      { type: "high_points", stationId: String(stationId), transactionId: String(result.transactionId) },
    ).catch(() => {});
  }
  return res.json({ ok: true, ...result });
});

router.post("/station/duplicate-alerts/:alertId/delete", requireStation, async (req, res) => {
  const alertId = Number(req.params.alertId);
  if (!Number.isInteger(alertId) || alertId <= 0) return res.status(400).json({ error: "Invalid alert ID" });
  const deleted = await softDeletePendingDuplicateAlert({
    softDeletePendingAlert: async (stationId, reviewAlertId) => {
      const [alert] = await db.update(duplicateAlertsTable)
        .set({ status: "deleted", deletedAt: new Date() })
        .where(and(
          eq(duplicateAlertsTable.id, reviewAlertId),
          eq(duplicateAlertsTable.stationId, stationId),
          eq(duplicateAlertsTable.status, "pending"),
        ))
        .returning({ id: duplicateAlertsTable.id });
      return !!alert;
    },
  }, req.verifiedStation!.stationId, alertId);
  if (!deleted) return res.status(404).json({ error: "Pending duplicate alert not found" });
  return res.json({ ok: true });
});

router.post("/station/duplicate-alerts/:alertId/restore", requireStation, async (req, res) => {
  const alertId = Number(req.params.alertId);
  if (!Number.isInteger(alertId) || alertId <= 0) return res.status(400).json({ error: "Invalid alert ID" });
  const restored = await restoreDeletedDuplicateAlert({
    restoreDeletedAlertBefore: async (stationId, reviewAlertId, cutoff) => {
      const [alert] = await db.update(duplicateAlertsTable)
        .set({ status: "pending", deletedAt: null })
        .where(and(
          eq(duplicateAlertsTable.id, reviewAlertId),
          eq(duplicateAlertsTable.stationId, stationId),
          eq(duplicateAlertsTable.status, "deleted"),
          gt(duplicateAlertsTable.deletedAt, cutoff),
        ))
        .returning({ id: duplicateAlertsTable.id });
      return !!alert;
    },
  }, req.verifiedStation!.stationId, alertId);
  if (!restored) return res.status(404).json({ error: "Deleted alert not found or retention period expired" });
  return res.json({ ok: true });
});
router.post("/customers/:customerId/redeem", requireStation, async (req, res) => {
  const customerId = parseInt(String(req.params.customerId), 10);
  if (isNaN(customerId)) return res.status(400).json({ error: "Invalid customerId" });

  const parsed = RedeemPointsBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request body" });

  // stationId comes from the verified JWT — ignore any stationId in the body
  const stationId = req.verifiedStation!.stationId;
  const { staffId, pointsToRedeem } = parsed.data;

  // Offline-sync duplicate protection
  const idempotencyKey = typeof req.body.idempotencyKey === "string" && req.body.idempotencyKey.trim()
    ? req.body.idempotencyKey.trim()
    : null;

  if (idempotencyKey) {
    const existing = await db
      .select()
      .from(transactionsTable)
      .where(eq(transactionsTable.idempotencyKey, idempotencyKey))
      .limit(1);
    if (existing[0]) {
      const cust = await db.select().from(customersTable).where(eq(customersTable.id, customerId)).limit(1);
      const staffRow = await db.select({ fullName: staffTable.fullName }).from(staffTable).where(eq(staffTable.id, staffId)).limit(1);
      return res.status(200).json({
        transaction: {
          ...existing[0],
          customerName: cust[0]?.fullName ?? null,
          customerPhone: cust[0]?.phone ?? null,
          customerQrCode: cust[0]?.qrCode ?? null,
          staffName: staffRow[0]?.fullName ?? null,
        },
        newBalance: existing[0].balanceAfter,
        deduplicated: true,
      });
    }
  }

  const redeemed = await db.transaction(async (tx) => {
    // Conditional relative update prevents concurrent redemptions from spending
    // the same points twice while returning the balance used by the ledger row.
    const [customer] = await tx
      .update(customersTable)
      .set({
        points: sql`${customersTable.points} - ${pointsToRedeem}`,
        lastUpdatedDate: new Date(),
      })
      .where(and(
        eq(customersTable.id, customerId),
        gte(customersTable.points, pointsToRedeem),
      ))
      .returning();

    if (!customer) {
      const [existingCustomer] = await tx
        .select({ id: customersTable.id })
        .from(customersTable)
        .where(eq(customersTable.id, customerId))
        .limit(1);
      return existingCustomer ? { kind: "insufficient" as const } : { kind: "not_found" as const };
    }

    const [transaction] = await tx.insert(transactionsTable).values({
      stationId,
      customerId,
      staffId,
      type: "redeem",
      fuelType: null,
      amount: null,
      pointsEarned: -pointsToRedeem,
      balanceAfter: customer.points,
      idempotencyKey,
      source: "station_api",
    }).returning();

    return { kind: "redeemed" as const, customer, transaction };
  });

  if (redeemed.kind === "not_found") return res.status(404).json({ error: "Customer not found" });
  if (redeemed.kind === "insufficient") return res.status(400).json({ error: "Insufficient points" });
  const { customer, transaction } = redeemed;

  const staffRow = await db.select({ fullName: staffTable.fullName }).from(staffTable).where(eq(staffTable.id, staffId)).limit(1);

  sendPushNotification(
    "🎁 Reward Redeemed",
    `${customer.fullName} redeemed ${pointsToRedeem} points. New balance: ${customer.points}.`,
    { type: "redemption", customerId: String(customerId) },
  ).catch(() => {});

  return res.json({
    transaction: {
      ...transaction,
      customerName: customer.fullName,
      customerPhone: customer.phone,
      customerQrCode: customer.qrCode,
      staffName: staffRow[0]?.fullName ?? null,
    },
    newBalance: customer.points,
  });
});

router.get("/customers/:customerId/transactions", requireStation, async (req, res) => {
  const customerId = parseInt(String(req.params.customerId), 10);
  if (isNaN(customerId)) return res.status(400).json({ error: "Invalid customerId" });
  const stationId = req.verifiedStation!.stationId;

  const rows = await db
    .select({
      id: transactionsTable.id,
      stationId: transactionsTable.stationId,
      customerId: transactionsTable.customerId,
      staffId: transactionsTable.staffId,
      type: transactionsTable.type,
      fuelType: transactionsTable.fuelType,
      amount: transactionsTable.amount,
      pointsEarned: transactionsTable.pointsEarned,
      balanceAfter: transactionsTable.balanceAfter,
      createdAt: transactionsTable.createdAt,
      staffName: staffTable.fullName,
      customerName: customersTable.fullName,
      customerPhone: customersTable.phone,
      customerQrCode: customersTable.qrCode,
    })
    .from(transactionsTable)
    .leftJoin(staffTable, eq(transactionsTable.staffId, staffTable.id))
    .leftJoin(customersTable, eq(transactionsTable.customerId, customersTable.id))
    .where(
      and(
        eq(transactionsTable.customerId, customerId),
        eq(transactionsTable.stationId, stationId),
      ),
    )
    .orderBy(desc(transactionsTable.createdAt));

  return res.json(rows);
});

router.get("/stations/:stationId/transactions", async (req, res) => {
  const stationId = parseInt(req.params.stationId);
  if (isNaN(stationId)) return res.status(400).json({ error: "Invalid stationId" });

  const { limit: limitStr, dateFrom, dateTo } = req.query as {
    limit?: string;
    dateFrom?: string;
    dateTo?: string;
  };

  const limit = limitStr ? parseInt(limitStr) : 500;

  const conditions = [eq(transactionsTable.stationId, stationId)];
  if (dateFrom) {
    const from = new Date(dateFrom);
    from.setHours(0, 0, 0, 0);
    if (!isNaN(from.getTime())) conditions.push(gte(transactionsTable.createdAt, from));
  }
  if (dateTo) {
    const to = new Date(dateTo);
    to.setHours(23, 59, 59, 999);
    if (!isNaN(to.getTime())) conditions.push(lte(transactionsTable.createdAt, to));
  }

  const rows = await db
    .select({
      id: transactionsTable.id,
      stationId: transactionsTable.stationId,
      customerId: transactionsTable.customerId,
      staffId: transactionsTable.staffId,
      type: transactionsTable.type,
      fuelType: transactionsTable.fuelType,
      amount: transactionsTable.amount,
      pointsEarned: transactionsTable.pointsEarned,
      balanceAfter: transactionsTable.balanceAfter,
      createdAt: transactionsTable.createdAt,
      staffName: staffTable.fullName,
      customerName: customersTable.fullName,
      customerPhone: customersTable.phone,
      customerQrCode: customersTable.qrCode,
    })
    .from(transactionsTable)
    .leftJoin(staffTable, eq(transactionsTable.staffId, staffTable.id))
    .leftJoin(customersTable, eq(transactionsTable.customerId, customersTable.id))
    .where(and(...conditions))
    .orderBy(desc(transactionsTable.createdAt))
    .limit(limit);

  return res.json(rows);
});

// ── Station Performance Tracking ─────────────────────────────────────────────
// Returns this station's own transaction totals, filterable by date range,
// staff member, and customer. All data is scoped strictly to this stationId.
router.get("/stations/:stationId/performance", async (req, res) => {
  const stationId = parseInt(req.params.stationId);
  if (isNaN(stationId)) return res.status(400).json({ error: "Invalid stationId" });

  const { dateFrom, dateTo, staffId: staffIdStr, customerId: customerIdStr, limit: limitStr } = req.query as {
    dateFrom?: string;
    dateTo?: string;
    staffId?: string;
    customerId?: string;
    limit?: string;
  };

  const limit = limitStr ? parseInt(limitStr) : 500;

  const conditions = [eq(transactionsTable.stationId, stationId)];
  if (dateFrom) {
    const from = new Date(dateFrom);
    from.setHours(0, 0, 0, 0);
    if (!isNaN(from.getTime())) conditions.push(gte(transactionsTable.createdAt, from));
  }
  if (dateTo) {
    const to = new Date(dateTo);
    to.setHours(23, 59, 59, 999);
    if (!isNaN(to.getTime())) conditions.push(lte(transactionsTable.createdAt, to));
  }

  const rows = await db
    .select({
      id: transactionsTable.id,
      stationId: transactionsTable.stationId,
      customerId: transactionsTable.customerId,
      staffId: transactionsTable.staffId,
      type: transactionsTable.type,
      fuelType: transactionsTable.fuelType,
      amount: transactionsTable.amount,
      pointsEarned: transactionsTable.pointsEarned,
      balanceAfter: transactionsTable.balanceAfter,
      createdAt: transactionsTable.createdAt,
      staffName: staffTable.fullName,
      customerName: customersTable.fullName,
      customerPhone: customersTable.phone,
      customerQrCode: customersTable.qrCode,
    })
    .from(transactionsTable)
    .leftJoin(staffTable, eq(transactionsTable.staffId, staffTable.id))
    .leftJoin(customersTable, eq(transactionsTable.customerId, customersTable.id))
    .where(and(...conditions))
    .orderBy(desc(transactionsTable.createdAt))
    .limit(limit);

  return res.json(rows);
});

// ── Station Performance Tracking ─────────────────────────────────────────────
// Returns this station's own transaction totals, filterable by date range,
// staff member, and customer. All data is scoped strictly to this stationId.
router.get("/stations/:stationId/performance", async (req, res) => {
  const stationId = parseInt(req.params.stationId);
  if (isNaN(stationId)) return res.status(400).json({ error: "Invalid stationId" });

  const { dateFrom, dateTo, staffId: staffIdStr, customerId: customerIdStr } = req.query as {
    dateFrom?: string;
    dateTo?: string;
    staffId?: string;
    customerId?: string;
  };

  const staffId = staffIdStr ? parseInt(staffIdStr) : null;
  const customerId = customerIdStr ? parseInt(customerIdStr) : null;

  // Always scope to this station's own transactions only
  const conditions: ReturnType<typeof eq>[] = [eq(transactionsTable.stationId, stationId)];

  if (dateFrom) {
    const from = new Date(dateFrom + "T00:00:00.000Z");
    if (!isNaN(from.getTime())) conditions.push(gte(transactionsTable.createdAt, from));
  }
  if (dateTo) {
    const to = new Date(dateTo + "T23:59:59.999Z");
    if (!isNaN(to.getTime())) conditions.push(lte(transactionsTable.createdAt, to));
  }
  if (staffId && !isNaN(staffId)) conditions.push(eq(transactionsTable.staffId, staffId));
  if (customerId && !isNaN(customerId)) conditions.push(eq(transactionsTable.customerId, customerId));

  const whereClause = and(...conditions);

  // Overall totals for the filtered period
  const [totals] = await db.select({
    totalPointsGiven:    sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='earn'   THEN ${transactionsTable.pointsEarned}        ELSE 0 END), 0)`,
    totalPointsRedeemed: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='redeem' THEN ABS(${transactionsTable.pointsEarned}) ELSE 0 END), 0)`,
    totalTransactions:   sql<number>`COUNT(*)`,
    earnCount:           sql<number>`COUNT(*) FILTER (WHERE ${transactionsTable.type}='earn')`,
    redeemCount:         sql<number>`COUNT(*) FILTER (WHERE ${transactionsTable.type}='redeem')`,
  }).from(transactionsTable).where(whereClause);

  const netPoints = Number(totals.totalPointsGiven) - Number(totals.totalPointsRedeemed);

  // Daily breakdown
  const dailySeries = await db.select({
    date:               sql<string>`DATE_TRUNC('day', ${transactionsTable.createdAt})::date`,
    pointsGiven:        sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='earn'   THEN ${transactionsTable.pointsEarned}        ELSE 0 END), 0)`,
    pointsRedeemed:     sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='redeem' THEN ABS(${transactionsTable.pointsEarned}) ELSE 0 END), 0)`,
    transactionCount:   sql<number>`COUNT(*)`,
  }).from(transactionsTable)
    .where(whereClause)
    .groupBy(sql`DATE_TRUNC('day', ${transactionsTable.createdAt})::date`)
    .orderBy(sql`DATE_TRUNC('day', ${transactionsTable.createdAt})::date`);

  // Monthly breakdown
  const monthlySeries = await db.select({
    month:              sql<string>`DATE_TRUNC('month', ${transactionsTable.createdAt})::date`,
    pointsGiven:        sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='earn'   THEN ${transactionsTable.pointsEarned}        ELSE 0 END), 0)`,
    pointsRedeemed:     sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='redeem' THEN ABS(${transactionsTable.pointsEarned}) ELSE 0 END), 0)`,
    transactionCount:   sql<number>`COUNT(*)`,
  }).from(transactionsTable)
    .where(whereClause)
    .groupBy(sql`DATE_TRUNC('month', ${transactionsTable.createdAt})::date`)
    .orderBy(sql`DATE_TRUNC('month', ${transactionsTable.createdAt})::date`);

  return res.json({
    stationId,
    filters: { dateFrom: dateFrom ?? null, dateTo: dateTo ?? null, staffId, customerId },
    summary: {
      totalPointsGiven:    Number(totals.totalPointsGiven),
      totalPointsRedeemed: Number(totals.totalPointsRedeemed),
      netPoints,
      totalTransactions:   Number(totals.totalTransactions),
      earnCount:           Number(totals.earnCount),
      redeemCount:         Number(totals.redeemCount),
    },
    daily:   dailySeries.map(r => ({ ...r, netPoints: Number(r.pointsGiven) - Number(r.pointsRedeemed) })),
    monthly: monthlySeries.map(r => ({ ...r, netPoints: Number(r.pointsGiven) - Number(r.pointsRedeemed) })),
  });
});

export default router;
