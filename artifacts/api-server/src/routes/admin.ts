import { Router } from "express";
import { eq, gte, lte, sql, desc, asc, and, or, ilike } from "drizzle-orm";
import { db, stationsTable, customersTable, transactionsTable, staffTable } from "@workspace/db";

const router = Router();

function normPeriod(p: unknown): string {
  if (p instanceof Date) return p.toISOString();
  return String(p);
}

router.get("/admin/analytics", async (req, res) => {
  const { stationId: stId, from: fromStr, to: toStr, granularity } = req.query as Record<string, string | undefined>;

  const stationId = stId ? parseInt(stId) : null;
  const validGrans = ["day", "week", "month", "year"] as const;
  type Gran = typeof validGrans[number];
  const gran: Gran = validGrans.includes(granularity as Gran) ? (granularity as Gran) : "day";

  const now = new Date();
  const toDate = toStr
    ? new Date(toStr + "T23:59:59.999Z")
    : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999));
  const fromDate = fromStr
    ? new Date(fromStr + "T00:00:00.000Z")
    : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 29, 0, 0, 0, 0));

  const granLiteral = sql.raw(`'${gran}'`);

  const txnWhere = and(
    gte(transactionsTable.createdAt, fromDate),
    lte(transactionsTable.createdAt, toDate),
    ...(stationId ? [eq(transactionsTable.stationId, stationId)] : []),
  );
  const custWhere = and(
    gte(customersTable.createdAt, fromDate),
    lte(customersTable.createdAt, toDate),
    ...(stationId ? [eq(customersTable.stationId, stationId)] : []),
  );

  const [txnSum] = await db.select({
    totalSales: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='earn' THEN ${transactionsTable.amount} ELSE 0 END),0)`,
    totalPointsIssued: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='earn' THEN ${transactionsTable.pointsEarned} ELSE 0 END),0)`,
    totalPointsRedeemed: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='redeem' THEN ABS(${transactionsTable.pointsEarned}) ELSE 0 END),0)`,
  }).from(transactionsTable).where(txnWhere);

  const [custSum] = await db.select({
    newCustomers: sql<number>`COUNT(*)`,
  }).from(customersTable).where(custWhere);

  const periodExpr = sql`DATE_TRUNC(${granLiteral}, ${transactionsTable.createdAt})`;

  const txnSeries = await db.select({
    period: sql<unknown>`DATE_TRUNC(${granLiteral}, ${transactionsTable.createdAt})`,
    totalSales: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='earn' THEN ${transactionsTable.amount} ELSE 0 END),0)`,
    totalPointsIssued: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='earn' THEN ${transactionsTable.pointsEarned} ELSE 0 END),0)`,
    totalPointsRedeemed: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='redeem' THEN ABS(${transactionsTable.pointsEarned}) ELSE 0 END),0)`,
  }).from(transactionsTable).where(txnWhere)
    .groupBy(periodExpr)
    .orderBy(periodExpr);

  const custPeriodExpr = sql`DATE_TRUNC(${granLiteral}, ${customersTable.createdAt})`;
  const custSeries = await db.select({
    period: sql<unknown>`DATE_TRUNC(${granLiteral}, ${customersTable.createdAt})`,
    newCustomers: sql<number>`COUNT(*)`,
  }).from(customersTable).where(custWhere)
    .groupBy(custPeriodExpr)
    .orderBy(custPeriodExpr);

  const custByPeriod = new Map(custSeries.map(r => [normPeriod(r.period), Number(r.newCustomers)]));

  const seriesMap = new Map<string, { period: string; totalSales: number; totalPointsIssued: number; totalPointsRedeemed: number; newCustomers: number }>();
  for (const r of txnSeries) {
    const key = normPeriod(r.period);
    seriesMap.set(key, {
      period: key,
      totalSales: Number(r.totalSales),
      totalPointsIssued: Number(r.totalPointsIssued),
      totalPointsRedeemed: Number(r.totalPointsRedeemed),
      newCustomers: custByPeriod.get(key) ?? 0,
    });
  }
  for (const [key, n] of custByPeriod) {
    if (!seriesMap.has(key)) {
      seriesMap.set(key, { period: key, totalSales: 0, totalPointsIssued: 0, totalPointsRedeemed: 0, newCustomers: n });
    }
  }
  const series = [...seriesMap.values()].sort((a, b) => a.period.localeCompare(b.period));

  const stationList = await db.select({ id: stationsTable.id, name: stationsTable.name }).from(stationsTable).orderBy(asc(stationsTable.name));

  let stationSeries: { stationId: number; stationName: string; data: typeof series }[] = [];
  if (!stationId) {
    const stTxnPeriod = sql`DATE_TRUNC(${granLiteral}, ${transactionsTable.createdAt})`;
    const stTxn = await db.select({
      stationId: transactionsTable.stationId,
      period: sql<unknown>`DATE_TRUNC(${granLiteral}, ${transactionsTable.createdAt})`,
      totalSales: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='earn' THEN ${transactionsTable.amount} ELSE 0 END),0)`,
      totalPointsIssued: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='earn' THEN ${transactionsTable.pointsEarned} ELSE 0 END),0)`,
      totalPointsRedeemed: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='redeem' THEN ABS(${transactionsTable.pointsEarned}) ELSE 0 END),0)`,
    }).from(transactionsTable)
      .where(and(gte(transactionsTable.createdAt, fromDate), lte(transactionsTable.createdAt, toDate)))
      .groupBy(transactionsTable.stationId, stTxnPeriod)
      .orderBy(transactionsTable.stationId, stTxnPeriod);

    const stCustPeriod = sql`DATE_TRUNC(${granLiteral}, ${customersTable.createdAt})`;
    const stCust = await db.select({
      stationId: customersTable.stationId,
      period: sql<unknown>`DATE_TRUNC(${granLiteral}, ${customersTable.createdAt})`,
      newCustomers: sql<number>`COUNT(*)`,
    }).from(customersTable)
      .where(and(gte(customersTable.createdAt, fromDate), lte(customersTable.createdAt, toDate)))
      .groupBy(customersTable.stationId, stCustPeriod)
      .orderBy(customersTable.stationId, stCustPeriod);

    const stDataMap = new Map<number, Map<string, { period: string; totalSales: number; totalPointsIssued: number; totalPointsRedeemed: number; newCustomers: number }>>();
    for (const r of stTxn) {
      const key = normPeriod(r.period);
      if (!stDataMap.has(r.stationId)) stDataMap.set(r.stationId, new Map());
      stDataMap.get(r.stationId)!.set(key, { period: key, totalSales: Number(r.totalSales), totalPointsIssued: Number(r.totalPointsIssued), totalPointsRedeemed: Number(r.totalPointsRedeemed), newCustomers: 0 });
    }
    for (const r of stCust) {
      const key = normPeriod(r.period);
      if (!stDataMap.has(r.stationId)) stDataMap.set(r.stationId, new Map());
      const existing = stDataMap.get(r.stationId)!.get(key);
      if (existing) existing.newCustomers = Number(r.newCustomers);
      else stDataMap.get(r.stationId)!.set(key, { period: key, totalSales: 0, totalPointsIssued: 0, totalPointsRedeemed: 0, newCustomers: Number(r.newCustomers) });
    }

    stationSeries = stationList.map(st => ({
      stationId: st.id,
      stationName: st.name,
      data: [...(stDataMap.get(st.id)?.values() ?? [])].sort((a, b) => a.period.localeCompare(b.period)),
    }));
  }

  return res.json({
    summary: {
      totalSales: Number(txnSum?.totalSales ?? 0),
      totalPointsIssued: Number(txnSum?.totalPointsIssued ?? 0),
      totalPointsRedeemed: Number(txnSum?.totalPointsRedeemed ?? 0),
      newCustomers: Number(custSum?.newCustomers ?? 0),
    },
    series,
    stationList,
    stationSeries,
  });
});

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

router.post("/admin/customers/:id/points", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const { delta } = req.body as { delta?: number };
  if (typeof delta !== "number" || isNaN(delta)) {
    return res.status(400).json({ error: "delta must be a number" });
  }

  const rows = await db
    .select()
    .from(customersTable)
    .where(eq(customersTable.id, id))
    .limit(1);
  if (!rows[0]) return res.status(404).json({ error: "Customer not found" });

  const newPoints = rows[0].points + delta;
  const [updated] = await db
    .update(customersTable)
    .set({ points: newPoints })
    .where(eq(customersTable.id, id))
    .returning();

  return res.json(updated);
});

router.get("/admin/customers", async (req, res) => {
  const { search, sortBy, sortDir, stationId: stationIdStr } = req.query as {
    search?: string;
    sortBy?: string;
    sortDir?: string;
    stationId?: string;
  };

  const stationId = stationIdStr ? parseInt(stationIdStr) : undefined;

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const allowedSort: Record<string, typeof customersTable.fullName> = {
    name: customersTable.fullName,
    phone: customersTable.phone as unknown as typeof customersTable.fullName,
    points: customersTable.points as unknown as typeof customersTable.fullName,
    qrCode: customersTable.qrCode as unknown as typeof customersTable.fullName,
  };
  const sortCol = allowedSort[sortBy ?? "name"] ?? customersTable.fullName;
  const direction = sortDir === "desc" ? desc : asc;

  const conditions = [];
  if (stationId && !isNaN(stationId)) {
    conditions.push(eq(customersTable.stationId, stationId));
  }
  if (search) {
    conditions.push(
      or(
        ilike(customersTable.fullName, `%${search}%`),
        ilike(customersTable.phone, `%${search}%`),
        ilike(customersTable.qrCode, `%${search}%`),
      )!,
    );
  }

  const customers = await db
    .select({
      id: customersTable.id,
      stationId: customersTable.stationId,
      stationName: stationsTable.name,
      fullName: customersTable.fullName,
      phone: customersTable.phone,
      points: customersTable.points,
      qrCode: customersTable.qrCode,
      createdAt: customersTable.createdAt,
    })
    .from(customersTable)
    .innerJoin(stationsTable, eq(customersTable.stationId, stationsTable.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(direction(sortCol));

  if (customers.length === 0) {
    return res.json([]);
  }

  const customerIds = customers.map(c => c.id);

  const todayEarnRows = await db
    .select({
      customerId: transactionsTable.customerId,
      pointsAddedToday: sql<number>`coalesce(sum(${transactionsTable.pointsEarned}), 0)::real`,
    })
    .from(transactionsTable)
    .where(
      and(
        eq(transactionsTable.type, "earn"),
        gte(transactionsTable.createdAt, todayStart),
        sql`${transactionsTable.customerId} = ANY(${sql.raw(`ARRAY[${customerIds.join(",")}]::int[]`)})`,
      )
    )
    .groupBy(transactionsTable.customerId);

  const latestStaffRows = await db
    .select({
      customerId: transactionsTable.customerId,
      staffName: staffTable.fullName,
      createdAt: transactionsTable.createdAt,
    })
    .from(transactionsTable)
    .leftJoin(staffTable, eq(transactionsTable.staffId, staffTable.id))
    .where(
      and(
        eq(transactionsTable.type, "earn"),
        gte(transactionsTable.createdAt, todayStart),
        sql`${transactionsTable.customerId} = ANY(${sql.raw(`ARRAY[${customerIds.join(",")}]::int[]`)})`,
      )
    )
    .orderBy(desc(transactionsTable.createdAt));

  const todayMap = new Map(todayEarnRows.map(r => [r.customerId, r.pointsAddedToday]));
  const staffMap = new Map<number, string | null>();
  for (const row of latestStaffRows) {
    if (!staffMap.has(row.customerId!)) {
      staffMap.set(row.customerId!, row.staffName ?? null);
    }
  }

  const result = customers.map(c => ({
    ...c,
    pointsAddedToday: todayMap.get(c.id) ?? 0,
    staffToday: staffMap.get(c.id) ?? null,
  }));

  return res.json(result);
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
