//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Router } from "express";
import { eq, gte, gt, lte, sql, desc, asc, and, or, ilike, inArray, exists, isNull, isNotNull } from "drizzle-orm";
import {
  SHIFT_HOURS,
  businessDateRange,
  businessDayBounds,
  currentBusinessDate,
  currentBusinessDayStart,
} from "../lib/cutoff";
import fs from "fs";
import path from "path";
import { db, stationsTable, customersTable, transactionsTable, staffTable, customerNameEditsTable, auditLogTable, deletedCustomersTable, deletedCustomerTransactionsTable } from "@workspace/db";
import { verifyAdminToken } from "../lib/jwt";
import {
  AdminVerifyPasswordBody,
  AdminBatchDeleteCustomersBody,
  AdminBatchAdjustPointsBody,
  AdminImportCustomersBody,
  AdminExportCustomersQueryParams,
  ListAdminCustomerNameEditsQueryParams,
  ListAdminCustomerNameEditsResponse,
} from "@workspace/api-zod";
import { logger } from "../lib/logger";
import { verifyMasterPassword } from "../lib/seed-admin";
import { requireAdminAuth, requireMasterAdmin } from "../middleware/adminAuth";
import { calculateNetPoints } from "../lib/analytics-points";
import { getTransactionRestoreCutoff, isTransactionRestorable } from "../lib/transaction-retention";

const router = Router();

function normPeriod(p: unknown): string {
  if (p instanceof Date) return p.toISOString();
  return String(p);
}

function analyticsPeriodKey(date: Date, gran: "day" | "week" | "month" | "year"): string {
  const shifted = new Date(date.getTime() + SHIFT_HOURS * 3_600_000);
  shifted.setUTCHours(0, 0, 0, 0);
  if (gran === "week") {
    shifted.setUTCDate(shifted.getUTCDate() - ((shifted.getUTCDay() + 6) % 7));
  } else if (gran === "month") {
    shifted.setUTCDate(1);
  } else if (gran === "year") {
    shifted.setUTCMonth(0, 1);
  }
  return shifted.toISOString();
}

// Normalizes PH phone numbers to 09XXXXXXXXX. Returns null if not a plausible PH mobile number.
function normalizePhone(raw: string): string | null {
  let phone = raw.trim().replace(/[\s\-()]/g, "");
  if (phone.startsWith("+63")) phone = "0" + phone.slice(3);
  else if (phone.startsWith("63") && phone.length === 12) phone = "0" + phone.slice(2);
  else if (phone.startsWith("9") && phone.length === 10) phone = "0" + phone;
  if (!/^09\d{9}$/.test(phone)) return null;
  return phone;
}

function generateQrCode(): string {
  return `R1-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

async function backupCustomersBeforeImport(stationId: number) {
  try {
    const rows = await db.select().from(customersTable).where(eq(customersTable.stationId, stationId));
    const dir = path.resolve(process.cwd(), "backups");
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `customers-station-${stationId}-${Date.now()}.json`);
    fs.writeFileSync(file, JSON.stringify(rows, null, 2));
  } catch (err) {
    logger.error({ err }, "Failed to write pre-import customer backup");
  }
}

router.get("/admin/analytics", async (req, res) => {
  const { stationId: stId, from: fromStr, to: toStr, granularity } = req.query as Record<string, string | undefined>;

  const stationId = stId ? parseInt(stId) : null;
  const validGrans = ["day", "week", "month", "year"] as const;
  type Gran = typeof validGrans[number];
  const gran: Gran = validGrans.includes(granularity as Gran) ? (granularity as Gran) : "day";

  // Business-day cutoff: each calendar date maps to its PH-time business window.
  const { fromDate, toDate } = businessDateRange(fromStr, toStr, 30);

  const granLiteral = sql.raw(`'${gran}'`);

  const txnWhere = and(
    isNull(transactionsTable.voidedAt),
    gte(transactionsTable.createdAt, fromDate),
    lte(transactionsTable.createdAt, toDate),
    ...(stationId ? [eq(transactionsTable.stationId, stationId)] : []),
  );
  const custWhere = and(
    ...(stationId ? [eq(customersTable.stationId, stationId)] : []),
  );

  const [txnSum] = await db.select({
    totalSales: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='earn' THEN ${transactionsTable.amount} ELSE 0 END),0)`,
    totalPointsEarned: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='earn' THEN ${transactionsTable.pointsEarned} ELSE 0 END),0)`,
    allPointsRedeemed: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='redeem' THEN ABS(${transactionsTable.pointsEarned}) ELSE 0 END),0)`,
    totalPointsRedeemed: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='redeem' AND (${transactionsTable.source}='mobile_otp' OR ${transactionsTable.source} IS NULL) THEN ABS(${transactionsTable.pointsEarned}) ELSE 0 END),0)`,
  }).from(transactionsTable).where(txnWhere);

  const [custSum] = await db.select({
    newCustomers: sql<number>`COUNT(*)`,
  }).from(customersTable).where(custWhere);

  const manualAdjustmentRows = await db
    .select({
      details: auditLogTable.details,
      createdAt: auditLogTable.createdAt,
    })
    .from(auditLogTable)
    .where(and(
      eq(auditLogTable.action, "adjust_customer_points"),
      gte(auditLogTable.createdAt, fromDate),
      lte(auditLogTable.createdAt, toDate),
    ));

  const manualAdjustments = manualAdjustmentRows.flatMap(row => {
    try {
      const details = JSON.parse(row.details ?? "{}") as { stationId?: unknown; delta?: unknown };
      const adjustmentStationId = Number(details.stationId);
      const delta = Number(details.delta);
      if (!Number.isInteger(adjustmentStationId) || !Number.isFinite(delta)) return [];
      if (stationId && adjustmentStationId !== stationId) return [];
      return [{ stationId: adjustmentStationId, delta, createdAt: row.createdAt }];
    } catch {
      return [];
    }
  });
  const manualAdjustmentTotal = manualAdjustments.reduce((sum, row) => sum + row.delta, 0);
  const manualByPeriod = new Map<string, number>();
  const manualByStationPeriod = new Map<string, number>();
  for (const row of manualAdjustments) {
    const period = analyticsPeriodKey(row.createdAt, gran);
    manualByPeriod.set(period, (manualByPeriod.get(period) ?? 0) + row.delta);
    const stationPeriod = `${row.stationId}:${period}`;
    manualByStationPeriod.set(stationPeriod, (manualByStationPeriod.get(stationPeriod) ?? 0) + row.delta);
  }

  // Shift timestamps into their business date before truncating so each period
  // aligns with the PH 13:00 cutoff, not midnight UTC.
  const shiftInterval = sql.raw(`interval '${SHIFT_HOURS} hours'`);
  const periodExpr = sql`DATE_TRUNC(${granLiteral}, ${transactionsTable.createdAt} + ${shiftInterval})`;

  const txnSeries = await db.select({
    period: periodExpr,   // must match GROUP BY expression exactly
    totalSales: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='earn' THEN ${transactionsTable.amount} ELSE 0 END),0)`,
    totalPointsEarned: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='earn' THEN ${transactionsTable.pointsEarned} ELSE 0 END),0)`,
    allPointsRedeemed: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='redeem' THEN ABS(${transactionsTable.pointsEarned}) ELSE 0 END),0)`,
    totalPointsRedeemed: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='redeem' AND (${transactionsTable.source}='mobile_otp' OR ${transactionsTable.source} IS NULL) THEN ABS(${transactionsTable.pointsEarned}) ELSE 0 END),0)`,
  }).from(transactionsTable).where(txnWhere)
    .groupBy(periodExpr)
    .orderBy(periodExpr);

  const seriesMap = new Map<string, { period: string; totalSales: number; totalPointsIssued: number; totalPointsRedeemed: number; newCustomers: number }>();
  for (const r of txnSeries) {
    const key = normPeriod(r.period);
    seriesMap.set(key, {
      period: key,
      totalSales: Number(r.totalSales),
      totalPointsIssued: calculateNetPoints(
        Number(r.totalPointsEarned),
        Number(r.allPointsRedeemed),
        manualByPeriod.get(key) ?? 0,
      ),
      totalPointsRedeemed: Number(r.totalPointsRedeemed),
      newCustomers: 0,
    });
  }
  for (const [key, delta] of manualByPeriod) {
    if (!seriesMap.has(key)) {
      seriesMap.set(key, { period: key, totalSales: 0, totalPointsIssued: delta, totalPointsRedeemed: 0, newCustomers: 0 });
    }
  }
  const customerAnchor = seriesMap.keys().next().value ?? analyticsPeriodKey(fromDate, gran);
  const customerAnchorRow = seriesMap.get(customerAnchor) ?? {
    period: customerAnchor,
    totalSales: 0,
    totalPointsIssued: 0,
    totalPointsRedeemed: 0,
    newCustomers: 0,
  };
  customerAnchorRow.newCustomers = Number(custSum?.newCustomers ?? 0);
  seriesMap.set(customerAnchor, customerAnchorRow);
  const series = [...seriesMap.values()].sort((a, b) => a.period.localeCompare(b.period));

  const stationList = await db.select({ id: stationsTable.id, name: stationsTable.name }).from(stationsTable).orderBy(asc(stationsTable.name));

  let stationSeries: { stationId: number; stationName: string; data: typeof series }[] = [];
  if (!stationId) {
    const stTxnPeriod = sql`DATE_TRUNC(${granLiteral}, ${transactionsTable.createdAt} + ${shiftInterval})`;
    const stTxn = await db.select({
      stationId: transactionsTable.stationId,
      period: sql<unknown>`DATE_TRUNC(${granLiteral}, ${transactionsTable.createdAt} + ${shiftInterval})`,
      totalSales: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='earn' THEN ${transactionsTable.amount} ELSE 0 END),0)`,
      totalPointsEarned: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='earn' THEN ${transactionsTable.pointsEarned} ELSE 0 END),0)`,
      allPointsRedeemed: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='redeem' THEN ABS(${transactionsTable.pointsEarned}) ELSE 0 END),0)`,
      totalPointsRedeemed: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='redeem' AND (${transactionsTable.source}='mobile_otp' OR ${transactionsTable.source} IS NULL) THEN ABS(${transactionsTable.pointsEarned}) ELSE 0 END),0)`,
    }).from(transactionsTable)
      .where(and(
        isNull(transactionsTable.voidedAt),
        gte(transactionsTable.createdAt, fromDate),
        lte(transactionsTable.createdAt, toDate),
      ))
      .groupBy(transactionsTable.stationId, stTxnPeriod)
      .orderBy(transactionsTable.stationId, stTxnPeriod);

    const stCust = await db.select({
      stationId: customersTable.stationId,
      newCustomers: sql<number>`COUNT(*)`,
    }).from(customersTable)
      .groupBy(customersTable.stationId)
      .orderBy(customersTable.stationId);

    const stDataMap = new Map<number, Map<string, { period: string; totalSales: number; totalPointsIssued: number; totalPointsRedeemed: number; newCustomers: number }>>();
    for (const r of stTxn) {
      const key = normPeriod(r.period);
      if (!stDataMap.has(r.stationId)) stDataMap.set(r.stationId, new Map());
      stDataMap.get(r.stationId)!.set(key, {
        period: key,
        totalSales: Number(r.totalSales),
        totalPointsIssued: calculateNetPoints(Number(r.totalPointsEarned), Number(r.allPointsRedeemed)),
        totalPointsRedeemed: Number(r.totalPointsRedeemed),
        newCustomers: 0,
      });
    }
    for (const [stationPeriod, delta] of manualByStationPeriod) {
      const separatorIndex = stationPeriod.indexOf(":");
      const adjustmentStationIdText = stationPeriod.slice(0, separatorIndex);
      const period = stationPeriod.slice(separatorIndex + 1);
      const adjustmentStationId = Number(adjustmentStationIdText);
      if (!stDataMap.has(adjustmentStationId)) stDataMap.set(adjustmentStationId, new Map());
      const existing = stDataMap.get(adjustmentStationId)!.get(period);
      if (existing) existing.totalPointsIssued += delta;
      else stDataMap.get(adjustmentStationId)!.set(period, { period, totalSales: 0, totalPointsIssued: delta, totalPointsRedeemed: 0, newCustomers: 0 });
    }
    for (const r of stCust) {
      if (!stDataMap.has(r.stationId)) stDataMap.set(r.stationId, new Map());
      const stationData = stDataMap.get(r.stationId)!;
      const key = stationData.keys().next().value ?? analyticsPeriodKey(fromDate, gran);
      const existing = stationData.get(key);
      if (existing) existing.newCustomers = Number(r.newCustomers);
      else stationData.set(key, { period: key, totalSales: 0, totalPointsIssued: 0, totalPointsRedeemed: 0, newCustomers: Number(r.newCustomers) });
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
      totalPointsEarned: Number(txnSum?.totalPointsEarned ?? 0),
      totalPointsIssued: calculateNetPoints(
        Number(txnSum?.totalPointsEarned ?? 0),
        Number(txnSum?.allPointsRedeemed ?? 0),
        manualAdjustmentTotal,
      ),
      totalPointsRedeemed: Number(txnSum?.totalPointsRedeemed ?? 0),
      newCustomers: Number(custSum?.newCustomers ?? 0),
    },
    series,
    stationList,
    stationSeries,
  });
});

// ── Mobile-web redemption drill-down ──────────────────────────────────────────
// Lists every redemption made through the mobile-web SMS-verified flow.
// Filters: business-date range (1 PM PH cutoff via businessDateRange) and
// station multi-select (?stationIds=1,2,3 — omit for all stations).
// All redemption sources are included so the admin history is complete.
router.get("/admin/redemptions", requireAdminAuth, async (req, res) => {
  try {
    const { from: fromStr, to: toStr, stationIds: stationIdsStr } = req.query as Record<string, string | undefined>;

    const { fromDate, toDate } = businessDateRange(fromStr, toStr, 30);

    let stationIds = (stationIdsStr ?? "")
      .split(",")
      .map(s => parseInt(s.trim(), 10))
      .filter(n => Number.isFinite(n));

    // Sub-admin station scoping (same convention as customer-name-edits):
    // non-master admins with an allowedStations list may only see those stations.
    const allowedStations = req.admin?.allowedStations ?? [];
    const isScoped = req.admin?.accountType !== "master" && allowedStations.length > 0;
    if (isScoped) {
      stationIds = stationIds.length
        ? stationIds.filter(id => allowedStations.includes(id))
        : [...allowedStations];
      if (stationIds.length === 0) {
        // Requested stations entirely outside the allowed set
        return res.json({
          rows: [],
          totals: { totalPointsRedeemed: 0, totalCount: 0, uniqueCustomers: 0 },
          stationList: [],
        });
      }
    }

    const where = and(
      eq(transactionsTable.type, "redeem"),
      gte(transactionsTable.createdAt, fromDate),
      lte(transactionsTable.createdAt, toDate),
      ...(stationIds.length ? [inArray(transactionsTable.stationId, stationIds)] : []),
    );

    const rows = await db
      .select({
        id: transactionsTable.id,
        createdAt: transactionsTable.createdAt,
        customerId: transactionsTable.customerId,
        customerName: customersTable.fullName,
        customerPhone: customersTable.phone,
        pointsRedeemed: sql<number>`ABS(${transactionsTable.pointsEarned})`,
        balanceAfter: transactionsTable.balanceAfter,
        stationId: transactionsTable.stationId,
        stationName: stationsTable.name,
        staffName: staffTable.fullName,
      })
      .from(transactionsTable)
      .leftJoin(customersTable, eq(transactionsTable.customerId, customersTable.id))
      .leftJoin(stationsTable, eq(transactionsTable.stationId, stationsTable.id))
      .leftJoin(staffTable, eq(transactionsTable.staffId, staffTable.id))
      .where(where)
      .orderBy(desc(transactionsTable.createdAt));

    const [totals] = await db
      .select({
        totalPointsRedeemed: sql<number>`COALESCE(SUM(ABS(${transactionsTable.pointsEarned})), 0)`,
        totalCount: sql<number>`COUNT(*)`,
        uniqueCustomers: sql<number>`COUNT(DISTINCT ${transactionsTable.customerId})`,
      })
      .from(transactionsTable)
      .where(where);

    const stationList = await db
      .select({ id: stationsTable.id, name: stationsTable.name })
      .from(stationsTable)
      .where(isScoped ? inArray(stationsTable.id, allowedStations) : undefined)
      .orderBy(asc(stationsTable.name));

    return res.json({
      rows: rows.map(r => ({
        ...r,
        pointsRedeemed: Number(r.pointsRedeemed),
        createdAt: r.createdAt.toISOString(),
      })),
      totals: {
        totalPointsRedeemed: Number(totals?.totalPointsRedeemed ?? 0),
        totalCount: Number(totals?.totalCount ?? 0),
        uniqueCustomers: Number(totals?.uniqueCustomers ?? 0),
      },
      stationList,
    });
  } catch (err) {
    logger.error({ err }, "Failed to fetch redemptions");
    return res.status(500).json({ error: "Failed to fetch redemptions" });
  }
});

router.get("/admin/dashboard", requireAdminAuth, async (_req, res) => {
  // "Today" = current PH business day (starts at 13:00 PST yesterday)
  const todayStart = currentBusinessDayStart();

  const [totalStationsRow] = await db.select({ count: sql<number>`count(*)::int` }).from(stationsTable);
  const [totalCustomersRow] = await db.select({ count: sql<number>`count(*)::int` }).from(customersTable);
  const [txTodayRow] = await db.select({ count: sql<number>`count(*)::int` }).from(transactionsTable).where(gte(transactionsTable.createdAt, todayStart));
  const txTodayByType = await db.select({
    type: transactionsTable.type,
    count: sql<number>`count(*)::int`,
  }).from(transactionsTable)
    .where(gte(transactionsTable.createdAt, todayStart))
    .groupBy(transactionsTable.type);
  const earnTransactionsToday = txTodayByType.find(row => row.type === "earn")?.count ?? 0;
  const redeemTransactionsToday = txTodayByType.find(row => row.type === "redeem")?.count ?? 0;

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
    totalLiters: sql<number>`coalesce(sum(amount), 0)::numeric`,
  }).from(transactionsTable)
    .where(eq(transactionsTable.type, "earn"))
    .groupBy(transactionsTable.fuelType);

  // 30-day daily fuel sales time-series for the dashboard chart.
  // Use business-day bounds (PH 13:00 cutoff) for the look-back window.
  const thirtyDaysAgo = businessDateRange(undefined, undefined, 30).fromDate;
  // DATE(created_at + INTERVAL '19 hours') groups each transaction into its
  // correct PH business date rather than the raw UTC calendar date.
  const fuelTimeSeriesRaw = await db.execute(sql`
    SELECT
      DATE(created_at + INTERVAL '${sql.raw(String(SHIFT_HOURS))} hours') AS date,
      fuel_type,
      COALESCE(SUM(amount), 0) AS liters
    FROM transactions
    WHERE type = 'earn'
      AND created_at >= ${thirtyDaysAgo}
      AND amount IS NOT NULL
      AND fuel_type IS NOT NULL
    GROUP BY DATE(created_at + INTERVAL '${sql.raw(String(SHIFT_HOURS))} hours'), fuel_type
    ORDER BY date ASC
  `);

  // Pivot into { date, unleaded, diesel, premium } rows
  const fuelByDate = new Map<string, { date: string; unleaded: number; diesel: number; premium: number }>();
  for (const row of fuelTimeSeriesRaw.rows as any[]) {
    const d = String(row.date);
    if (!fuelByDate.has(d)) fuelByDate.set(d, { date: d, unleaded: 0, diesel: 0, premium: 0 });
    const entry = fuelByDate.get(d)!;
    const liters = parseFloat(row.liters) || 0;
    if (row.fuel_type === "unleaded") entry.unleaded = liters;
    else if (row.fuel_type === "diesel") entry.diesel = liters;
    else if (row.fuel_type === "premium") entry.premium = liters;
  }
  const fuelTimeSeries = [...fuelByDate.values()].sort((a, b) => a.date.localeCompare(b.date));

  const dailyPointsRaw = await db.execute(sql`
    SELECT
      DATE(created_at + INTERVAL '${sql.raw(String(SHIFT_HOURS))} hours') AS date,
      COALESCE(SUM(points_earned), 0) AS points
    FROM transactions
    WHERE type = 'earn'
      AND voided_at IS NULL
      AND created_at >= ${thirtyDaysAgo}
    GROUP BY DATE(created_at + INTERVAL '${sql.raw(String(SHIFT_HOURS))} hours')
    ORDER BY date ASC
  `);
  const pointsByDate = new Map(
    (dailyPointsRaw.rows as any[]).map(row => [String(row.date).slice(0, 10), Number(row.points) || 0]),
  );
  const [businessYear, businessMonth, businessDay] = currentBusinessDate().split("-").map(Number);
  const firstPointsDay = new Date(Date.UTC(businessYear, businessMonth - 1, businessDay - 29));
  const dailyPointsHistory = Array.from({ length: 30 }, (_, index) => {
    const date = new Date(firstPointsDay.getTime() + index * 86_400_000).toISOString().slice(0, 10);
    return { date, points: pointsByDate.get(date) ?? 0 };
  });

  // All-time monthly sales history for the interactive Dashboard chart.
  // Monthly reporting uses Philippine calendar months. Converting UTC storage
  // to PH local time (+8 hours) keeps late sales on the final day in that month.
  const monthlySalesRaw = await db.execute(sql`
    SELECT
      TO_CHAR(DATE_TRUNC('month', created_at + INTERVAL '8 hours'), 'YYYY-MM') AS month,
      station_id,
      fuel_type,
      COALESCE(SUM(amount), 0) AS liters
    FROM transactions
    WHERE type = 'earn'
      AND amount IS NOT NULL
      AND fuel_type IS NOT NULL
    GROUP BY 1, station_id, fuel_type
    ORDER BY 1 ASC, station_id ASC, fuel_type ASC
  `);
  const stationNames = new Map(
    (await db.select({ id: stationsTable.id, name: stationsTable.name }).from(stationsTable))
      .map(station => [station.id, station.name]),
  );
  const monthlySalesMap = new Map<string, {
    month: string;
    total: number;
    unleaded: number;
    premium: number;
    diesel: number;
    stations: Map<number, number>;
  }>();
  for (const row of monthlySalesRaw.rows as any[]) {
    const month = String(row.month);
    const stationId = Number(row.station_id);
    const fuelType = String(row.fuel_type) as "unleaded" | "premium" | "diesel";
    const liters = Math.max(0, Number(row.liters) || 0);
    if (!monthlySalesMap.has(month)) {
      monthlySalesMap.set(month, { month, total: 0, unleaded: 0, premium: 0, diesel: 0, stations: new Map() });
    }
    const entry = monthlySalesMap.get(month)!;
    if (fuelType === "unleaded" || fuelType === "premium" || fuelType === "diesel") {
      entry.total += liters;
      entry[fuelType] += liters;
      entry.stations.set(stationId, (entry.stations.get(stationId) ?? 0) + liters);
    }
  }
  const monthlySalesHistory = [...monthlySalesMap.values()].map(entry => ({
    month: entry.month,
    total: entry.total,
    unleaded: entry.unleaded,
    premium: entry.premium,
    diesel: entry.diesel,
    stations: [...entry.stations.entries()].map(([stationId, total]) => ({
      stationId,
      stationName: stationNames.get(stationId) ?? `Station ${stationId}`,
      total,
    })),
  }));

  const recentTransactions = await db
    .select({
      id: transactionsTable.id,
      stationId: transactionsTable.stationId,
      stationName: stationsTable.name,
      customerId: transactionsTable.customerId,
      staffId: transactionsTable.staffId,
      type: transactionsTable.type,
      fuelType: transactionsTable.fuelType,
      amount: transactionsTable.amount,
      pointsEarned: transactionsTable.pointsEarned,
      balanceAfter: transactionsTable.balanceAfter,
      createdAt: transactionsTable.createdAt,
      voidedAt: transactionsTable.voidedAt,
      voidedBy: transactionsTable.voidedBy,
      staffName: sql<string | null>`coalesce(${transactionsTable.staffName}, ${staffTable.fullName})`,
      customerName: customersTable.fullName,
      customerPhone: customersTable.phone,
    })
    .from(transactionsTable)
    .leftJoin(stationsTable, eq(transactionsTable.stationId, stationsTable.id))
    .leftJoin(staffTable, eq(transactionsTable.staffId, staffTable.id))
    .leftJoin(customersTable, eq(transactionsTable.customerId, customersTable.id))
    .orderBy(desc(transactionsTable.createdAt))
    .limit(10);

  return res.json({
    currentMonth: new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 7),
    totalStations: totalStationsRow?.count ?? 0,
    totalCustomers: totalCustomersRow?.count ?? 0,
    totalTransactionsToday: txTodayRow?.count ?? 0,
    earnTransactionsToday,
    redeemTransactionsToday,
    totalPointsIssued,
    totalPointsRedeemed,
    dailyPointsHistory,
    transactionsByFuel: fuelStats.map(r => ({
      fuelType: r.fuelType ?? "unknown",
      count: r.count,
      totalPoints: r.totalPoints ?? 0,
      totalLiters: parseFloat(String(r.totalLiters)) || 0,
    })),
    fuelTimeSeries,
    monthlySalesHistory,
    recentTransactions,
  });
});

// ── SMS provider status ────────────────────────────────────────────────────────
// GET /admin/sms-status — no auth required (read-only config check)
router.get("/admin/sms-status", (_req, res) => {
  const uniKey    = process.env["UNISOFTSMS_API_KEY"] ?? process.env["UNISMS_API_KEY"];
  const senderId  = process.env["UNISOFTSMS_SENDER_ID"] ?? process.env["UNISMS_SENDER_ID"] ?? "UnisoftSMS";
  const expireSec = process.env["SMS_PIN_EXPIRE_SEC"] ?? "120";
  const termuxUrl = "https://75aa7a9949021631-161-49-193-185.serveusercontent.com";

  return res.json({
    primaryProvider: uniKey ? "UniSMS (unismsapi.com)" : null,
    primaryConfigured: !!uniKey,
    primarySenderId: senderId,
    fallbackProvider: "Termux Bridge",
    fallbackConfigured: true,      // hardcoded — always available
    fallbackUrl: termuxUrl,
    activeProvider: uniKey ? "UniSMS → Termux (fallback on error)" : "Termux Bridge (UniSMS key missing)",
    pinExpireSec: parseInt(expireSec, 10),
    otpText: `Your R1 Loyalty redemption code is: <PIN>. Valid for ${expireSec} seconds.`,
  });
});

// ── Filterable fuel-stats (dashboard fuel KPI cards) ─────────────────────────
// GET /admin/fuel-stats?from=YYYY-MM-DD&to=YYYY-MM-DD&stationIds=1,2,3
// Omit from/to for all-time. Omit stationIds (or pass empty) for all stations.
router.get("/admin/fuel-stats", async (req, res) => {
  const { from: fromStr, to: toStr, stationIds: stationIdsStr } = req.query as Record<string, string | undefined>;

  // Parse optional station filter
  const stationIds = stationIdsStr
    ? stationIdsStr.split(",").map(Number).filter(n => Number.isFinite(n) && n > 0)
    : [];

  const conditions: any[] = [eq(transactionsTable.type, "earn")];
  if (fromStr || toStr) {
    const { fromDate, toDate } = businessDateRange(fromStr, toStr, 30);
    conditions.push(gte(transactionsTable.createdAt, fromDate));
    conditions.push(lte(transactionsTable.createdAt, toDate));
  }
  if (stationIds.length > 0) {
    conditions.push(inArray(transactionsTable.stationId, stationIds));
  }

  const rows = await db
    .select({
      fuelType:    transactionsTable.fuelType,
      totalLiters: sql<number>`coalesce(sum(${transactionsTable.amount}), 0)::numeric`,
      totalPoints: sql<number>`coalesce(sum(${transactionsTable.pointsEarned}), 0)::int`,
    })
    .from(transactionsTable)
    .where(and(...conditions))
    .groupBy(transactionsTable.fuelType);

  const result: Record<string, number> = {
    unleaded: 0, diesel: 0, premium: 0,
    unleadedPoints: 0, dieselPoints: 0, premiumPoints: 0,
  };
  for (const r of rows) {
    const ft     = r.fuelType ?? "";
    const liters = parseFloat(String(r.totalLiters)) || 0;
    const pts    = Number(r.totalPoints) || 0;
    if (ft === "unleaded") { result.unleaded = liters; result.unleadedPoints = pts; }
    else if (ft === "diesel")  { result.diesel  = liters; result.dieselPoints  = pts; }
    else if (ft === "premium") { result.premium = liters; result.premiumPoints = pts; }
  }
  return res.json(result);
});

// ── Filterable transaction feed (dashboard Live Feed) ────────────────────────
// ── Monthly points calendar (Philippine calendar dates, not the 1 PM business day) ──
router.get("/admin/analytics/monthly-points", requireAdminAuth, async (req, res) => {
  const month = String(req.query.month ?? "");
  const stationId = req.query.stationId ? Number(req.query.stationId) : undefined;
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) {
    return res.status(400).json({ error: "month must be YYYY-MM" });
  }
  if (stationId !== undefined && (!Number.isInteger(stationId) || stationId <= 0)) {
    return res.status(400).json({ error: "Invalid stationId" });
  }

  const isMaster = req.admin?.accountType === "master";
  const allowedStations = req.admin?.allowedStations ?? [];
  if (!isMaster && allowedStations.length > 0 && stationId !== undefined && !allowedStations.includes(stationId)) {
    return res.status(403).json({ error: "Station access denied" });
  }

  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  const start = new Date(Date.UTC(year, monthNumber - 1, 1) - 8 * 60 * 60 * 1000);
  const end = new Date(Date.UTC(year, monthNumber, 1) - 8 * 60 * 60 * 1000);
  const dayExpr = sql`DATE(${transactionsTable.createdAt} + INTERVAL '8 hours')`;
  const conditions = [
    gte(transactionsTable.createdAt, start),
    lte(transactionsTable.createdAt, new Date(end.getTime() - 1)),
    isNull(transactionsTable.voidedAt),
  ];
  if (stationId !== undefined) conditions.push(eq(transactionsTable.stationId, stationId) as any);
  else if (!isMaster && allowedStations.length > 0) conditions.push(inArray(transactionsTable.stationId, allowedStations) as any);

  const [dailyRows, stationList] = await Promise.all([
    db.select({
      date: dayExpr,
      premium: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type} = 'earn' AND ${transactionsTable.fuelType} = 'premium' THEN ${transactionsTable.pointsEarned} ELSE 0 END), 0)`,
      unleaded: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type} = 'earn' AND ${transactionsTable.fuelType} = 'unleaded' THEN ${transactionsTable.pointsEarned} ELSE 0 END), 0)`,
      diesel: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type} = 'earn' AND ${transactionsTable.fuelType} = 'diesel' THEN ${transactionsTable.pointsEarned} ELSE 0 END), 0)`,
      pointsRedeemed: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type} = 'redeem' THEN ABS(${transactionsTable.pointsEarned}) ELSE 0 END), 0)`,
    }).from(transactionsTable)
      .where(and(...conditions))
      .groupBy(dayExpr)
      .orderBy(dayExpr),
    db.select({ id: stationsTable.id, name: stationsTable.name })
      .from(stationsTable)
      .where(!isMaster && allowedStations.length > 0 ? inArray(stationsTable.id, allowedStations) : undefined)
      .orderBy(asc(stationsTable.name)),
  ]);

  const rowsByDate = new Map(dailyRows.map(row => [String(row.date).slice(0, 10), row]));
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const monthlyTotals = { premium: 0, unleaded: 0, diesel: 0, pointsRedeemed: 0, monthlyTotalPoints: 0 };
  const days = Array.from({ length: daysInMonth }, (_, index) => {
    const date = `${month}-${String(index + 1).padStart(2, "0")}`;
    const row = rowsByDate.get(date);
    const premium = Number(row?.premium) || 0;
    const unleaded = Number(row?.unleaded) || 0;
    const diesel = Number(row?.diesel) || 0;
    const pointsRedeemed = Number(row?.pointsRedeemed) || 0;
    const dailyTotalPoints = premium + unleaded + diesel;
    monthlyTotals.premium += premium;
    monthlyTotals.unleaded += unleaded;
    monthlyTotals.diesel += diesel;
    monthlyTotals.pointsRedeemed += pointsRedeemed;
    monthlyTotals.monthlyTotalPoints += dailyTotalPoints;
    return { date, premium, unleaded, diesel, pointsRedeemed, dailyTotalPoints, total: dailyTotalPoints };
  });
  return res.json({
    month,
    stationList,
    days,
    monthlyTotals,
  });
});

router.get("/admin/analytics/monthly-points/day", requireAdminAuth, async (req, res) => {
  const date = String(req.query.date ?? "");
  const stationId = req.query.stationId ? Number(req.query.stationId) : undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return res.status(400).json({ error: "date must be YYYY-MM-DD" });
  if (stationId !== undefined && (!Number.isInteger(stationId) || stationId <= 0)) {
    return res.status(400).json({ error: "Invalid stationId" });
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (
    month < 1 || month > 12 ||
    calendarDate.getUTCFullYear() !== year ||
    calendarDate.getUTCMonth() + 1 !== month ||
    calendarDate.getUTCDate() !== day
  ) {
    return res.status(400).json({ error: "Invalid date" });
  }
  const start = new Date(calendarDate.getTime() - 8 * 60 * 60 * 1000);
  const nextDay = new Date(Date.UTC(year, month - 1, day + 1) - 8 * 60 * 60 * 1000);

  const isMaster = req.admin?.accountType === "master";
  const allowedStations = req.admin?.allowedStations ?? [];
  if (!isMaster && allowedStations.length > 0 && stationId !== undefined && !allowedStations.includes(stationId)) {
    return res.status(403).json({ error: "Station access denied" });
  }

  const conditions = [
    gte(transactionsTable.createdAt, start),
    lte(transactionsTable.createdAt, new Date(nextDay.getTime() - 1)),
  ];
  if (stationId !== undefined) conditions.push(eq(transactionsTable.stationId, stationId) as any);
  else if (!isMaster && allowedStations.length > 0) conditions.push(inArray(transactionsTable.stationId, allowedStations) as any);
  const rows = await db.select({
    id: transactionsTable.id,
    customerId: transactionsTable.customerId,
    type: transactionsTable.type,
    fuelType: transactionsTable.fuelType,
    amount: transactionsTable.amount,
    pointsEarned: transactionsTable.pointsEarned,
    balanceAfter: transactionsTable.balanceAfter,
    createdAt: transactionsTable.createdAt,
    voidedAt: transactionsTable.voidedAt,
    stationId: transactionsTable.stationId,
    stationName: stationsTable.name,
    customerName: customersTable.fullName,
    customerPhone: customersTable.phone,
    staffName: staffTable.fullName,
  }).from(transactionsTable)
    .leftJoin(stationsTable, eq(transactionsTable.stationId, stationsTable.id))
    .leftJoin(customersTable, eq(transactionsTable.customerId, customersTable.id))
    .leftJoin(staffTable, eq(transactionsTable.staffId, staffTable.id))
    .where(and(...conditions))
    .orderBy(desc(transactionsTable.createdAt));
  return res.json({ rows });
});

// GET /admin/transactions?stationId=&dateFrom=YYYY-MM-DD&dateTo=YYYY-MM-DD&limit=50
router.get("/admin/transactions", requireAdminAuth, async (req, res) => {
  const { stationId: stationIdStr, dateFrom, dateTo, limit: limitStr } = req.query as {
    stationId?: string;
    dateFrom?: string;
    dateTo?: string;
    limit?: string;
  };

  const stationId = stationIdStr ? Number(stationIdStr) : null;
  if (stationIdStr && (!Number.isInteger(stationId) || stationId! <= 0)) {
    return res.status(400).json({ error: "Invalid station ID" });
  }
  const limit = Math.min(parseInt(limitStr ?? "50", 10) || 50, 10_000);
  const allowedStations = req.admin?.allowedStations ?? [];
  const isScoped = req.admin?.accountType !== "master" && allowedStations.length > 0;
  if (isScoped && stationId !== null && !allowedStations.includes(stationId)) {
    return res.status(403).json({ error: "Station access denied" });
  }

  const conditions: any[] = [];
  if (stationId !== null) conditions.push(eq(transactionsTable.stationId, stationId));
  else if (isScoped) conditions.push(inArray(transactionsTable.stationId, allowedStations));
  // Date strings are treated as PH business-day calendar dates, not midnight UTC.
  if (dateFrom) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) return res.status(400).json({ error: "Invalid start date" });
    conditions.push(gte(transactionsTable.createdAt, businessDayBounds(dateFrom).start) as any);
  }
  if (dateTo) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) return res.status(400).json({ error: "Invalid end date" });
    conditions.push(lte(transactionsTable.createdAt, businessDayBounds(dateTo).end) as any);
  }

  const rows = await db
    .select({
      id: transactionsTable.id,
      stationId: transactionsTable.stationId,
      stationName: stationsTable.name,
      customerId: transactionsTable.customerId,
      staffId: transactionsTable.staffId,
      type: transactionsTable.type,
      fuelType: transactionsTable.fuelType,
      amount: transactionsTable.amount,
      pointsEarned: transactionsTable.pointsEarned,
      balanceAfter: transactionsTable.balanceAfter,
      createdAt: transactionsTable.createdAt,
      staffName: sql<string | null>`coalesce(${transactionsTable.staffName}, ${staffTable.fullName})`,
      customerName: customersTable.fullName,
      customerPhone: customersTable.phone,
      currentPoints: customersTable.points,
    })
    .from(transactionsTable)
    .leftJoin(stationsTable, eq(transactionsTable.stationId, stationsTable.id))
    .leftJoin(staffTable, eq(transactionsTable.staffId, staffTable.id))
    .leftJoin(customersTable, eq(transactionsTable.customerId, customersTable.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(transactionsTable.createdAt))
    .limit(limit);

  return res.json(rows);
});

// ── Authenticated customer transaction history ──────────────────────────────
router.get("/admin/customers/:customerId/transactions", requireAdminAuth, async (req, res) => {
  const customerId = Number(req.params.customerId);
  if (!Number.isInteger(customerId) || customerId <= 0) {
    return res.status(400).json({ error: "Invalid customerId" });
  }

  const conditions = [eq(transactionsTable.customerId, customerId)];
  if (req.admin?.accountType !== "master") {
    const allowedStations = req.admin?.allowedStations ?? [];
    if (allowedStations.length > 0) conditions.push(inArray(transactionsTable.stationId, allowedStations));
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
      voidedAt: transactionsTable.voidedAt,
      staffName: sql<string | null>`coalesce(${transactionsTable.staffName}, ${staffTable.fullName})`,
    })
    .from(transactionsTable)
    .leftJoin(staffTable, eq(transactionsTable.staffId, staffTable.id))
    .where(and(...conditions))
    .orderBy(desc(transactionsTable.createdAt));

  return res.json(rows);
});

// ── Master-only list of deleted customer transactions ────────────────────────
router.get("/admin/deleted-transactions", requireAdminAuth, requireMasterAdmin, async (_req, res) => {
  const rows = await db
    .select({
      id: transactionsTable.id,
      customerId: transactionsTable.customerId,
      customerName: customersTable.fullName,
      customerPhone: customersTable.phone,
      currentPoints: customersTable.points,
      stationId: transactionsTable.stationId,
      stationName: stationsTable.name,
      staffName: staffTable.fullName,
      type: transactionsTable.type,
      pointsEarned: transactionsTable.pointsEarned,
      balanceAfter: transactionsTable.balanceAfter,
      createdAt: transactionsTable.createdAt,
      voidedAt: transactionsTable.voidedAt,
      voidedBy: transactionsTable.voidedBy,
    })
    .from(transactionsTable)
    .leftJoin(customersTable, eq(transactionsTable.customerId, customersTable.id))
    .leftJoin(stationsTable, eq(transactionsTable.stationId, stationsTable.id))
    .leftJoin(staffTable, eq(transactionsTable.staffId, staffTable.id))
    .where(isNotNull(transactionsTable.voidedAt))
    .orderBy(desc(transactionsTable.voidedAt))
    .limit(500);

  return res.json(rows);
});

// ── Scoped transaction void from customer history ────────────────────────────
// Subaccounts may void transactions at their assigned stations. Keep the ledger
// entry for audit while reversing its current-balance impact.
router.post("/admin/transactions/:id/void", requireAdminAuth, async (req, res): Promise<void> => {
  const transactionId = Number(req.params.id);
  if (!Number.isInteger(transactionId) || transactionId <= 0) {
    res.status(400).json({ error: "A valid transaction ID is required" });
    return;
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [transactionRow] = await tx
        .select({
          id: transactionsTable.id,
          customerId: transactionsTable.customerId,
          type: transactionsTable.type,
          pointsEarned: transactionsTable.pointsEarned,
          stationId: transactionsTable.stationId,
          createdAt: transactionsTable.createdAt,
          voidedAt: transactionsTable.voidedAt,
        })
        .from(transactionsTable)
        .where(eq(transactionsTable.id, transactionId))
        .limit(1);

      if (!transactionRow) return { kind: "not_found" as const };
      const allowedStations = req.admin?.allowedStations ?? [];
      if (
        req.admin?.accountType !== "master" &&
        allowedStations.length > 0 &&
        !allowedStations.includes(transactionRow.stationId)
      ) {
        return { kind: "station_access_denied" as const };
      }
      if (transactionRow.voidedAt) return { kind: "already_voided" as const };

      const [customer] = await tx
        .select({
          id: customersTable.id,
          fullName: customersTable.fullName,
        })
        .from(customersTable)
        .where(eq(customersTable.id, transactionRow.customerId))
        .limit(1);

      if (!customer) return { kind: "customer_not_found" as const };

      const voidedAt = new Date();
      const [voidedRow] = await tx
        .update(transactionsTable)
        .set({ voidedAt, voidedBy: req.admin!.adminId })
        .where(and(eq(transactionsTable.id, transactionId), isNull(transactionsTable.voidedAt)))
        .returning({ id: transactionsTable.id });

      if (!voidedRow) return { kind: "already_voided" as const };

      // pointsEarned is positive for earns and negative for redemptions, so
      // subtracting it reverses either kind exactly once.
      const [updatedCustomer] = await tx
        .update(customersTable)
        .set({
          points: sql`${customersTable.points} - ${transactionRow.pointsEarned}`,
          lastUpdatedDate: new Date(),
        })
        .where(eq(customersTable.id, customer.id))
        .returning({ points: customersTable.points });

      if (!updatedCustomer) throw new Error("Customer point balance could not be updated");

      const pointsAdjustment = -transactionRow.pointsEarned;
      await tx.insert(auditLogTable).values({
        accountId: req.admin!.adminId,
        accountUsername: req.admin!.username,
        action: "void_transaction",
        entityType: "transaction",
        entityIds: JSON.stringify([transactionRow.id]),
        details: JSON.stringify({
          customerId: customer.id,
          customerName: customer.fullName,
          stationId: transactionRow.stationId,
          transactionType: transactionRow.type,
          transactionCreatedAt: transactionRow.createdAt,
          voidedPoints: transactionRow.pointsEarned,
          pointsAdjustment,
          newBalance: updatedCustomer.points,
        }),
      });

      return {
        kind: "voided" as const,
        customerId: customer.id,
        pointsAdjustment,
        newBalance: updatedCustomer.points,
      };
    });

    if (result.kind === "not_found") {
      res.status(404).json({ error: "Transaction not found" });
      return;
    }
    if (result.kind === "station_access_denied") {
      res.status(403).json({ error: "Station access denied" });
      return;
    }
    if (result.kind === "already_voided") {
      res.status(409).json({ error: "This transaction has already been voided" });
      return;
    }
    if (result.kind === "customer_not_found") {
      res.status(409).json({ error: "The transaction's customer no longer exists" });
      return;
    }

    res.json({
      voided: true,
      transactionId,
      customerId: result.customerId,
      pointsAdjustment: result.pointsAdjustment,
      newBalance: result.newBalance,
    });
  } catch (error) {
    logger.error({ err: error, transactionId }, "Failed to void transaction");
    res.status(500).json({ error: "Transaction could not be voided. No changes were made." });
  }
});

// ── Master-only restore of a soft-voided transaction ─────────────────────────
// Reapply the original signed point impact while keeping the audit trail.
router.post("/admin/transactions/:id/restore", requireAdminAuth, requireMasterAdmin, async (req, res): Promise<void> => {
  const transactionId = Number(req.params.id);
  if (!Number.isInteger(transactionId) || transactionId <= 0) {
    res.status(400).json({ error: "A valid transaction ID is required" });
    return;
  }

  try {
    const restoreNow = new Date();
    const restoreCutoff = getTransactionRestoreCutoff(restoreNow);
    const result = await db.transaction(async (tx) => {
      const [transactionRow] = await tx
        .select({
          id: transactionsTable.id,
          customerId: transactionsTable.customerId,
          type: transactionsTable.type,
          pointsEarned: transactionsTable.pointsEarned,
          stationId: transactionsTable.stationId,
          createdAt: transactionsTable.createdAt,
          voidedAt: transactionsTable.voidedAt,
        })
        .from(transactionsTable)
        .where(eq(transactionsTable.id, transactionId))
        .limit(1)
        .for("update");

      if (!transactionRow) return { kind: "not_found" as const };
      if (!transactionRow.voidedAt) return { kind: "not_voided" as const };
      if (!isTransactionRestorable(transactionRow.voidedAt, restoreNow)) {
        return { kind: "expired" as const };
      }

      const [customer] = await tx
        .select({ id: customersTable.id, fullName: customersTable.fullName })
        .from(customersTable)
        .where(eq(customersTable.id, transactionRow.customerId))
        .limit(1);

      if (!customer) return { kind: "customer_not_found" as const };

      const [restoredRow] = await tx
        .update(transactionsTable)
        .set({ voidedAt: null, voidedBy: null })
        .where(and(
          eq(transactionsTable.id, transactionId),
          isNotNull(transactionsTable.voidedAt),
          gt(transactionsTable.voidedAt, restoreCutoff),
        ))
        .returning({ id: transactionsTable.id });

      if (!restoredRow) return { kind: "not_voided" as const };

      // A restored redemption reapplies its negative point impact. Do not allow
      // that adjustment to create a negative customer balance.
      const balanceCondition = transactionRow.pointsEarned < 0
        ? and(eq(customersTable.id, customer.id), gte(customersTable.points, Math.abs(transactionRow.pointsEarned)))
        : eq(customersTable.id, customer.id);
      const [updatedCustomer] = await tx
        .update(customersTable)
        .set({
          points: sql`${customersTable.points} + ${transactionRow.pointsEarned}`,
          lastUpdatedDate: new Date(),
        })
        .where(balanceCondition)
        .returning({ points: customersTable.points });

      if (!updatedCustomer) {
        throw new Error("RESTORE_INSUFFICIENT_BALANCE");
      }

      await tx.insert(auditLogTable).values({
        accountId: req.admin!.adminId,
        accountUsername: req.admin!.username,
        action: "restore_transaction",
        entityType: "transaction",
        entityIds: JSON.stringify([transactionRow.id]),
        details: JSON.stringify({
          customerId: customer.id,
          customerName: customer.fullName,
          stationId: transactionRow.stationId,
          transactionType: transactionRow.type,
          transactionCreatedAt: transactionRow.createdAt,
          restoredPoints: transactionRow.pointsEarned,
          pointsAdjustment: transactionRow.pointsEarned,
          newBalance: updatedCustomer.points,
        }),
      });

      return {
        kind: "restored" as const,
        customerId: customer.id,
        pointsAdjustment: transactionRow.pointsEarned,
        newBalance: updatedCustomer.points,
      };
    });

    if (result.kind === "not_found") {
      res.status(404).json({ error: "Transaction not found" });
      return;
    }
    if (result.kind === "not_voided") {
      res.status(409).json({ error: "This transaction is not deleted" });
      return;
    }
    if (result.kind === "expired") {
      res.status(410).json({ error: "The 30-day restore window has expired" });
      return;
    }
    if (result.kind === "customer_not_found") {
      res.status(409).json({ error: "The transaction's customer no longer exists" });
      return;
    }

    res.json({
      restored: true,
      transactionId,
      customerId: result.customerId,
      pointsAdjustment: result.pointsAdjustment,
      newBalance: result.newBalance,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "RESTORE_INSUFFICIENT_BALANCE") {
      res.status(409).json({ error: "This redemption cannot be restored because the customer does not have enough points." });
      return;
    }
    logger.error({ err: error, transactionId }, "Failed to restore transaction");
    res.status(500).json({ error: "Transaction could not be restored. No changes were made." });
  }
});

// ── Master-only transaction reversal (dashboard Live Feed) ──────────────────
// Deletes one ledger row and applies its exact inverse to the customer's current
// points. Historical balanceAfter values are intentionally left untouched.
router.delete("/admin/transactions/:id", requireAdminAuth, requireMasterAdmin, async (req, res) => {
  const transactionId = Number(req.params.id);
  if (!Number.isInteger(transactionId) || transactionId <= 0) {
    return res.status(400).json({ error: "A valid transaction ID is required" });
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [transactionRow] = await tx
        .select({
          id: transactionsTable.id,
          customerId: transactionsTable.customerId,
          type: transactionsTable.type,
          pointsEarned: transactionsTable.pointsEarned,
          stationId: transactionsTable.stationId,
          createdAt: transactionsTable.createdAt,
        })
        .from(transactionsTable)
        .where(eq(transactionsTable.id, transactionId))
        .limit(1);

      if (!transactionRow) return { kind: "not_found" as const };

      const [customer] = await tx
        .select({
          id: customersTable.id,
          fullName: customersTable.fullName,
        })
        .from(customersTable)
        .where(eq(customersTable.id, transactionRow.customerId))
        .limit(1);

      if (!customer) return { kind: "customer_not_found" as const };

      // Delete first so concurrent delete requests cannot each reverse the same
      // transaction. The enclosing database transaction rolls this back if a
      // later point update or audit insert fails.
      const [deletedTransaction] = await tx
        .delete(transactionsTable)
        .where(eq(transactionsTable.id, transactionId))
        .returning({ id: transactionsTable.id });

      if (!deletedTransaction) return { kind: "not_found" as const };

      // pointsEarned is positive for earn and negative for redeem. Subtracting
      // it always applies the exact inverse adjustment to the current balance.
      const [updatedCustomer] = await tx
        .update(customersTable)
        .set({
          points: sql`${customersTable.points} - ${transactionRow.pointsEarned}`,
          lastUpdatedDate: new Date(),
        })
        .where(eq(customersTable.id, customer.id))
        .returning({ points: customersTable.points });

      if (!updatedCustomer) {
        throw new Error("Customer point balance could not be updated");
      }

      const pointsAdjustment = -transactionRow.pointsEarned;
      await tx.insert(auditLogTable).values({
        accountId: req.admin!.adminId,
        accountUsername: req.admin!.username,
        action: "delete_transaction",
        entityType: "transaction",
        entityIds: JSON.stringify([transactionRow.id]),
        details: JSON.stringify({
          customerId: customer.id,
          customerName: customer.fullName,
          stationId: transactionRow.stationId,
          transactionType: transactionRow.type,
          transactionCreatedAt: transactionRow.createdAt,
          deletedPoints: transactionRow.pointsEarned,
          pointsAdjustment,
          newBalance: updatedCustomer.points,
        }),
      });

      return {
        kind: "deleted" as const,
        customerId: customer.id,
        customerName: customer.fullName,
        pointsAdjustment,
        newBalance: updatedCustomer.points,
      };
    });

    if (result.kind === "not_found") {
      return res.status(404).json({ error: "Transaction not found or was already deleted" });
    }
    if (result.kind === "customer_not_found") {
      return res.status(409).json({ error: "The transaction's customer no longer exists" });
    }

    return res.json({
      deleted: true,
      transactionId,
      customerId: result.customerId,
      pointsAdjustment: result.pointsAdjustment,
      newBalance: result.newBalance,
    });
  } catch (error) {
    logger.error({ err: error, transactionId }, "Failed to delete transaction");
    return res.status(500).json({ error: "Transaction could not be deleted. No changes were made." });
  }
});

router.get("/admin/stations/summary", async (_req, res) => {
  const todayStart = currentBusinessDayStart();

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

router.post("/admin/customers/:id/points", requireAdminAuth, async (req, res) => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(rawId, 10);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const { delta, stationId: requestedStationId } = req.body as { delta?: number; stationId?: number };
  if (typeof delta !== "number" || !Number.isFinite(delta) || delta === 0) {
    return res.status(400).json({ error: "delta must be a number" });
  }
  if (delta < 0 && req.admin?.accountType !== "master") {
    return res.status(403).json({ error: "Master admin access required to deduct points" });
  }
  if (requestedStationId !== undefined && (!Number.isInteger(requestedStationId) || requestedStationId <= 0)) {
    return res.status(400).json({ error: "Invalid station ID" });
  }

  const account = req.admin!;
  const actorName = account.accountType === "master"
    ? "Admin"
    : (account.fullName.trim() || account.username);
  const allowedStations = account.allowedStations ?? [];
  const result = await db.transaction(async (tx) => {
    const [customer] = await tx
      .select()
      .from(customersTable)
      .where(eq(customersTable.id, id))
      .limit(1)
      .for("update");
    if (!customer) return { kind: "not_found" as const };

    const transactionStationId = requestedStationId ?? customer.stationId;
    if (
      account.accountType !== "master" &&
      allowedStations.length > 0 &&
      !allowedStations.includes(transactionStationId)
    ) {
      return { kind: "station_access_denied" as const };
    }

    const [updated] = await tx
      .update(customersTable)
      .set({ points: sql`${customersTable.points} + ${delta}`, lastUpdatedDate: new Date() })
      .where(eq(customersTable.id, id))
      .returning();
    if (!updated) throw new Error("Customer point balance could not be updated");

    let transactionId: number | null = null;
    if (delta > 0) {
      const [createdTransaction] = await tx
        .insert(transactionsTable)
        .values({
          stationId: transactionStationId,
          customerId: id,
          staffId: null,
          staffName: actorName,
          type: "earn",
          fuelType: null,
          amount: null,
          pointsEarned: delta,
          staffMessage: "Manual points addition",
          balanceAfter: updated.points,
          source: "admin_adjustment",
        })
        .returning({ id: transactionsTable.id });
      transactionId = createdTransaction.id;
    }

    await tx.insert(auditLogTable).values({
      accountId: account.adminId,
      accountUsername: account.username,
      action: "adjust_customer_points",
      entityType: delta > 0 ? "transaction" : "customer",
      entityIds: JSON.stringify([transactionId ?? id]),
      details: JSON.stringify({
        stationId: transactionStationId,
        delta,
        actorName,
        transactionId,
      }),
    });

    return { kind: "updated" as const, updated };
  });

  if (result.kind === "not_found") {
    return res.status(404).json({ error: "Customer not found" });
  }
  if (result.kind === "station_access_denied") {
    return res.status(403).json({ error: "Station access denied" });
  }
  return res.json(result.updated);
});

router.get("/admin/minus-points", requireAdminAuth, requireMasterAdmin, async (_req, res) => {
  const rows = await db
    .select({
      id: auditLogTable.id,
      accountUsername: auditLogTable.accountUsername,
      entityIds: auditLogTable.entityIds,
      details: auditLogTable.details,
      createdAt: auditLogTable.createdAt,
    })
    .from(auditLogTable)
    .where(and(
      eq(auditLogTable.action, "adjust_customer_points"),
      sql`COALESCE((${auditLogTable.details}::jsonb ->> 'delta')::numeric, 0) < 0`,
    ))
    .orderBy(desc(auditLogTable.createdAt));

  const deductions = rows.flatMap((row) => {
    try {
      const [customerId] = JSON.parse(row.entityIds ?? "[]") as number[];
      const details = JSON.parse(row.details ?? "{}") as { delta?: unknown; stationId?: unknown };
      const delta = Number(details.delta);
      if (!Number.isInteger(customerId) || !Number.isFinite(delta) || delta >= 0) return [];
      return [{
        ...row,
        customerId,
        amountDeducted: Math.abs(delta),
        stationId: Number(details.stationId) || null,
      }];
    } catch {
      return [];
    }
  });

  const restorationRows = deductions.length
    ? await db
        .select({
          entityIds: auditLogTable.entityIds,
          createdAt: auditLogTable.createdAt,
        })
        .from(auditLogTable)
        .where(and(
          eq(auditLogTable.action, "restore_customer_point_deduction"),
          inArray(auditLogTable.entityIds, deductions.map((deduction) => JSON.stringify([deduction.id]))),
        ))
    : [];
  const restoredAtByDeductionId = new Map<number, Date>();
  for (const row of restorationRows) {
    try {
      const [deductionId] = JSON.parse(row.entityIds ?? "[]") as number[];
      if (Number.isInteger(deductionId)) restoredAtByDeductionId.set(deductionId, row.createdAt);
    } catch {
      // Ignore malformed legacy audit rows.
    }
  }

  const customerIds = [...new Set(deductions.map((row) => row.customerId))];
  const customerRows = customerIds.length
    ? await db
        .select({
          id: customersTable.id,
          fullName: customersTable.fullName,
          phone: customersTable.phone,
          stationId: customersTable.stationId,
          stationName: stationsTable.name,
        })
        .from(customersTable)
        .leftJoin(stationsTable, eq(customersTable.stationId, stationsTable.id))
        .where(inArray(customersTable.id, customerIds))
    : [];
  const customersById = new Map(customerRows.map((customer) => [customer.id, customer]));

  const archivedRows = customerIds.length
    ? await db
        .select({
          originalId: deletedCustomersTable.originalId,
          fullName: deletedCustomersTable.fullName,
          phone: deletedCustomersTable.phone,
          stationId: deletedCustomersTable.stationId,
          stationName: deletedCustomersTable.stationName,
        })
        .from(deletedCustomersTable)
        .where(inArray(deletedCustomersTable.originalId, customerIds))
        .orderBy(desc(deletedCustomersTable.deletedAt))
    : [];
  const archivedById = new Map<number, (typeof archivedRows)[number]>();
  for (const archived of archivedRows) {
    if (!archivedById.has(archived.originalId)) archivedById.set(archived.originalId, archived);
  }

  return res.json(deductions.map((deduction) => {
    const customer = customersById.get(deduction.customerId);
    const archived = archivedById.get(deduction.customerId);
    const stationId = customer?.stationId ?? archived?.stationId ?? deduction.stationId;
    return {
      id: deduction.id,
      customerId: deduction.customerId,
      customerName: customer?.fullName ?? archived?.fullName ?? `Customer #${deduction.customerId}`,
      customerPhone: customer?.phone ?? archived?.phone ?? null,
      stationId,
      stationName: customer?.stationName ?? archived?.stationName ?? null,
      amountDeducted: deduction.amountDeducted,
      accountUsername: deduction.accountUsername,
      createdAt: deduction.createdAt,
      restoredAt: restoredAtByDeductionId.get(deduction.id) ?? null,
      restored: restoredAtByDeductionId.has(deduction.id),
      canRestore: customer !== undefined,
    };
  }));
});

router.post("/admin/minus-points/:id/restore", requireAdminAuth, requireMasterAdmin, async (req, res): Promise<void> => {
  const deductionId = Number(req.params.id);
  if (!Number.isInteger(deductionId) || deductionId <= 0) {
    res.status(400).json({ error: "A valid deduction ID is required" });
    return;
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [source] = await tx
        .select({
          id: auditLogTable.id,
          action: auditLogTable.action,
          entityIds: auditLogTable.entityIds,
          details: auditLogTable.details,
        })
        .from(auditLogTable)
        .where(eq(auditLogTable.id, deductionId))
        .limit(1)
        .for("update");

      if (!source || source.action !== "adjust_customer_points") return { kind: "not_found" as const };

      let customerId: number;
      let stationId: number | null;
      let delta: number;
      try {
        const [parsedCustomerId] = JSON.parse(source.entityIds ?? "[]") as number[];
        const details = JSON.parse(source.details ?? "{}") as { delta?: unknown; stationId?: unknown };
        customerId = parsedCustomerId;
        stationId = Number(details.stationId) || null;
        delta = Number(details.delta);
      } catch {
        return { kind: "invalid_deduction" as const };
      }
      if (!Number.isInteger(customerId) || !Number.isFinite(delta) || delta >= 0) {
        return { kind: "invalid_deduction" as const };
      }

      const [alreadyRestored] = await tx
        .select({ id: auditLogTable.id })
        .from(auditLogTable)
        .where(and(
          eq(auditLogTable.action, "restore_customer_point_deduction"),
          eq(auditLogTable.entityIds, JSON.stringify([source.id])),
        ))
        .limit(1);
      if (alreadyRestored) return { kind: "already_restored" as const };

      const [customer] = await tx
        .select({ id: customersTable.id })
        .from(customersTable)
        .where(eq(customersTable.id, customerId))
        .limit(1);
      if (!customer) return { kind: "customer_not_found" as const };

      const amountRestored = Math.abs(delta);
      const [updatedCustomer] = await tx
        .update(customersTable)
        .set({
          points: sql`${customersTable.points} + ${amountRestored}`,
          lastUpdatedDate: new Date(),
        })
        .where(eq(customersTable.id, customerId))
        .returning({ points: customersTable.points });
      if (!updatedCustomer) return { kind: "customer_not_found" as const };

      await tx.insert(auditLogTable).values({
        accountId: req.admin!.adminId,
        accountUsername: req.admin!.username,
        action: "restore_customer_point_deduction",
        entityType: "audit_log",
        entityIds: JSON.stringify([source.id]),
        details: JSON.stringify({ customerId, stationId, amountRestored }),
      });

      return {
        kind: "restored" as const,
        customerId,
        amountRestored,
        newBalance: updatedCustomer.points,
      };
    });

    if (result.kind === "not_found") {
      res.status(404).json({ error: "Point deduction not found" });
      return;
    }
    if (result.kind === "invalid_deduction") {
      res.status(400).json({ error: "This record is not a valid point deduction" });
      return;
    }
    if (result.kind === "already_restored") {
      res.status(409).json({ error: "This deduction has already been restored" });
      return;
    }
    if (result.kind === "customer_not_found") {
      res.status(404).json({ error: "Customer is no longer active" });
      return;
    }
    res.json(result);
  } catch (error) {
    req.log?.error({ error, deductionId }, "Failed to restore manual point deduction");
    res.status(500).json({ error: "Point deduction could not be restored" });
  }
});

router.get("/admin/customers", async (req, res) => {
  const { search, sortBy, sortDir, stationId: stationIdStr } = req.query as {
    search?: string;
    sortBy?: string;
    sortDir?: string;
    stationId?: string;
  };

  const stationId = stationIdStr ? parseInt(stationIdStr) : undefined;

  const todayStart = currentBusinessDayStart();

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
    // Filter by customers who have at least one transaction at this station.
    // This is more reliable than filtering by customersTable.stationId (the
    // registration-station column), which may be null or stale for many rows.
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(transactionsTable)
          .where(
            and(
              eq(transactionsTable.customerId, customersTable.id),
              eq(transactionsTable.stationId, stationId),
            ),
          ),
      ),
    );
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
    .leftJoin(stationsTable, eq(customersTable.stationId, stationsTable.id))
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
        isNull(transactionsTable.voidedAt),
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
        isNull(transactionsTable.voidedAt),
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

// ── HQ admin password gate ──────────────────────────────────────────────
router.post("/admin/verify-password", async (req, res) => {
  const parsed = AdminVerifyPasswordBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request body" });
  return res.json({ valid: await verifyMasterPassword(parsed.data.password) });
});

// ── Batch delete customers (soft-delete → deleted_customers archive) ────────
router.post("/admin/customers/batch-delete", async (req, res) => {
  const parsed = AdminBatchDeleteCustomersBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request body" });
  const { ids, password } = parsed.data;
  if (!await verifyMasterPassword(password)) return res.status(401).json({ error: "Invalid admin password" });
  if (ids.length === 0) return res.json({ deleted: 0 });

  // Identify who is performing the deletion (optional JWT — doesn't block the request).
  let actorUsername = "master";
  let actorId: number | null = null;
  const auth = req.headers.authorization;
  if (auth?.startsWith("Bearer ")) {
    const payload = verifyAdminToken(auth.slice(7));
    if (payload) { actorUsername = payload.username; actorId = payload.adminId; }
  }

  const deletedCount = await db.transaction(async (tx) => {
    const toDelete = await tx
      .select()
      .from(customersTable)
      .where(inArray(customersTable.id, ids));
    const transactionsToArchive = toDelete.length
      ? await tx
          .select()
          .from(transactionsTable)
          .where(inArray(transactionsTable.customerId, toDelete.map((customer) => customer.id)))
      : [];

    const uniqueStationIds = [...new Set(toDelete.map((customer) => customer.stationId))];
    const stationRows = uniqueStationIds.length
      ? await tx
          .select({ id: stationsTable.id, name: stationsTable.name })
          .from(stationsTable)
          .where(inArray(stationsTable.id, uniqueStationIds))
      : [];
    const stationMap = new Map(stationRows.map((station) => [station.id, station.name]));

    const archivedCustomers = toDelete.length
      ? await tx
          .insert(deletedCustomersTable)
          .values(toDelete.map((customer) => ({
            originalId: customer.id,
            stationId: customer.stationId,
            stationName: stationMap.get(customer.stationId) ?? "",
            fullName: customer.fullName,
            phone: customer.phone,
            points: customer.points,
            qrCode: customer.qrCode,
            originalCreatedAt: customer.createdAt,
            deletedBy: actorUsername,
            deletedByAccountId: actorId,
          })))
          .returning({ id: deletedCustomersTable.id, originalId: deletedCustomersTable.originalId })
      : [];
    const archiveIdByCustomerId = new Map(
      archivedCustomers.map((customer) => [customer.originalId, customer.id]),
    );

    if (transactionsToArchive.length) {
      const archivedTransactions = transactionsToArchive.map((transaction) => ({
          deletedCustomerId: archiveIdByCustomerId.get(transaction.customerId)!,
          originalTransactionId: transaction.id,
          stationId: transaction.stationId,
          staffId: transaction.staffId,
          staffName: transaction.staffName,
          type: transaction.type,
          fuelType: transaction.fuelType,
          amount: transaction.amount,
          pointsEarned: transaction.pointsEarned,
          staffMessage: transaction.staffMessage,
          balanceAfter: transaction.balanceAfter,
          idempotencyKey: transaction.idempotencyKey,
          source: transaction.source,
          voidedAt: transaction.voidedAt,
          voidedBy: transaction.voidedBy,
          createdAt: transaction.createdAt,
        }));
      for (let offset = 0; offset < archivedTransactions.length; offset += 500) {
        await tx
          .insert(deletedCustomerTransactionsTable)
          .values(archivedTransactions.slice(offset, offset + 500));
      }
    }

    await tx.insert(auditLogTable).values({
      accountId: actorId,
      accountUsername: actorUsername,
      action: "delete_customers",
      entityType: "customer",
      entityIds: JSON.stringify(ids),
      details: JSON.stringify({
        count: toDelete.length,
        names: toDelete.map((customer) => customer.fullName),
        transactionsArchived: transactionsToArchive.length,
      }),
    });

    await tx
      .delete(transactionsTable)
      .where(inArray(transactionsTable.customerId, toDelete.map((customer) => customer.id)));
    const deletedRows = await tx
      .delete(customersTable)
      .where(inArray(customersTable.id, toDelete.map((customer) => customer.id)))
      .returning({ id: customersTable.id });

    return deletedRows.length;
  });

  return res.json({ deleted: deletedCount });
});

// ── Batch add/minus points ──────────────────────────────────────────────
router.post("/admin/customers/batch-points", async (req, res) => {
  const parsed = AdminBatchAdjustPointsBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request body" });
  const { ids, delta, password } = parsed.data;
  if (!await verifyMasterPassword(password)) return res.status(401).json({ error: "Invalid admin password" });
  if (ids.length === 0) return res.json({ updated: 0 });

  const customersToAdjust = await db
    .select({ id: customersTable.id, stationId: customersTable.stationId })
    .from(customersTable)
    .where(inArray(customersTable.id, ids));

  const updatedRows = await db
    .update(customersTable)
    .set({ points: sql`${customersTable.points} + ${delta}`, lastUpdatedDate: new Date() })
    .where(inArray(customersTable.id, ids))
    .returning({ id: customersTable.id });

  let actorUsername = "master";
  let actorId: number | null = null;
  const auth = req.headers.authorization;
  if (auth?.startsWith("Bearer ")) {
    const payload = verifyAdminToken(auth.slice(7));
    if (payload) { actorUsername = payload.username; actorId = payload.adminId; }
  }
  if (customersToAdjust.length > 0) {
    await db.insert(auditLogTable).values(
      customersToAdjust.map(customer => ({
        accountId: actorId,
        accountUsername: actorUsername,
        action: "adjust_customer_points",
        entityType: "customer",
        entityIds: JSON.stringify([customer.id]),
        details: JSON.stringify({ stationId: customer.stationId, delta }),
      })),
    );
  }

  return res.json({ updated: updatedRows.length });
});

// ── CSV / Excel import (client-parsed, sent in batches of <=100 rows) ────────
router.post("/admin/customers/import", async (req, res) => {
  const parsed = AdminImportCustomersBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request body" });
  const { stationId, rows, password } = parsed.data;
  if (!await verifyMasterPassword(password)) return res.status(401).json({ error: "Invalid admin password" });

  const station = await db.select().from(stationsTable).where(eq(stationsTable.id, stationId)).limit(1);
  if (!station[0]) return res.status(404).json({ error: "Station not found" });

  await backupCustomersBeforeImport(stationId);

  // Load existing customers for deduplication
  const existingCustomers = new Map(
    (await db.select({ phone: customersTable.phone, id: customersTable.id, points: customersTable.points })
      .from(customersTable))
      .map(r => [r.phone, r]),
  );

  // Load existing "Profile X" numbers so we never duplicate them
  const profileRows = await db
    .select({ fullName: customersTable.fullName })
    .from(customersTable)
    .where(ilike(customersTable.fullName, "Profile %"));
  const usedProfileNums = new Set<number>();
  for (const r of profileRows) {
    const m = r.fullName.match(/^Profile (\d+)$/i);
    if (m) usedProfileNums.add(parseInt(m[1]));
  }
  let nextProfileNum = 1;
  function allocateProfileNum(): number {
    while (usedProfileNums.has(nextProfileNum) && nextProfileNum <= 99999) nextProfileNum++;
    const n = nextProfileNum++;
    usedProfileNums.add(n);
    return n;
  }

  const errors: string[] = [];
  let imported = 0;
  let updated = 0;
  let skipped = 0;

  for (let i = 0; i < rows.length; i++) {
    const rowNum = i + 1;
    const row = rows[i];
    let fullName = row.fullName?.trim() ?? "";
    const normalizedPhone = normalizePhone(row.phone ?? "");
    const points = Number(row.points);

    if (!normalizedPhone) {
      errors.push(`Row ${rowNum}: invalid phone "${row.phone}"`);
      skipped++;
      continue;
    }
    if (isNaN(points) || points < 0) {
      errors.push(`Row ${rowNum}: points must be a non-negative number`);
      skipped++;
      continue;
    }

    // Auto-generate Profile X when name is blank
    if (!fullName) {
      fullName = `Profile ${allocateProfileNum()}`;
    }

    const existing = existingCustomers.get(normalizedPhone);
    if (existing) {
      // DEDUPLICATION: add imported points to current balance
      const newPoints = existing.points + points;
      await db
        .update(customersTable)
        .set({ points: newPoints, lastUpdatedDate: new Date() })
        .where(eq(customersTable.id, existing.id));
      existingCustomers.set(normalizedPhone, { ...existing, points: newPoints });
      updated++;
    } else {
      try {
        await db.insert(customersTable).values({
          stationId,
          fullName,
          phone: normalizedPhone,
          points,
          qrCode: generateQrCode(),
        });
        existingCustomers.set(normalizedPhone, { phone: normalizedPhone, id: -1, points });
        imported++;
      } catch (err) {
        errors.push(`Row ${rowNum}: failed to insert (${(err as Error).message})`);
        skipped++;
      }
    }
  }

  return res.json({ imported, updated, skipped, errors });
});

// ── CSV export ────────────────────────────────────────────────────────────
router.get("/admin/customers/export", async (req, res) => {
  const parsedQuery = AdminExportCustomersQueryParams.safeParse(req.query);
  if (!parsedQuery.success) return res.status(400).json({ error: "Invalid query params" });
  const { stationId } = parsedQuery.data;

  const rows = await db
    .select({
      id: customersTable.id,
      fullName: customersTable.fullName,
      phone: customersTable.phone,
      points: customersTable.points,
      stationName: stationsTable.name,
      createdAt: customersTable.createdAt,
    })
    .from(customersTable)
    .innerJoin(stationsTable, eq(customersTable.stationId, stationsTable.id))
    .where(stationId ? eq(customersTable.stationId, stationId) : undefined)
    .orderBy(asc(customersTable.fullName));

  return res.json(rows);
});

router.get("/admin/customer-name-edits", requireAdminAuth, async (req, res) => {
  const parsed = ListAdminCustomerNameEditsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid query parameters" });
    return;
  }

  const requestedStationId = parsed.data.stationId;
  const allowedStations = req.admin?.allowedStations ?? [];
  const stationId =
    req.admin?.accountType !== "master" && allowedStations.length > 0
      ? (requestedStationId !== undefined && allowedStations.includes(requestedStationId)
        ? requestedStationId
        : undefined)
      : requestedStationId;

  const conditions = [
    ...(stationId !== undefined ? [eq(customerNameEditsTable.stationId, stationId)] : []),
    ...(req.admin?.accountType !== "master" && allowedStations.length > 0
      ? [inArray(customerNameEditsTable.stationId, allowedStations)]
      : []),
  ];

  const edits = await db
    .select()
    .from(customerNameEditsTable)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(customerNameEditsTable.createdAt))
    .limit(parsed.data.limit ?? 100);

  res.json(ListAdminCustomerNameEditsResponse.parse(edits));
});

// ── Station token management (master-admin only) ─────────────────────────────
// PATCH /admin/stations/:id/tokens  { tokens: number }
// Sets the token count for a station. Only the master admin may call this.
router.patch("/admin/stations/:id/tokens", requireAdminAuth, requireMasterAdmin, async (req, res) => {
  const id = parseInt(String(req.params.id));
  if (isNaN(id)) return res.status(400).json({ error: "Invalid station id" });

  const { tokens } = req.body as { tokens?: unknown };
  if (typeof tokens !== "number" || !Number.isInteger(tokens) || tokens < 0) {
    return res.status(400).json({ error: "tokens must be a non-negative integer" });
  }

  const [updated] = await db
    .update(stationsTable)
    .set({ tokens })
    .where(eq(stationsTable.id, id))
    .returning({ id: stationsTable.id, tokens: stationsTable.tokens });

  if (!updated) return res.status(404).json({ error: "Station not found" });
  return res.json(updated);
});

export default router;
