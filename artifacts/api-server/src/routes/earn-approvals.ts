import { Router } from "express";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import {
  db,
  customersTable,
  earnApprovalsTable,
  staffTable,
  stationsTable,
  transactionsTable,
} from "@workspace/db";
import {
  ApproveAdminEarnApprovalParams,
  ListAdminEarnApprovalsQueryParams,
  RejectAdminEarnApprovalParams,
} from "@workspace/api-zod";
import { requireAdminAuth } from "../middleware/adminAuth";
import { truncatePoints } from "../lib/points";

const router = Router();
const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;

function canAccessStation(admin: NonNullable<Express.Request["admin"]>, stationId: number) {
  return admin.accountType === "master" || admin.allowedStations.includes(stationId);
}

function approvalScope(admin: NonNullable<Express.Request["admin"]>) {
  if (admin.accountType === "master") return undefined;
  if (admin.allowedStations.length === 0) return null;
  return inArray(earnApprovalsTable.stationId, admin.allowedStations);
}

async function loadApproval(id: number) {
  const [row] = await db
    .select({
      id: earnApprovalsTable.id,
      stationId: earnApprovalsTable.stationId,
      stationName: stationsTable.name,
      customerId: earnApprovalsTable.customerId,
      customerName: customersTable.fullName,
      customerPhone: customersTable.phone,
      staffId: earnApprovalsTable.staffId,
      staffName: staffTable.fullName,
      fuelType: earnApprovalsTable.fuelType,
      amount: earnApprovalsTable.amount,
      pointsEarned: earnApprovalsTable.pointsEarned,
      status: earnApprovalsTable.status,
      createdAt: earnApprovalsTable.createdAt,
      matchedTransactionId: earnApprovalsTable.matchedTransactionId,
      matchedApprovalId: earnApprovalsTable.matchedApprovalId,
      transactionId: earnApprovalsTable.transactionId,
      decidedAt: earnApprovalsTable.decidedAt,
      decidedById: earnApprovalsTable.decidedById,
      decidedByUsername: earnApprovalsTable.decidedByUsername,
      decidedByName: earnApprovalsTable.decidedByName,
      decidedByType: earnApprovalsTable.decidedByType,
    })
    .from(earnApprovalsTable)
    .innerJoin(stationsTable, eq(earnApprovalsTable.stationId, stationsTable.id))
    .innerJoin(customersTable, eq(earnApprovalsTable.customerId, customersTable.id))
    .innerJoin(staffTable, eq(earnApprovalsTable.staffId, staffTable.id))
    .where(eq(earnApprovalsTable.id, id))
    .limit(1);
  return row ?? null;
}

router.get("/admin/earn-approvals", requireAdminAuth, async (req, res) => {
  const parsed = ListAdminEarnApprovalsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid approval filters" });
    return;
  }

  const admin = req.admin!;
  const scope = approvalScope(admin);
  if (scope === null) {
    res.json({ items: [], pendingCount: 0, total: 0 });
    return;
  }

  const filters = scope ? [scope] : [];
  if (parsed.data.status !== "all") {
    filters.push(eq(earnApprovalsTable.status, parsed.data.status));
  }
  const listWhere = filters.length ? and(...filters) : undefined;
  const pendingWhere = scope
    ? and(scope, eq(earnApprovalsTable.status, "pending"))
    : eq(earnApprovalsTable.status, "pending");

  try {
    const [pendingCountRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(earnApprovalsTable)
      .where(pendingWhere);
    const [totalRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(earnApprovalsTable)
      .where(listWhere);
    const items = await db
      .select({
        id: earnApprovalsTable.id,
        stationId: earnApprovalsTable.stationId,
        stationName: stationsTable.name,
        customerId: earnApprovalsTable.customerId,
        customerName: customersTable.fullName,
        customerPhone: customersTable.phone,
        staffId: earnApprovalsTable.staffId,
        staffName: staffTable.fullName,
        fuelType: earnApprovalsTable.fuelType,
        amount: earnApprovalsTable.amount,
        pointsEarned: earnApprovalsTable.pointsEarned,
        status: earnApprovalsTable.status,
        createdAt: earnApprovalsTable.createdAt,
        matchedTransactionId: earnApprovalsTable.matchedTransactionId,
        matchedApprovalId: earnApprovalsTable.matchedApprovalId,
        transactionId: earnApprovalsTable.transactionId,
        decidedAt: earnApprovalsTable.decidedAt,
        decidedById: earnApprovalsTable.decidedById,
        decidedByUsername: earnApprovalsTable.decidedByUsername,
        decidedByName: earnApprovalsTable.decidedByName,
        decidedByType: earnApprovalsTable.decidedByType,
      })
      .from(earnApprovalsTable)
      .innerJoin(stationsTable, eq(earnApprovalsTable.stationId, stationsTable.id))
      .innerJoin(customersTable, eq(earnApprovalsTable.customerId, customersTable.id))
      .innerJoin(staffTable, eq(earnApprovalsTable.staffId, staffTable.id))
      .where(listWhere)
      .orderBy(desc(earnApprovalsTable.createdAt))
      .limit(parsed.data.limit);

    res.json({
      items,
      pendingCount: pendingCountRow?.count ?? 0,
      total: totalRow?.count ?? 0,
    });
  } catch (error) {
    req.log.error({ error }, "Failed to load earn approvals");
    res.status(500).json({ error: "Could not load earn approvals" });
  }
});

router.post("/admin/earn-approvals/:approvalId/approve", requireAdminAuth, async (req, res) => {
  const parsed = ApproveAdminEarnApprovalParams.safeParse({ approvalId: req.params.approvalId });
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid approval ID" });
    return;
  }

  const admin = req.admin!;
  const decidedAt = new Date();

  try {
    const result = await db.transaction(async (tx) => {
      const [approval] = await tx
        .select()
        .from(earnApprovalsTable)
        .where(eq(earnApprovalsTable.id, parsed.data.approvalId))
        .for("update")
        .limit(1);
      if (!approval) return { kind: "not_found" as const };
      if (!canAccessStation(admin, approval.stationId)) return { kind: "forbidden" as const };
      if (approval.status !== "pending") return { kind: "not_pending" as const };

      const [customer] = await tx
        .select()
        .from(customersTable)
        .where(eq(customersTable.id, approval.customerId))
        .for("update")
        .limit(1);
      if (!customer) return { kind: "customer_not_found" as const };

      const pointsEarned = truncatePoints(approval.pointsEarned);
      const [updatedCustomer] = await tx
        .update(customersTable)
        .set({
          points: sql`trunc((${customersTable.points} + ${pointsEarned})::numeric, 3)::real`,
          lastUpdatedDate: decidedAt,
        })
        .where(eq(customersTable.id, customer.id))
        .returning();
      if (!updatedCustomer) throw new Error("Customer point balance could not be updated");

      const [transaction] = await tx
        .insert(transactionsTable)
        .values({
          stationId: approval.stationId,
          customerId: approval.customerId,
          staffId: approval.staffId,
          type: "earn",
          fuelType: approval.fuelType,
          amount: approval.amount,
          pointsEarned,
          balanceAfter: updatedCustomer.points,
          idempotencyKey: approval.idempotencyKey,
        })
        .returning();
      if (!transaction) throw new Error("Approved transaction could not be created");

      const [updatedApproval] = await tx
        .update(earnApprovalsTable)
        .set({
          status: "approved",
          transactionId: transaction.id,
          decidedAt,
          decidedById: admin.adminId,
          decidedByUsername: admin.username,
          decidedByName: admin.fullName || admin.username,
          decidedByType: admin.accountType,
        })
        .where(eq(earnApprovalsTable.id, approval.id))
        .returning();

      return {
        kind: "approved" as const,
        approvalId: updatedApproval.id,
        transaction,
        newBalance: updatedCustomer.points,
        customer,
      };
    });

    if (result.kind === "not_found") {
      res.status(404).json({ error: "Approval request not found" });
      return;
    }
    if (result.kind === "forbidden") {
      res.status(403).json({ error: "This admin account cannot access the request's station" });
      return;
    }
    if (result.kind === "not_pending") {
      res.status(409).json({ error: "This approval request has already been reviewed" });
      return;
    }
    if (result.kind === "customer_not_found") {
      res.status(404).json({ error: "Customer not found" });
      return;
    }

    const [staff] = await db
      .select({ fullName: staffTable.fullName })
      .from(staffTable)
      .where(eq(staffTable.id, result.transaction.staffId))
      .limit(1);
    const [approval, transaction] = await Promise.all([
      loadApproval(result.approvalId),
      (async () => {
        const [row] = await db
          .select()
          .from(transactionsTable)
          .where(eq(transactionsTable.id, result.transaction.id))
          .limit(1);
        return row;
      })(),
    ]);
    if (!approval || !transaction) throw new Error("Approved records could not be reloaded");

    res.json({
      approval,
      transaction: {
        ...transaction,
        customerName: result.customer.fullName,
        customerPhone: result.customer.phone,
        customerQrCode: result.customer.qrCode,
        staffName: staff?.fullName ?? null,
      },
      newBalance: result.newBalance,
    });
  } catch (error) {
    req.log.error({ error }, "Failed to approve earn");
    res.status(500).json({ error: "Could not approve earn" });
  }
});

router.post("/admin/earn-approvals/:approvalId/reject", requireAdminAuth, async (req, res) => {
  const parsed = RejectAdminEarnApprovalParams.safeParse({ approvalId: req.params.approvalId });
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid approval ID" });
    return;
  }

  const admin = req.admin!;
  const decidedAt = new Date();

  try {
    const result = await db.transaction(async (tx) => {
      const [approval] = await tx
        .select()
        .from(earnApprovalsTable)
        .where(eq(earnApprovalsTable.id, parsed.data.approvalId))
        .for("update")
        .limit(1);
      if (!approval) return { kind: "not_found" as const };
      if (!canAccessStation(admin, approval.stationId)) return { kind: "forbidden" as const };
      if (approval.status !== "pending") return { kind: "not_pending" as const };

      const [updatedApproval] = await tx
        .update(earnApprovalsTable)
        .set({
          status: "rejected",
          decidedAt,
          decidedById: admin.adminId,
          decidedByUsername: admin.username,
          decidedByName: admin.fullName || admin.username,
          decidedByType: admin.accountType,
        })
        .where(eq(earnApprovalsTable.id, approval.id))
        .returning();
      const [customer] = await tx
        .select({ points: customersTable.points })
        .from(customersTable)
        .where(eq(customersTable.id, approval.customerId))
        .limit(1);
      return {
        kind: "rejected" as const,
        approvalId: updatedApproval.id,
        newBalance: customer?.points ?? 0,
      };
    });

    if (result.kind === "not_found") {
      res.status(404).json({ error: "Approval request not found" });
      return;
    }
    if (result.kind === "forbidden") {
      res.status(403).json({ error: "This admin account cannot access the request's station" });
      return;
    }
    if (result.kind === "not_pending") {
      res.status(409).json({ error: "This approval request has already been reviewed" });
      return;
    }

    const approval = await loadApproval(result.approvalId);
    if (!approval) throw new Error("Rejected request could not be reloaded");
    res.json({ approval, transaction: null, newBalance: result.newBalance });
  } catch (error) {
    req.log.error({ error }, "Failed to reject earn");
    res.status(500).json({ error: "Could not reject earn" });
  }
});

export default router;
