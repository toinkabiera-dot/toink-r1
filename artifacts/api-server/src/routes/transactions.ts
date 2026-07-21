import { Router } from "express";
import { eq, desc, and, gte, lte } from "drizzle-orm";
import { db, customersTable, transactionsTable, staffTable, pointRatesTable } from "@workspace/db";
import { EarnPointsBody, RedeemPointsBody } from "@workspace/api-zod";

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

router.post("/customers/:customerId/earn", async (req, res) => {
  const customerId = parseInt(req.params.customerId);
  if (isNaN(customerId)) return res.status(400).json({ error: "Invalid customerId" });

  const parsed = EarnPointsBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request body" });

  const { stationId, staffId, fuelType, amount } = parsed.data;

  const customers = await db.select().from(customersTable).where(eq(customersTable.id, customerId)).limit(1);
  if (!customers[0]) return res.status(404).json({ error: "Customer not found" });
  const customer = customers[0];

  const pointsEarned = await calcPoints(fuelType, amount);
  const balanceAfter = customer.points + pointsEarned;

  await db.update(customersTable).set({ points: balanceAfter }).where(eq(customersTable.id, customerId));

  const [transaction] = await db.insert(transactionsTable).values({
    stationId,
    customerId,
    staffId,
    type: "earn",
    fuelType,
    amount,
    pointsEarned,
    balanceAfter,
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

router.post("/customers/:customerId/redeem", async (req, res) => {
  const customerId = parseInt(req.params.customerId);
  if (isNaN(customerId)) return res.status(400).json({ error: "Invalid customerId" });

  const parsed = RedeemPointsBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request body" });

  const { stationId, staffId, pointsToRedeem } = parsed.data;

  const customers = await db.select().from(customersTable).where(eq(customersTable.id, customerId)).limit(1);
  if (!customers[0]) return res.status(404).json({ error: "Customer not found" });
  const customer = customers[0];

  if (customer.points < pointsToRedeem) {
    return res.status(400).json({ error: "Insufficient points" });
  }

  const balanceAfter = customer.points - pointsToRedeem;
  await db.update(customersTable).set({ points: balanceAfter }).where(eq(customersTable.id, customerId));

  const [transaction] = await db.insert(transactionsTable).values({
    stationId,
    customerId,
    staffId,
    type: "redeem",
    fuelType: null,
    amount: null,
    pointsEarned: -pointsToRedeem,
    balanceAfter,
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

export default router;
