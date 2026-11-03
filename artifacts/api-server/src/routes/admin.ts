//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Router } from "express";
import { eq, gte, lte, lt, sql, desc, asc, and, or, ilike, inArray, exists } from "drizzle-orm";
import {
  SHIFT_HOURS,
  businessDateRange,
  businessDayBounds,
  currentBusinessDayStart,
} from "../lib/cutoff";
import fs from "fs";
import path from "path";
import { db, stationsTable, customersTable, transactionsTable, earnApprovalsTable, staffTable, customerNameEditsTable, auditLogTable, deletedCustomersTable, stationSettingsTable } from "@workspace/db";
import { verifyAdminToken } from "../lib/jwt";
import {
  AdminVerifyPasswordBody,
  AdminBatchDeleteCustomersBody,
  AdminBatchAdjustPointsBody,
  AdminImportCustomersBody,
  AdminExportCustomersQueryParams,
  ListAdminCustomerNameEditsQueryParams,
  ListAdminCustomerNameEditsResponse,
  GetAdminFuelPointsCalendarQueryParams,
  GetAdminFuelPointsCalendarResponse,
  ListAdminTransactionsQueryParams,
  ListAdminTransactionsResponse,
  CorrectAdminTransactionBody,
  CorrectAdminTransactionParams,
} from "@workspace/api-zod";
import { logger } from "../lib/logger";
import { verifyAdminAccountPassword } from "../lib/admin-sessions";
import { requireAdminAuth, requireMasterAdmin } from "../middleware/adminAuth";
import { calculateNetPoints } from "../lib/analytics-points";
import { truncatePoints } from "../lib/points";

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
  const pointsGivenByPeriod = new Map<string, number>();
  const pointsGivenByStationPeriod = new Map<string, number>();
  for (const row of manualAdjustments) {
    const period = analyticsPeriodKey(row.createdAt, gran);
    manualByPeriod.set(period, (manualByPeriod.get(period) ?? 0) + row.delta);
    const stationPeriod = `${row.stationId}:${period}`;
    manualByStationPeriod.set(stationPeriod, (manualByStationPeriod.get(stationPeriod) ?? 0) + row.delta);
    if (row.delta > 0) {
      pointsGivenByPeriod.set(period, (pointsGivenByPeriod.get(period) ?? 0) + row.delta);
      pointsGivenByStationPeriod.set(stationPeriod, (pointsGivenByStationPeriod.get(stationPeriod) ?? 0) + row.delta);
    }
  }

  const importRows = await db
    .select({ details: auditLogTable.details, createdAt: auditLogTable.createdAt })
    .from(auditLogTable)
    .where(and(
      eq(auditLogTable.action, "import_customer_points"),
      gte(auditLogTable.createdAt, fromDate),
      lte(auditLogTable.createdAt, toDate),
    ));
  for (const row of importRows) {
    try {
      const details = JSON.parse(row.details ?? "{}") as { stationId?: unknown; pointsAdded?: unknown };
      const importStationId = Number(details.stationId);
      const pointsAdded = Number(details.pointsAdded);
      if (!Number.isInteger(importStationId) || !Number.isFinite(pointsAdded) || pointsAdded <= 0) continue;
      if (stationId && importStationId !== stationId) continue;
      const period = analyticsPeriodKey(row.createdAt, gran);
      const stationPeriod = `${importStationId}:${period}`;
      pointsGivenByPeriod.set(period, (pointsGivenByPeriod.get(period) ?? 0) + pointsAdded);
      pointsGivenByStationPeriod.set(stationPeriod, (pointsGivenByStationPeriod.get(stationPeriod) ?? 0) + pointsAdded);
    } catch {
      // Ignore malformed historical import audit details.
    }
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

  const seriesMap = new Map<string, { period: string; totalSales: number; totalPointsIssued: number; totalPointsGiven: number; totalPointsRedeemed: number; newCustomers: number }>();
  for (const r of txnSeries) {
    const key = normPeriod(r.period);
    seriesMap.set(key, {
      period: key,
      totalSales: Number(r.totalSales),
      totalPointsGiven: truncatePoints(Number(r.totalPointsEarned) + (pointsGivenByPeriod.get(key) ?? 0)),
      totalPointsIssued: calculateNetPoints(
        Number(r.totalPointsEarned),
        Number(r.allPointsRedeemed),
        manualByPeriod.get(key) ?? 0,
      ),
      totalPointsRedeemed: Number(r.totalPointsRedeemed),
      newCustomers: 0,
    });
  }
  for (const [key, pointsGiven] of pointsGivenByPeriod) {
    if (!seriesMap.has(key)) {
      seriesMap.set(key, { period: key, totalSales: 0, totalPointsIssued: 0, totalPointsGiven: truncatePoints(pointsGiven), totalPointsRedeemed: 0, newCustomers: 0 });
    }
  }
  for (const [key, delta] of manualByPeriod) {
    if (!seriesMap.has(key)) {
      seriesMap.set(key, { period: key, totalSales: 0, totalPointsIssued: delta, totalPointsGiven: truncatePoints(pointsGivenByPeriod.get(key) ?? 0), totalPointsRedeemed: 0, newCustomers: 0 });
    }
  }
  const customerAnchor = seriesMap.keys().next().value ?? analyticsPeriodKey(fromDate, gran);
  const customerAnchorRow = seriesMap.get(customerAnchor) ?? {
    period: customerAnchor,
    totalSales: 0,
    totalPointsIssued: 0,
    totalPointsGiven: 0,
    totalPointsRedeemed: 0,
    newCustomers: 0,
  };
  customerAnchorRow.newCustomers = Number(custSum?.newCustomers ?? 0);
  seriesMap.set(customerAnchor, customerAnchorRow);
  const series = [...seriesMap.values()].sort((a, b) => a.period.localeCompare(b.period));

  const stationList = await db.select({ id: stationsTable.id, name: stationsTable.name }).from(stationsTable).orderBy(asc(stationsTable.name));

  let stationSeries: {
    stationId: number;
    stationName: string;
    lifetimePointsIssued: number;
    lifetimePointsRedeemed: number;
    pointsPrice: number;
    data: typeof series;
  }[] = [];
  if (!stationId) {
    const pointsPrices = await db.select({
      stationId: stationSettingsTable.stationId,
      pointsPrice: stationSettingsTable.pointsPrice,
    }).from(stationSettingsTable);
    const pointsPriceByStation = new Map(pointsPrices.map(setting => [setting.stationId, Number(setting.pointsPrice)]));

    const lifetimeEarnRows = await db
      .select({
        stationId: transactionsTable.stationId,
        points: sql<number>`COALESCE(SUM(${transactionsTable.pointsEarned}), 0)`,
      })
      .from(transactionsTable)
      .where(eq(transactionsTable.type, "earn"))
      .groupBy(transactionsTable.stationId);
    const lifetimePointsByStation = new Map<number, number>();
    for (const row of lifetimeEarnRows) {
      lifetimePointsByStation.set(row.stationId, Number(row.points) || 0);
    }

    const lifetimeRedeemRows = await db
      .select({
        stationId: transactionsTable.stationId,
        points: sql<number>`COALESCE(SUM(ABS(${transactionsTable.pointsEarned})), 0)`,
      })
      .from(transactionsTable)
      .where(eq(transactionsTable.type, "redeem"))
      .groupBy(transactionsTable.stationId);
    const lifetimePointsRedeemedByStation = new Map(
      lifetimeRedeemRows.map(row => [row.stationId, Number(row.points) || 0]),
    );

    const lifetimePointEvents = await db
      .select({ action: auditLogTable.action, details: auditLogTable.details })
      .from(auditLogTable)
      .where(inArray(auditLogTable.action, ["import_customer_points", "adjust_customer_points"]));
    for (const event of lifetimePointEvents) {
      try {
        const details = JSON.parse(event.details ?? "{}") as {
          stationId?: unknown;
          pointsAdded?: unknown;
          delta?: unknown;
        };
        const eventStationId = Number(details.stationId);
        const amount = event.action === "import_customer_points"
          ? Number(details.pointsAdded)
          : Math.max(0, Number(details.delta));
        if (!Number.isInteger(eventStationId) || !Number.isFinite(amount) || amount <= 0) continue;
        lifetimePointsByStation.set(
          eventStationId,
          (lifetimePointsByStation.get(eventStationId) ?? 0) + amount,
        );
      } catch {
        // Ignore malformed historical audit details.
      }
    }

    const stTxnPeriod = sql`DATE_TRUNC(${granLiteral}, ${transactionsTable.createdAt} + ${shiftInterval})`;
    const stTxn = await db.select({
      stationId: transactionsTable.stationId,
      period: sql<unknown>`DATE_TRUNC(${granLiteral}, ${transactionsTable.createdAt} + ${shiftInterval})`,
      totalSales: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='earn' THEN ${transactionsTable.amount} ELSE 0 END),0)`,
      totalPointsEarned: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='earn' THEN ${transactionsTable.pointsEarned} ELSE 0 END),0)`,
      allPointsRedeemed: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='redeem' THEN ABS(${transactionsTable.pointsEarned}) ELSE 0 END),0)`,
      totalPointsRedeemed: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type}='redeem' AND (${transactionsTable.source}='mobile_otp' OR ${transactionsTable.source} IS NULL) THEN ABS(${transactionsTable.pointsEarned}) ELSE 0 END),0)`,
    }).from(transactionsTable)
      .where(and(gte(transactionsTable.createdAt, fromDate), lte(transactionsTable.createdAt, toDate)))
      .groupBy(transactionsTable.stationId, stTxnPeriod)
      .orderBy(transactionsTable.stationId, stTxnPeriod);

    const stCust = await db.select({
      stationId: customersTable.stationId,
      newCustomers: sql<number>`COUNT(*)`,
    }).from(customersTable)
      .groupBy(customersTable.stationId)
      .orderBy(customersTable.stationId);

    const stDataMap = new Map<number, Map<string, { period: string; totalSales: number; totalPointsIssued: number; totalPointsGiven: number; totalPointsRedeemed: number; newCustomers: number }>>();
    for (const r of stTxn) {
      const key = normPeriod(r.period);
      if (!stDataMap.has(r.stationId)) stDataMap.set(r.stationId, new Map());
      stDataMap.get(r.stationId)!.set(key, {
        period: key,
        totalSales: Number(r.totalSales),
        totalPointsIssued: calculateNetPoints(Number(r.totalPointsEarned), Number(r.allPointsRedeemed)),
        totalPointsGiven: truncatePoints(Number(r.totalPointsEarned)),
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
      if (existing) {
        existing.totalPointsIssued = truncatePoints(existing.totalPointsIssued + delta);
        if (delta > 0) existing.totalPointsGiven = truncatePoints(existing.totalPointsGiven + delta);
      } else {
        stDataMap.get(adjustmentStationId)!.set(period, { period, totalSales: 0, totalPointsIssued: truncatePoints(delta), totalPointsGiven: Math.max(0, truncatePoints(delta)), totalPointsRedeemed: 0, newCustomers: 0 });
      }
    }
    for (const [stationPeriod, pointsGiven] of pointsGivenByStationPeriod) {
      const separatorIndex = stationPeriod.indexOf(":");
      const importStationId = Number(stationPeriod.slice(0, separatorIndex));
      const period = stationPeriod.slice(separatorIndex + 1);
      if (!stDataMap.has(importStationId)) stDataMap.set(importStationId, new Map());
      const existing = stDataMap.get(importStationId)!.get(period);
      if (existing) {
        // Positive admin adjustments were already included above; add imports only.
        const positiveAdjustment = manualByStationPeriod.get(stationPeriod) ?? 0;
        const importedPoints = Math.max(0, pointsGiven - Math.max(0, positiveAdjustment));
        existing.totalPointsGiven = truncatePoints(existing.totalPointsGiven + importedPoints);
      } else {
        stDataMap.get(importStationId)!.set(period, { period, totalSales: 0, totalPointsIssued: 0, totalPointsGiven: truncatePoints(pointsGiven), totalPointsRedeemed: 0, newCustomers: 0 });
      }
    }
    for (const r of stCust) {
      if (!stDataMap.has(r.stationId)) stDataMap.set(r.stationId, new Map());
      const stationData = stDataMap.get(r.stationId)!;
      const key = stationData.keys().next().value ?? analyticsPeriodKey(fromDate, gran);
      const existing = stationData.get(key);
      if (existing) existing.newCustomers = Number(r.newCustomers);
      else stationData.set(key, { period: key, totalSales: 0, totalPointsIssued: 0, totalPointsGiven: 0, totalPointsRedeemed: 0, newCustomers: Number(r.newCustomers) });
    }

    stationSeries = stationList.map(st => ({
      stationId: st.id,
      stationName: st.name,
      lifetimePointsIssued: truncatePoints(lifetimePointsByStation.get(st.id) ?? 0),
      lifetimePointsRedeemed: truncatePoints(lifetimePointsRedeemedByStation.get(st.id) ?? 0),
      pointsPrice: pointsPriceByStation.get(st.id) ?? 0,
      data: [...(stDataMap.get(st.id)?.values() ?? [])].sort((a, b) => a.period.localeCompare(b.period)),
    }));
  }

  return res.json({
    summary: {
      totalSales: Number(txnSum?.totalSales ?? 0),
      totalPointsIssued: calculateNetPoints(
        Number(txnSum?.totalPointsEarned ?? 0),
        Number(txnSum?.allPointsRedeemed ?? 0),
        manualAdjustmentTotal,
      ),
      totalPointsEarned: truncatePoints(Number(txnSum?.totalPointsEarned ?? 0)),
      totalPointsRedeemed: Number(txnSum?.totalPointsRedeemed ?? 0),
      newCustomers: Number(custSum?.newCustomers ?? 0),
    },
    series,
    stationList,
    stationSeries,
  });
});

router.get("/admin/analytics/fuel-points-calendar", requireAdminAuth, async (req, res): Promise<void> => {
  const parsedQuery = GetAdminFuelPointsCalendarQueryParams.safeParse(req.query);
  if (!parsedQuery.success) {
    res.status(400).json({ error: "Provide a valid month in YYYY-MM format and an optional stationId" });
    return;
  }

  const { month: monthValue, stationId } = parsedQuery.data;
  const monthMatch = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthValue);
  if (!monthMatch) {
    res.status(400).json({ error: "month must use YYYY-MM format" });
    return;
  }
  const year = Number(monthMatch[1]);
  const monthNumber = Number(monthMatch[2]);
  if (year < 1900 || year > 9998) {
    res.status(400).json({ error: "month year is outside the supported range" });
    return;
  }

  if (stationId !== undefined && (!Number.isInteger(stationId) || stationId <= 0)) {
    res.status(400).json({ error: "stationId must be a positive integer" });
    return;
  }

  const allowedStations = req.admin?.allowedStations ?? [];
  const isScopedAdmin = req.admin?.accountType !== "master" && allowedStations.length > 0;
  if (isScopedAdmin && stationId !== undefined && !allowedStations.includes(stationId)) {
    res.status(403).json({ error: "This admin account cannot access the selected station" });
    return;
  }

  // These reports use the actual Philippines calendar month, not the 1 PM
  // business-day cutoff used by the other Analytics filters.
  const monthStart = new Date(Date.UTC(year, monthNumber - 1, 1) - 8 * 3_600_000);
  const nextMonthStart = new Date(Date.UTC(year, monthNumber, 1) - 8 * 3_600_000);
  const localCalendarDate = sql<string>`to_char(${transactionsTable.createdAt} + interval '8 hours', 'YYYY-MM-DD')`;
  const conditions = [
    gte(transactionsTable.createdAt, monthStart),
    lt(transactionsTable.createdAt, nextMonthStart),
    ...(stationId !== undefined ? [eq(transactionsTable.stationId, stationId)] : []),
    ...(isScopedAdmin ? [inArray(transactionsTable.stationId, allowedStations)] : []),
  ];

  const rows = await db
    .select({
      date: localCalendarDate,
      premiumPointsEarned: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type} = 'earn' AND ${transactionsTable.fuelType} = 'premium' THEN TRUNC(${transactionsTable.pointsEarned}::numeric, 3) ELSE 0 END), 0)`,
      unleadedPointsEarned: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type} = 'earn' AND ${transactionsTable.fuelType} = 'unleaded' THEN TRUNC(${transactionsTable.pointsEarned}::numeric, 3) ELSE 0 END), 0)`,
      dieselPointsEarned: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type} = 'earn' AND ${transactionsTable.fuelType} = 'diesel' THEN TRUNC(${transactionsTable.pointsEarned}::numeric, 3) ELSE 0 END), 0)`,
      pointsRedeemed: sql<number>`COALESCE(SUM(CASE WHEN ${transactionsTable.type} = 'redeem' THEN ABS(TRUNC(${transactionsTable.pointsEarned}::numeric, 3)) ELSE 0 END), 0)`,
    })
    .from(transactionsTable)
    .where(and(...conditions))
    .groupBy(localCalendarDate)
    .orderBy(localCalendarDate);

  const byDate = new Map(rows.map(row => [row.date, row]));
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const monthlyTotals = {
    premiumPointsEarned: 0,
    unleadedPointsEarned: 0,
    dieselPointsEarned: 0,
    pointsRedeemed: 0,
    monthlyTotalPoints: 0,
  };

  const days = Array.from({ length: daysInMonth }, (_, index) => {
    const date = `${monthValue}-${String(index + 1).padStart(2, "0")}`;
    const row = byDate.get(date);
    const premiumPointsEarned = truncatePoints(Number(row?.premiumPointsEarned ?? 0));
    const unleadedPointsEarned = truncatePoints(Number(row?.unleadedPointsEarned ?? 0));
    const dieselPointsEarned = truncatePoints(Number(row?.dieselPointsEarned ?? 0));
    const pointsRedeemed = truncatePoints(Number(row?.pointsRedeemed ?? 0));
    const dailyTotalPoints = truncatePoints(
      premiumPointsEarned + unleadedPointsEarned + dieselPointsEarned,
    );

    monthlyTotals.premiumPointsEarned = truncatePoints(monthlyTotals.premiumPointsEarned + premiumPointsEarned);
    monthlyTotals.unleadedPointsEarned = truncatePoints(monthlyTotals.unleadedPointsEarned + unleadedPointsEarned);
    monthlyTotals.dieselPointsEarned = truncatePoints(monthlyTotals.dieselPointsEarned + dieselPointsEarned);
    monthlyTotals.pointsRedeemed = truncatePoints(monthlyTotals.pointsRedeemed + pointsRedeemed);
    monthlyTotals.monthlyTotalPoints = truncatePoints(
      monthlyTotals.monthlyTotalPoints + dailyTotalPoints,
    );

    return {
      date,
      premiumPointsEarned,
      unleadedPointsEarned,
      dieselPointsEarned,
      pointsRedeemed,
      dailyTotalPoints,
    };
  });

  const responseBody = { month: monthValue, days, monthlyTotals };
  const parsedResponse = GetAdminFuelPointsCalendarResponse.safeParse(responseBody);
  if (!parsedResponse.success) {
    throw new Error("Fuel points calendar response did not match the API schema");
  }
  res.json(responseBody);
});

// ── Mobile-web redemption drill-down ──────────────────────────────────────────
// Lists every redemption made through the mobile-web SMS-verified flow.
// Filters: business-date range (1 PM PH cutoff via businessDateRange) and
// station multi-select (?stationIds=1,2,3 — omit for all stations).
// Only source='mobile_otp' rows (plus legacy NULL-source redeems, which all
// came from the mobile OTP flow before tagging was introduced).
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
      // mobile-web OTP redemptions only (legacy rows predate the source tag)
      or(eq(transactionsTable.source, "mobile_otp"), sql`${transactionsTable.source} IS NULL`),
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
      .orderBy(desc(transactionsTable.createdAt))
      .limit(1000);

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

router.get("/admin/dashboard", requireAdminAuth, async (req, res) => {
  // "Today" = current PH business day (starts at 13:00 PST yesterday)
  const todayStart = currentBusinessDayStart();

  const [totalStationsRow] = await db.select({ count: sql<number>`count(*)::int` }).from(stationsTable);
  const [totalCustomersRow] = await db.select({ count: sql<number>`count(*)::int` }).from(customersTable);
  const [txTodayRow] = await db.select({ count: sql<number>`count(*)::int` }).from(transactionsTable).where(gte(transactionsTable.createdAt, todayStart));
  let pendingEarnApprovals = 0;
  if (req.admin?.accountType === "master") {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(earnApprovalsTable)
      .where(eq(earnApprovalsTable.status, "pending"));
    pendingEarnApprovals = row?.count ?? 0;
  } else if (req.admin?.allowedStations.length) {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(earnApprovalsTable)
      .where(and(
        eq(earnApprovalsTable.status, "pending"),
        inArray(earnApprovalsTable.stationId, req.admin.allowedStations),
      ));
    pendingEarnApprovals = row?.count ?? 0;
  }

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
      staffName: staffTable.fullName,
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
    totalPointsIssued,
    totalPointsRedeemed,
    pendingEarnApprovals,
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

// ── Paginated transaction search ─────────────────────────────────────────────
router.get("/admin/transactions/search", requireAdminAuth, async (req, res): Promise<void> => {
  const parsedQuery = ListAdminTransactionsQueryParams.safeParse(req.query);
  if (!parsedQuery.success) {
    res.status(400).json({ error: "Invalid transaction search filters" });
    return;
  }

  const { stationId, dates: datesParam, calendarDate, type, limit, offset } = parsedQuery.data;
  const requestedDates = datesParam?.trim()
    ? [...new Set(datesParam.split(",").map(date => date.trim()))].sort()
    : [];
  const validDate = (date: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const parsed = new Date(`${date}T00:00:00.000Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
  };
  if (
    requestedDates.length > 366 ||
    requestedDates.some(date => !validDate(date))
  ) {
    res.status(400).json({ error: "Choose up to 366 valid business dates" });
    return;
  }
  if (calendarDate && requestedDates.length > 0) {
    res.status(400).json({ error: "Use either calendarDate or dates, not both" });
    return;
  }
  if (calendarDate && !validDate(calendarDate)) {
    res.status(400).json({ error: "Choose a valid Philippines calendar date" });
    return;
  }

  const allowedStations = req.admin?.allowedStations ?? [];
  const conditions = [];
  if (calendarDate) {
    const dayStart = new Date(`${calendarDate}T00:00:00+08:00`);
    const nextDayStart = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
    conditions.push(
      gte(transactionsTable.createdAt, dayStart),
      lt(transactionsTable.createdAt, nextDayStart),
    );
  }
  if (requestedDates.length > 0) {
    const dateIntervals = requestedDates.map(date => businessDayBounds(date));
    const mergedIntervals: { start: Date; end: Date }[] = [];
    for (const interval of dateIntervals) {
      const previous = mergedIntervals[mergedIntervals.length - 1];
      if (previous && previous.end.getTime() + 1 === interval.start.getTime()) {
        previous.end = interval.end;
      } else {
        mergedIntervals.push({ ...interval });
      }
    }
    const dateConditions = mergedIntervals.map(({ start, end }) =>
      and(gte(transactionsTable.createdAt, start), lte(transactionsTable.createdAt, end))
    );
    conditions.push(or(...dateConditions)!);
  }
  if (stationId !== undefined) conditions.push(eq(transactionsTable.stationId, stationId));
  if (type !== undefined) conditions.push(eq(transactionsTable.type, type));
  const where = and(...conditions);
  const transactionOrder = calendarDate
    ? [desc(sql`ABS(${transactionsTable.pointsEarned})`), desc(transactionsTable.createdAt)]
    : [desc(transactionsTable.createdAt)];

  const [rows, countRows] = await Promise.all([
    db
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
        staffName: staffTable.fullName,
        customerName: customersTable.fullName,
        customerPhone: customersTable.phone,
        customerTotalPoints: customersTable.points,
      })
      .from(transactionsTable)
      .leftJoin(stationsTable, eq(transactionsTable.stationId, stationsTable.id))
      .leftJoin(staffTable, eq(transactionsTable.staffId, staffTable.id))
      .leftJoin(customersTable, eq(transactionsTable.customerId, customersTable.id))
      .where(where)
      .orderBy(...transactionOrder)
      .limit(limit)
      .offset(offset),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(transactionsTable)
      .where(where),
  ]);

  res.json(ListAdminTransactionsResponse.parse({
    transactions: rows,
    total: Number(countRows[0]?.total ?? 0),
  }));
});

// ── Filterable transaction feed (legacy dashboard data helper) ────────────────
// GET /admin/transactions?stationId=&dateFrom=YYYY-MM-DD&dateTo=YYYY-MM-DD&limit=50
router.get("/admin/transactions", requireAdminAuth, async (req, res) => {
  const { stationId: stationIdStr, dateFrom, dateTo, limit: limitStr } = req.query as {
    stationId?: string;
    dateFrom?: string;
    dateTo?: string;
    limit?: string;
  };

  const stationId = stationIdStr ? parseInt(stationIdStr) : null;
  const limit = Math.min(parseInt(limitStr ?? "50") || 50, 200);

  const conditions: ReturnType<typeof eq>[] = [];
  if (stationId && !isNaN(stationId)) conditions.push(eq(transactionsTable.stationId, stationId));
  const allowedStations = req.admin?.allowedStations ?? [];
  if (req.admin?.accountType !== "master" && allowedStations.length > 0) {
    conditions.push(inArray(transactionsTable.stationId, allowedStations));
  }
  // Date strings are treated as PH business-day calendar dates, not midnight UTC.
  if (dateFrom) {
    conditions.push(gte(transactionsTable.createdAt, businessDayBounds(dateFrom).start) as any);
  }
  if (dateTo) {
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
      staffName: staffTable.fullName,
      customerName: customersTable.fullName,
      customerPhone: customersTable.phone,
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

// ── Audited historical transaction correction ────────────────────────────────
router.patch("/admin/transactions/:id", requireAdminAuth, async (req, res): Promise<void> => {
  const parsedParams = CorrectAdminTransactionParams.safeParse(req.params);
  if (!parsedParams.success) {
    res.status(400).json({ error: "A valid transaction ID is required" });
    return;
  }
  const parsedBody = CorrectAdminTransactionBody.safeParse(req.body);
  if (!parsedBody.success) {
    res.status(400).json({ error: parsedBody.error.message });
    return;
  }

  const { id: transactionId } = parsedParams.data;
  const { stationId, fuelType, amount } = parsedBody.data;
  const normalizedPoints = truncatePoints(parsedBody.data.pointsEarned);
  const requestedDate = typeof req.body?.transactionDate === "string"
    ? req.body.transactionDate
    : parsedBody.data.transactionDate.toISOString().slice(0, 10);
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(requestedDate);
  if (!dateMatch) {
    res.status(400).json({ error: "Transaction date must use YYYY-MM-DD" });
    return;
  }
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const dateCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 1900 ||
    dateCheck.getUTCFullYear() !== year ||
    dateCheck.getUTCMonth() !== month - 1 ||
    dateCheck.getUTCDate() !== day
  ) {
    res.status(400).json({ error: "Transaction date is not a valid calendar date" });
    return;
  }
  // Analytics calendar dates are Philippines calendar dates; store edits at noon
  // in that timezone so timezone conversions cannot move them to an adjacent day.
  const correctedDate = new Date(`${requestedDate}T12:00:00+08:00`);
  if (!Number.isFinite(correctedDate.getTime())) {
    res.status(400).json({ error: "Transaction date is invalid" });
    return;
  }
  if (!Number.isFinite(normalizedPoints)) {
    res.status(400).json({ error: "Points must be finite after three-decimal truncation" });
    return;
  }

  const allowedStations = req.admin?.allowedStations ?? [];
  const isScopedAdmin = req.admin?.accountType !== "master" && allowedStations.length > 0;
  if (isScopedAdmin && !allowedStations.includes(stationId)) {
    res.status(403).json({ error: "This admin account cannot access the destination station" });
    return;
  }

  try {
    const result = await db.transaction(async (tx) => {
      // Lock the ledger row first, matching the delete flow's lock order so a
      // simultaneous correction and deletion cannot apply a stale point delta.
      const [transactionRow] = await tx
        .select()
        .from(transactionsTable)
        .where(eq(transactionsTable.id, transactionId))
        .for("update")
        .limit(1);

      if (!transactionRow) return { kind: "not_found" as const };
      if (
        isScopedAdmin &&
        (!allowedStations.includes(transactionRow.stationId) ||
          !allowedStations.includes(stationId))
      ) {
        return { kind: "forbidden" as const };
      }

      const [destinationStation] = await tx
        .select({ id: stationsTable.id })
        .from(stationsTable)
        .where(eq(stationsTable.id, stationId))
        .limit(1);
      if (!destinationStation) return { kind: "station_not_found" as const };

      if (transactionRow.type === "earn") {
        if ((amount !== null && amount < 0) || normalizedPoints < 0) {
          return { kind: "invalid_earn" as const };
        }
      } else if (normalizedPoints > 0) {
        return { kind: "invalid_redeem" as const };
      }
      const correctedFuelType = transactionRow.type === "earn" ? fuelType : transactionRow.fuelType;
      const correctedAmount = transactionRow.type === "earn" ? amount : transactionRow.amount;

      const [customer] = await tx
        .select({
          id: customersTable.id,
          fullName: customersTable.fullName,
          points: customersTable.points,
        })
        .from(customersTable)
        .where(eq(customersTable.id, transactionRow.customerId))
        .for("update")
        .limit(1);
      if (!customer) return { kind: "customer_not_found" as const };

      const oldPoints = truncatePoints(Number(transactionRow.pointsEarned));
      const pointsAdjustment =
        (Math.trunc(normalizedPoints * 1000) - Math.trunc(oldPoints * 1000)) / 1000;
      const [updatedCustomer] = await tx
        .update(customersTable)
        .set({
          points: sql`trunc((${customersTable.points} + ${pointsAdjustment})::numeric, 3)::real`,
          lastUpdatedDate: new Date(),
        })
        .where(eq(customersTable.id, customer.id))
        .returning({ points: customersTable.points });
      if (!updatedCustomer) throw new Error("Customer point balance could not be updated");

      const [correctedTransaction] = await tx
        .update(transactionsTable)
        .set({
          stationId,
          createdAt: correctedDate,
          fuelType: correctedFuelType,
          amount: correctedAmount,
          pointsEarned: normalizedPoints,
        })
        .where(eq(transactionsTable.id, transactionRow.id))
        .returning();
      if (!correctedTransaction) throw new Error("Transaction could not be updated");

      await tx.insert(auditLogTable).values({
        accountId: req.admin!.adminId,
        accountUsername: req.admin!.username,
        action: "correct_transaction",
        entityType: "transaction",
        entityIds: JSON.stringify([transactionRow.id]),
        details: JSON.stringify({
          customerId: customer.id,
          customerName: customer.fullName,
          before: {
            stationId: transactionRow.stationId,
            fuelType: transactionRow.fuelType,
            amount: transactionRow.amount,
            pointsEarned: transactionRow.pointsEarned,
            createdAt: transactionRow.createdAt,
            balanceAfter: transactionRow.balanceAfter,
          },
          after: {
            stationId: correctedTransaction.stationId,
            fuelType: correctedTransaction.fuelType,
            amount: correctedTransaction.amount,
            pointsEarned: correctedTransaction.pointsEarned,
            createdAt: correctedTransaction.createdAt,
            balanceAfter: correctedTransaction.balanceAfter,
          },
          pointsAdjustment,
          previousBalance: customer.points,
          newBalance: updatedCustomer.points,
        }),
      });

      return {
        kind: "corrected" as const,
        customerId: customer.id,
        pointsAdjustment,
        newBalance: updatedCustomer.points,
      };
    });

    if (result.kind === "not_found") {
      res.status(404).json({ error: "Transaction not found" });
      return;
    }
    if (result.kind === "forbidden") {
      res.status(403).json({ error: "This admin account cannot access the transaction's current or destination station" });
      return;
    }
    if (result.kind === "station_not_found") {
      res.status(404).json({ error: "Destination station not found" });
      return;
    }
    if (result.kind === "customer_not_found") {
      res.status(409).json({ error: "The transaction's customer no longer exists" });
      return;
    }
    if (result.kind === "invalid_earn") {
      res.status(400).json({ error: "Earn transaction amount and points cannot be negative" });
      return;
    }
    if (result.kind === "invalid_redeem") {
      res.status(400).json({ error: "Redemption points cannot be positive" });
      return;
    }

    res.json({
      transactionId,
      customerId: result.customerId,
      pointsAdjustment: result.pointsAdjustment,
      newBalance: result.newBalance,
    });
  } catch (error) {
    logger.error({ err: error, transactionId }, "Failed to correct transaction");
    res.status(500).json({ error: "Transaction could not be corrected. No changes were made." });
  }
});

// ── Authenticated customer transaction history ──────────────────────────────
router.get("/admin/customers/:customerId/transactions", requireAdminAuth, async (req, res) => {
  const customerId = Number(req.params.customerId);
  if (!Number.isInteger(customerId) || customerId <= 0) {
    return res.status(400).json({ error: "Invalid customerId" });
  }

  const conditions = [eq(transactionsTable.customerId, customerId)];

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
      staffName: staffTable.fullName,
    })
    .from(transactionsTable)
    .leftJoin(staffTable, eq(transactionsTable.staffId, staffTable.id))
    .leftJoin(stationsTable, eq(transactionsTable.stationId, stationsTable.id))
    .where(and(...conditions))
    .orderBy(desc(transactionsTable.createdAt));

  return res.json(rows);
});

// ── Master-only transaction reversal (dashboard Live Feed) ──────────────────
// Deletes one ledger row and applies its exact inverse to the customer's current
// points. Historical balanceAfter values are intentionally left untouched.
router.delete("/admin/transactions/:id", requireAdminAuth, async (req, res) => {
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
        .for("update")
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
        .where(and(
          eq(transactionsTable.stationId, station.id),
          gte(transactionsTable.createdAt, todayStart),
        ));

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
    .set({ points: newPoints, lastUpdatedDate: new Date() })
    .where(eq(customersTable.id, id))
    .returning();

  let actorUsername = "master";
  let actorId: number | null = null;
  const auth = req.headers.authorization;
  if (auth?.startsWith("Bearer ")) {
    const payload = verifyAdminToken(auth.slice(7));
    if (payload) { actorUsername = payload.username; actorId = payload.adminId; }
  }
  await db.insert(auditLogTable).values({
    accountId: actorId,
    accountUsername: actorUsername,
    action: "adjust_customer_points",
    entityType: "customer",
    entityIds: JSON.stringify([id]),
    details: JSON.stringify({ stationId: rows[0].stationId, delta }),
  });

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

// ── HQ admin password gate ──────────────────────────────────────────────
router.post("/admin/verify-password", requireAdminAuth, async (req, res) => {
  const parsed = AdminVerifyPasswordBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request body" });
  return res.json({ valid: await verifyAdminAccountPassword(req.admin!.adminId, parsed.data.password) });
});

// ── Batch delete customers (soft-delete → deleted_customers archive) ────────
router.post("/admin/customers/batch-delete", requireAdminAuth, async (req, res) => {
  const parsed = AdminBatchDeleteCustomersBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request body" });
  const { ids, password } = parsed.data;
  if (!await verifyAdminAccountPassword(req.admin!.adminId, password)) return res.status(401).json({ error: "Invalid admin password" });
  if (ids.length === 0) return res.json({ deleted: 0 });

  // Identify who is performing the deletion (optional JWT — doesn't block the request).
  let actorUsername = "master";
  let actorId: number | null = null;
  const auth = req.headers.authorization;
  if (auth?.startsWith("Bearer ")) {
    const payload = verifyAdminToken(auth.slice(7));
    if (payload) { actorUsername = payload.username; actorId = payload.adminId; }
  }

  // 1. Fetch customer rows before removal so they can be archived.
  const toDelete = await db.select().from(customersTable).where(inArray(customersTable.id, ids));

  // 2. Build station-name map for context in the archive row.
  const uniqueStationIds = [...new Set(toDelete.map(c => c.stationId))];
  const stationRows = uniqueStationIds.length
    ? await db.select({ id: stationsTable.id, name: stationsTable.name })
        .from(stationsTable).where(inArray(stationsTable.id, uniqueStationIds))
    : [];
  const stationMap = new Map(stationRows.map(s => [s.id, s.name]));

  // 3. Archive each customer into deleted_customers (soft-delete store).
  if (toDelete.length > 0) {
    await db.insert(deletedCustomersTable).values(
      toDelete.map(c => ({
        originalId:         c.id,
        stationId:          c.stationId,
        stationName:        stationMap.get(c.stationId) ?? "",
        fullName:           c.fullName,
        phone:              c.phone,
        points:             c.points,
        qrCode:             c.qrCode,
        originalCreatedAt:  c.createdAt,
        deletedBy:          actorUsername,
        deletedByAccountId: actorId,
      })),
    );
  }

  // 4. Write an audit entry so admins can review the deletion later.
  await db.insert(auditLogTable).values({
    accountId:       actorId,
    accountUsername: actorUsername,
    action:          "delete_customers",
    entityType:      "customer",
    entityIds:       JSON.stringify(ids),
    details:         JSON.stringify({
      count: toDelete.length,
      names: toDelete.map(c => c.fullName),
    }),
  });

  // 5. Hard-delete — transactions first (no CASCADE on FK), then customers.
  await db.delete(transactionsTable).where(inArray(transactionsTable.customerId, ids));
  const deletedRows = await db
    .delete(customersTable)
    .where(inArray(customersTable.id, ids))
    .returning({ id: customersTable.id });

  return res.json({ deleted: deletedRows.length });
});

// ── Batch add/minus points ──────────────────────────────────────────────
router.post("/admin/customers/batch-points", requireAdminAuth, async (req, res) => {
  const parsed = AdminBatchAdjustPointsBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request body" });
  const { ids, delta, password } = parsed.data;
  if (!await verifyAdminAccountPassword(req.admin!.adminId, password)) return res.status(401).json({ error: "Invalid admin password" });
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
router.post("/admin/customers/import", requireAdminAuth, async (req, res) => {
  const parsed = AdminImportCustomersBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request body" });
  const { stationId, rows, password } = parsed.data;
  if (!await verifyAdminAccountPassword(req.admin!.adminId, password)) return res.status(401).json({ error: "Invalid admin password" });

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
  let importedPointsTotal = 0;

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
      importedPointsTotal += points;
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
        importedPointsTotal += points;
        imported++;
      } catch (err) {
        errors.push(`Row ${rowNum}: failed to insert (${(err as Error).message})`);
        skipped++;
      }
    }
  }

  if (importedPointsTotal > 0) {
    await db.insert(auditLogTable).values({
      accountId: req.admin!.adminId,
      accountUsername: req.admin!.username,
      action: "import_customer_points",
      entityType: "station",
      entityIds: JSON.stringify([stationId]),
      details: JSON.stringify({ stationId, pointsAdded: importedPointsTotal, imported, updated }),
    });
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
  const search = parsed.data.search?.trim();

  const conditions = [
    ...(stationId !== undefined ? [eq(customerNameEditsTable.stationId, stationId)] : []),
    ...(req.admin?.accountType !== "master" && allowedStations.length > 0
      ? [inArray(customerNameEditsTable.stationId, allowedStations)]
      : []),
    ...(search
      ? [or(
          ilike(customerNameEditsTable.previousName, `%${search}%`),
          ilike(customerNameEditsTable.newName, `%${search}%`),
          sql`${customerNameEditsTable.customerId}::text ILIKE ${`%${search}%`}`,
          exists(
            db
              .select({ id: customersTable.id })
              .from(customersTable)
              .where(and(
                eq(customersTable.id, customerNameEditsTable.customerId),
                ilike(customersTable.phone, `%${search}%`),
              )),
          ),
        )!]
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
