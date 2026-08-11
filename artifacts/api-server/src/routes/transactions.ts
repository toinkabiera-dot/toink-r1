import { Router } from "express";
import { eq, desc, and, gte, lte, sql } from "drizzle-orm";
import { db, customersTable, transactionsTable, staffTable, pointRatesTable } from "@workspace/db";
import { EarnPointsBody, RedeemPointsBody } from "@workspace/api-zod";
import { requireStation } from "../middleware/requireStation";
import { sendPushNotification } from "../lib/fcm";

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
  }

  const customers = await db.select().from(customersTable).where(eq(customersTable.id, customerId)).limit(1);
  if (!customers[0]) return res.status(404).json({ error: "Customer not found" });
  const customer = customers[0];

  const pointsEarned = await calcPoints(fuelType, amount);
  const balanceAfter = customer.points + pointsEarned;

  await db.update(customersTable)
    .set({ points: balanceAfter, lastUpdatedDate: new Date() })
    .where(eq(customersTable.id, customerId));

  const [transaction] = await db.insert(transactionsTable).values({
    stationId,
    customerId,
    staffId,
    type: "earn",
    fuelType,
    amount,
    pointsEarned,
    balanceAfter,
    idempotencyKey,
  }).returning();

  const staffRow = await db.select({ fullName: staffTable.fullName }).from(staffTable).where(eq(staffTable.id, staffId)).limit(1);

  return res.json({
    transaction: {
      ...transaction,
      customerName: customer.fullName,
      customerPhone: customer.phone,
      customerQrCode: customer.qrCode,
      staffName: staffRow[0]?.fullName ?? null,
    },
    newBalance: balanceAfter,
  });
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

  const customers = await db.select().from(customersTable).where(eq(customersTable.id, customerId)).limit(1);
  if (!customers[0]) return res.status(404).json({ error: "Customer not found" });
  const customer = customers[0];

  if (customer.points < pointsToRedeem) {
    return res.status(400).json({ error: "Insufficient points" });
  }

  const balanceAfter = customer.points - pointsToRedeem;
  await db.update(customersTable)
    .set({ points: balanceAfter, lastUpdatedDate: new Date() })
    .where(eq(customersTable.id, customerId));

  const [transaction] = await db.insert(transactionsTable).values({
    stationId,
    customerId,
    staffId,
    type: "redeem",
    fuelType: null,
    amount: null,
    pointsEarned: -pointsToRedeem,
    balanceAfter,
    idempotencyKey,
    source: "station_api",
  }).returning();

  const staffRow = await db.select({ fullName: staffTable.fullName }).from(staffTable).where(eq(staffTable.id, staffId)).limit(1);

  sendPushNotification(
    "🎁 Reward Redeemed",
    `${customer.fullName} redeemed ${pointsToRedeem} points. New balance: ${balanceAfter}.`,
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
    newBalance: balanceAfter,
  });
});

router.get("/customers/:customerId/transactions", async (req, res) => {
  const customerId = parseInt(req.params.customerId);
  if (isNaN(customerId)) return res.status(400).json({ error: "Invalid customerId" });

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
    .where(eq(transactionsTable.customerId, customerId))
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
