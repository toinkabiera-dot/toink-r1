import { Router } from "express";
import { eq, gte, sql, desc } from "drizzle-orm";
import { db, stationsTable, customersTable, transactionsTable, staffTable } from "@workspace/db";

const router = Router();

router.get("/admin/dashboard", async (_req, res) => {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const [totalStationsRow] = await db.select({ count: sql<number>`count(*)::int` }).from(stationsTable);
  const [totalCustomersRow] = await db.select({ count: sql<number>`count(*)::int` }).from(customersTable);
  const [txTodayRow] = await db.select({ count: sql<number>`count(*)::int` }).from(transactionsTable).where(gte(transactionsTable.createdAt, todayStart));

  const pointsRows = await db.select({
    type: transactionsTable.type,
    total: sql<number>`sum(abs(points_earned))::int`,
  }).from(transactionsTable).groupBy(transactionsTable.type);

  const totalPointsIssued = pointsRows.find(r => r.type === "earn")?.total ?? 0;
  const totalPointsRedeemed = pointsRows.find(r => r.type === "redeem")?.total ?? 0;

  const fuelStats = await db.select({
    fuelType: transactionsTable.fuelType,
    count: sql<number>`count(*)::int`,
    totalPoints: sql<number>`sum(points_earned)::int`,
  }).from(transactionsTable)
    .where(eq(transactionsTable.type, "earn"))
    .groupBy(transactionsTable.fuelType);

  const recentTransactions = await db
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
    })
    .from(transactionsTable)
    .leftJoin(staffTable, eq(transactionsTable.staffId, staffTable.id))
    .leftJoin(customersTable, eq(transactionsTable.customerId, customersTable.id))
    .orderBy(desc(transactionsTable.createdAt))
    .limit(10);

  return res.json({
    totalStations: totalStationsRow?.count ?? 0,
    totalCustomers: totalCustomersRow?.count ?? 0,
    totalTransactionsToday: txTodayRow?.count ?? 0,
    totalPointsIssued,
    totalPointsRedeemed,
    transactionsByFuel: fuelStats.map(r => ({
      fuelType: r.fuelType ?? "unknown",
      count: r.count,
      totalPoints: r.totalPoints ?? 0,
    })),
    recentTransactions,
  });
});

router.get("/admin/stations/summary", async (_req, res) => {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const stations = await db.select().from(stationsTable);

  const summaries = await Promise.all(
    stations.map(async (station) => {
      const [custCountRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(customersTable)
        .where(eq(customersTable.stationId, station.id));

      const [pointsRow] = await db
        .select({ total: sql<number>`coalesce(sum(points), 0)::int` })
        .from(customersTable)
        .where(eq(customersTable.stationId, station.id));

      const [txTodayRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(transactionsTable)
        .where(gte(transactionsTable.createdAt, todayStart));

      const topCustomers = await db
        .select()
        .from(customersTable)
        .where(eq(customersTable.stationId, station.id))
        .orderBy(desc(customersTable.points))
        .limit(3);

      return {
        stationId: station.id,
        stationName: station.name,
        totalCustomers: custCountRow?.count ?? 0,
        totalPoints: pointsRow?.total ?? 0,
        transactionsToday: txTodayRow?.count ?? 0,
        topCustomers,
      };
    }),
  );

  return res.json(summaries);
});

router.get("/admin/alerts", async (req, res) => {
  const limitStr = req.query.limit as string | undefined;
  const limit = limitStr ? parseInt(limitStr) : 20;

  const rows = await db
    .select({
      id: transactionsTable.id,
      type: transactionsTable.type,
      pointsEarned: transactionsTable.pointsEarned,
      createdAt: transactionsTable.createdAt,
      stationName: stationsTable.name,
      customerName: customersTable.fullName,
    })
    .from(transactionsTable)
    .leftJoin(stationsTable, eq(transactionsTable.stationId, stationsTable.id))
    .leftJoin(customersTable, eq(transactionsTable.customerId, customersTable.id))
    .orderBy(desc(transactionsTable.createdAt))
    .limit(limit);

  const alerts = rows.map(r => ({
    id: r.id,
    type: r.type as "earn" | "redeem",
    message:
      r.type === "earn"
        ? `${r.customerName ?? "Customer"} earned ${r.pointsEarned} points`
        : `${r.customerName ?? "Customer"} redeemed ${Math.abs(r.pointsEarned)} points`,
    stationName: r.stationName ?? "Unknown",
    customerName: r.customerName ?? null,
    points: r.pointsEarned,
    createdAt: r.createdAt,
  }));

  return res.json(alerts);
});

export default router;
