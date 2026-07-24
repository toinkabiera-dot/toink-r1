import { Router } from "express";
import { eq, and, ilike, or, asc, desc, ne } from "drizzle-orm";
import { db, customersTable } from "@workspace/db";
import { CreateCustomerBody } from "@workspace/api-zod";
import { requireStation } from "../middleware/requireStation";
import { sendPushNotification } from "../lib/fcm";
import crypto from "crypto";

const router = Router();

function generateQrCode(stationId: number, phone: string): string {
  const hash = crypto.createHash("sha256").update(`${stationId}-${phone}-${Date.now()}`).digest("hex").slice(0, 12);
  return `R1-${stationId}-${hash.toUpperCase()}`;
}

// GLOBAL CUSTOMER ACCESS: All stations can search and view ALL customers.
// stationId in the URL is accepted for backwards compatibility but is NOT used
// to filter results. The stationId on each customer record indicates who registered
// them (audit only) — it does not restrict access from other stations.
router.get("/stations/:stationId/customers", async (req, res) => {
  const stationId = parseInt(req.params.stationId);
  if (isNaN(stationId)) return res.status(400).json({ error: "Invalid stationId" });

  const { search, sortBy, sortDir } = req.query as {
    search?: string;
    sortBy?: string;
    sortDir?: string;
  };

  const allowedSortCols: Record<string, typeof customersTable.id> = {
    id: customersTable.id,
    name: customersTable.fullName as unknown as typeof customersTable.id,
    phone: customersTable.phone as unknown as typeof customersTable.id,
    points: customersTable.points as unknown as typeof customersTable.id,
  };
  const sortCol = allowedSortCols[sortBy ?? "id"] ?? customersTable.id;
  const direction = sortDir === "desc" ? desc : asc;

  // Search across ALL customers system-wide (universal customer model)
  const customers = await db
    .select()
    .from(customersTable)
    .where(
      search
        ? or(
            ilike(customersTable.fullName, `%${search}%`),
            ilike(customersTable.phone, `%${search}%`),
          )
        : undefined,
    )
    .orderBy(direction(sortCol));

  return res.json(customers);
});

// requireStation: stationId used to record the registering branch comes from the
// verified JWT — not from the URL param — so it cannot be spoofed.
router.post("/stations/:stationId/customers", requireStation, async (req, res) => {
  const parsed = CreateCustomerBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request body" });

  // Use verified stationId from JWT (audit: which station registered this customer)
  const stationId = req.verifiedStation!.stationId;

  // Enforce unique phone number system-wide
  const existing = await db
    .select({ id: customersTable.id })
    .from(customersTable)
    .where(eq(customersTable.phone, parsed.data.phone))
    .limit(1);
  if (existing[0]) {
    return res.status(409).json({ error: "Phone number already registered" });
  }

  const qrCode = generateQrCode(stationId, parsed.data.phone);
  const [customer] = await db
    .insert(customersTable)
    .values({ ...parsed.data, stationId, qrCode, points: 0 })
    .returning();
  sendPushNotification(
    "👤 New Customer Registered",
    `${customer.fullName || "A new customer"} (${customer.phone}) has been registered.`,
    { type: "new_customer", customerId: String(customer.id) },
  ).catch(() => {});
  return res.status(201).json(customer);
});

router.patch("/customers/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  const { fullName, phone } = req.body as { fullName?: string; phone?: string };
  if (fullName !== undefined && typeof fullName !== "string") {
    return res.status(400).json({ error: "Invalid fullName" });
  }
  if (phone !== undefined && typeof phone !== "string") {
    return res.status(400).json({ error: "Invalid phone" });
  }

  if (phone) {
    const existing = await db
      .select({ id: customersTable.id })
      .from(customersTable)
      .where(and(eq(customersTable.phone, phone), ne(customersTable.id, id)))
      .limit(1);
    if (existing[0]) {
      return res.status(409).json({ error: "Phone number already registered" });
    }
  }

  const updates: Partial<{ fullName: string; phone: string }> = {};
  if (fullName) updates.fullName = fullName;
  if (phone) updates.phone = phone;

  const [updated] = await db
    .update(customersTable)
    .set(updates)
    .where(eq(customersTable.id, id))
    .returning();

  if (!updated) return res.status(404).json({ error: "Customer not found" });
  return res.json(updated);
});

router.delete("/customers/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

  await db.delete(customersTable).where(eq(customersTable.id, id));
  return res.status(204).send();
});

router.get("/customers/scan/:qrCode", async (req, res) => {
  const { qrCode } = req.params;
  const customers = await db
    .select()
    .from(customersTable)
    .where(eq(customersTable.qrCode, qrCode))
    .limit(1);
  if (!customers[0]) return res.status(404).json({ error: "Customer not found" });
  return res.json(customers[0]);
});

// GLOBAL search by phone — no station restriction (universal customer model)
router.get("/customers/search/:phone", async (req, res) => {
  const { phone } = req.params;

  const customers = await db
    .select()
    .from(customersTable)
    .where(eq(customersTable.phone, phone))
    .limit(1);
  if (!customers[0]) return res.status(404).json({ error: "Customer not found" });
  return res.json(customers[0]);
});

router.get("/customers/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
  const customers = await db.select().from(customersTable).where(eq(customersTable.id, id)).limit(1);
  if (!customers[0]) return res.status(404).json({ error: "Customer not found" });
  return res.json(customers[0]);
});

export default router;
