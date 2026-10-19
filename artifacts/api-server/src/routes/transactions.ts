//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Router } from "express";
import { eq, desc, and, gte, lte, sql } from "drizzle-orm";
import { db, customersTable, earnApprovalsTable, transactionsTable, staffTable, pointRatesTable, stationsTable } from "@workspace/db";
import { EarnPointsBody, RequestEarnAttachmentUploadTicketBody, RedeemPointsBody } from "@workspace/api-zod";
import { requireStation } from "../middleware/requireStation";
import { sendPushNotification } from "../lib/fcm";
import { truncatePoints } from "../lib/points";
import { createPostMediaUploadTicket, isAppStorageMediaKey } from "../lib/app-storage";
import {
  addedEarnStationMessageDetails,
  buildStationMessageNotification,
  pendingEarnStationMessageDetails,
  type StationMessageEarnDetails,
} from "../lib/station-message-notification";

const router = Router();
const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;
const MAX_EARN_NOTE_IMAGE_BYTES = 10 * 1024 * 1024;
const EARN_NOTE_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

async function calcPoints(fuelType: string, amount: number): Promise<number> {
  // Use live rates from DB; fall back to defaults if not seeded yet
  const rates = await db.select().from(pointRatesTable);
  const rateMap: Record<string, number> = { unleaded: 1, diesel: 1, premium: 2 };
  for (const r of rates) {
    rateMap[r.fuelType] = r.multiplier;
  }
  const multiplier = rateMap[fuelType] ?? 1;
  return truncatePoints(amount * multiplier);
}

async function notifyStationMessage(
  stationId: number,
  customerId: number,
  message: string,
  imageMediaKey: string,
  earnDetails: StationMessageEarnDetails,
): Promise<void> {
  if (!message && !imageMediaKey) return;
  const [stationRow] = await db
    .select({ name: stationsTable.name })
    .from(stationsTable)
    .where(eq(stationsTable.id, stationId))
    .limit(1);
  const stationName = stationRow?.name ?? `Station #${stationId}`;
  const notification = buildStationMessageNotification(
    stationId,
    stationName,
    customerId,
    message,
    imageMediaKey,
    earnDetails,
  );
  if (!notification) return;
  void sendPushNotification(notification.title, notification.body, notification.data).catch(() => {});
}

async function notifyApprovalNeeded(
  approval: { id: number; matchedTransactionId: number | null; matchedApprovalId: number | null; pointsEarned: number },
  customer: { id: number; fullName: string; points: number },
  stationId: number,
): Promise<void> {
  const [stationRow] = await db
    .select({ name: stationsTable.name })
    .from(stationsTable)
    .where(eq(stationsTable.id, stationId))
    .limit(1);
  const stationName = stationRow?.name ?? `Station #${stationId}`;
  const title = "Earn approval needed";
  const body = `Possible duplicate: ${customer.fullName} has ${approval.pointsEarned} points held at ${stationName}. Tap to review.`;
  await sendPushNotification(title, body, {
    type: "approval_needed",
    approvalId: String(approval.id),
    stationId: String(stationId),
    stationName,
    customerId: String(customer.id),
    customerName: customer.fullName,
    pointsAdded: String(approval.pointsEarned),
    currentPoints: String(customer.points),
    pointsState: "pending",
    ...(approval.matchedTransactionId != null
      ? { matchedTransactionId: String(approval.matchedTransactionId) }
      : {}),
    ...(approval.matchedApprovalId != null
      ? { matchedApprovalId: String(approval.matchedApprovalId) }
      : {}),
  });
}

// requireStation verifies the JWT and attaches req.verifiedStation.
// The stationId for the transaction is taken ONLY from the verified token —
// never from the request body — so a station cannot assign points to another branch.
router.post("/customers/:customerId/earn/attachment-upload-ticket", requireStation, async (req, res) => {
  const customerId = parseInt(String(req.params.customerId), 10);
  if (!Number.isSafeInteger(customerId) || customerId <= 0) {
    return res.status(400).json({ error: "Invalid customerId" });
  }
  const parsed = RequestEarnAttachmentUploadTicketBody.safeParse(req.body);
  if (!parsed.success || !EARN_NOTE_IMAGE_TYPES.has(parsed.data.contentType) ||
      parsed.data.size > MAX_EARN_NOTE_IMAGE_BYTES) {
    return res.status(400).json({ error: "Choose a JPG, PNG, or WEBP image up to 10 MB." });
  }
  try {
    return res.status(201).json(await createPostMediaUploadTicket());
  } catch {
    return res.status(503).json({ error: "Image storage is unavailable. Try again shortly." });
  }
});

router.post("/customers/:customerId/earn", requireStation, async (req, res) => {
  const customerId = parseInt(String(req.params.customerId), 10);
  if (isNaN(customerId)) return res.status(400).json({ error: "Invalid customerId" });

  const parsed = EarnPointsBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request body" });

  // stationId comes from the verified JWT — ignore any stationId in the body
  const stationId = req.verifiedStation!.stationId;
  const { staffId, fuelType, amount } = parsed.data;
  const message = parsed.data.message?.trim() ?? "";
  const imageMediaKey = parsed.data.imageMediaKey?.trim() ?? "";
  if (message.length > 1000 || (imageMediaKey && !isAppStorageMediaKey(imageMediaKey))) {
    return res.status(400).json({ error: "Invalid message or image attachment." });
  }

  // Offline retries must return the original transaction or pending approval.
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
        pendingApproval: false,
        approvalId: null,
        pointsPending: null,
        deduplicated: true,
      });
    }

    const [existingApproval] = await db
      .select()
      .from(earnApprovalsTable)
      .where(eq(earnApprovalsTable.idempotencyKey, idempotencyKey))
      .limit(1);
    if (existingApproval) {
      if (existingApproval.status === "rejected") {
        return res.status(409).json({ error: "This earn request was rejected and cannot be retried with the same key" });
      }
      if (existingApproval.status === "pending") {
        const [customer] = await db
          .select({ points: customersTable.points })
          .from(customersTable)
          .where(eq(customersTable.id, customerId))
          .limit(1);
        return res.json({
          transaction: null,
          newBalance: customer?.points ?? 0,
          pendingApproval: true,
          approvalId: existingApproval.id,
          pointsPending: existingApproval.pointsEarned,
          deduplicated: true,
        });
      }
      if (existingApproval.transactionId) {
        const [transaction] = await db
          .select()
          .from(transactionsTable)
          .where(eq(transactionsTable.id, existingApproval.transactionId))
          .limit(1);
        const [cust] = await db.select().from(customersTable).where(eq(customersTable.id, customerId)).limit(1);
        const [staffRow] = await db.select({ fullName: staffTable.fullName }).from(staffTable).where(eq(staffTable.id, staffId)).limit(1);
        return res.json({
          transaction: transaction ? {
            ...transaction,
            customerName: cust?.fullName ?? null,
            customerPhone: cust?.phone ?? null,
            customerQrCode: cust?.qrCode ?? null,
            staffName: staffRow?.fullName ?? null,
          } : null,
          newBalance: transaction?.balanceAfter ?? cust?.points ?? 0,
          pendingApproval: false,
          approvalId: existingApproval.id,
          pointsPending: null,
          deduplicated: true,
        });
      }
    }
  }

  const pointsEarned = await calcPoints(fuelType, amount);
  const submittedAt = new Date();
  const duplicateCutoff = new Date(submittedAt.getTime() - DUPLICATE_WINDOW_MS);
  const earned = await db.transaction(async (tx) => {
    // Serialize earns for a customer before checking recent activity, so two
    // simultaneous matching requests cannot both bypass the approval queue.
    const [customer] = await tx
      .select()
      .from(customersTable)
      .where(eq(customersTable.id, customerId))
      .for("update")
      .limit(1);
    if (!customer) return { kind: "not_found" as const };

    const matchConditions = [
      eq(transactionsTable.customerId, customerId),
      eq(transactionsTable.stationId, stationId),
      eq(transactionsTable.staffId, staffId),
      eq(transactionsTable.type, "earn"),
      eq(transactionsTable.fuelType, fuelType),
      eq(transactionsTable.amount, amount),
      gte(transactionsTable.createdAt, duplicateCutoff),
    ];
    const [matchedTransaction] = await tx
      .select({ id: transactionsTable.id })
      .from(transactionsTable)
      .where(and(...matchConditions))
      .orderBy(desc(transactionsTable.createdAt))
      .limit(1);

    const [matchedApproval] = matchedTransaction ? [] : await tx
      .select({ id: earnApprovalsTable.id })
      .from(earnApprovalsTable)
      .where(and(
        eq(earnApprovalsTable.customerId, customerId),
        eq(earnApprovalsTable.stationId, stationId),
        eq(earnApprovalsTable.staffId, staffId),
        eq(earnApprovalsTable.fuelType, fuelType),
        eq(earnApprovalsTable.amount, amount),
        eq(earnApprovalsTable.status, "pending"),
        gte(earnApprovalsTable.createdAt, duplicateCutoff),
      ))
      .orderBy(desc(earnApprovalsTable.createdAt))
      .limit(1);

    if (matchedTransaction || matchedApproval) {
      const [approval] = await tx.insert(earnApprovalsTable).values({
        stationId,
        customerId,
        staffId,
        fuelType,
        amount,
        pointsEarned,
        idempotencyKey,
        matchedTransactionId: matchedTransaction?.id ?? null,
        matchedApprovalId: matchedApproval?.id ?? null,
        createdAt: submittedAt,
      }).returning();
      return {
        kind: "pending" as const,
        customer,
        approval,
      };
    }

    const [updatedCustomer] = await tx
      .update(customersTable)
      .set({
        points: sql`trunc((${customersTable.points} + ${pointsEarned})::numeric, 3)::real`,
        lastUpdatedDate: submittedAt,
      })
      .where(eq(customersTable.id, customerId))
      .returning();
    if (!updatedCustomer) return { kind: "not_found" as const };

    const [transaction] = await tx.insert(transactionsTable).values({
      stationId,
      customerId,
      staffId,
      type: "earn",
      fuelType,
      amount,
      pointsEarned,
      balanceAfter: updatedCustomer.points,
      idempotencyKey,
    }).returning();

    return { kind: "earned" as const, customer: updatedCustomer, transaction };
  });

  if (earned.kind === "not_found") return res.status(404).json({ error: "Customer not found" });

  if (earned.kind === "pending") {
    void notifyApprovalNeeded(earned.approval, earned.customer, stationId).catch(() => {});
    if (message || imageMediaKey) {
      const [staffRow] = await db
        .select({ fullName: staffTable.fullName })
        .from(staffTable)
        .where(eq(staffTable.id, staffId))
        .limit(1);
      void notifyStationMessage(stationId, customerId, message, imageMediaKey, {
        ...pendingEarnStationMessageDetails(
          earned.customer,
          earned.approval,
          staffRow?.fullName ?? null,
        ),
      }).catch(() => {});
    }
    return res.json({
      transaction: null,
      newBalance: earned.customer.points,
      pendingApproval: true,
      approvalId: earned.approval.id,
      pointsPending: pointsEarned,
    });
  }

  const { customer, transaction } = earned;
  const staffRow = await db.select({ fullName: staffTable.fullName }).from(staffTable).where(eq(staffTable.id, staffId)).limit(1);
  void notifyStationMessage(stationId, customerId, message, imageMediaKey, {
    ...addedEarnStationMessageDetails(
      customer,
      transaction,
      staffRow[0]?.fullName ?? null,
    ),
  }).catch(() => {});

  return res.json({
    transaction: {
      ...transaction,
      customerName: customer.fullName,
      customerPhone: customer.phone,
      customerQrCode: customer.qrCode,
      staffName: staffRow[0]?.fullName ?? null,
    },
    newBalance: customer.points,
    pendingApproval: false,
    approvalId: null,
    pointsPending: null,
  });
});

router.post("/customers/:customerId/redeem", requireStation, async (req, res) => {
  const customerId = parseInt(String(req.params.customerId), 10);
  if (isNaN(customerId)) return res.status(400).json({ error: "Invalid customerId" });

  const parsed = RedeemPointsBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request body" });

  // stationId comes from the verified JWT — ignore any stationId in the body
  const stationId = req.verifiedStation!.stationId;
  const { staffId } = parsed.data;
  const pointsToRedeem = truncatePoints(parsed.data.pointsToRedeem);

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
        points: sql`trunc((${customersTable.points} - ${pointsToRedeem})::numeric, 3)::real`,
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
      balanceAfter: truncatePoints(customer.points),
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
