import { Router } from "express";
import { eq } from "drizzle-orm";
import { db, customersTable, transactionsTable, staffTable } from "@workspace/db";
import { generatePin, storePin, validatePin, markPinUsed, deletePin, sendSms, getPin } from "../lib/sms-verification";
import { logger } from "../lib/logger";

const router = Router();

router.post("/request-redeem-sms", async (req, res) => {
  try {
    const { customerId } = req.body as { customerId?: number };

    if (!customerId || isNaN(Number(customerId))) {
      return res.status(400).json({ error: "customerId is required" });
    }

    const customers = await db
      .select()
      .from(customersTable)
      .where(eq(customersTable.id, Number(customerId)))
      .limit(1);

    if (!customers[0]) {
      return res.status(404).json({ error: "Customer not found" });
    }

    const phone = customers[0].phone;
    if (!phone) {
      return res.status(400).json({ error: "Customer has no registered phone number" });
    }

    // Re-use an existing valid pin rather than overwriting it with a new one.
    // This preserves the full 120-minute window even if the user navigates away
    // and comes back, and prevents the old code from being silently invalidated.
    const existing = await getPin(Number(customerId));
    const now = Date.now();
    if (existing && !existing.used && existing.expiresAt > now) {
      return res.json({
        success: true,
        reused: true,
        message: `An active code is still valid for this customer.`,
        expiresInMinutes: Math.ceil((existing.expiresAt - now) / 60_000),
        expiresAt: existing.expiresAt,
      });
    }

    const pin = generatePin();
    await storePin(Number(customerId), pin);
    // Fetch the stored record to return its exact expiresAt timestamp
    const stored = await getPin(Number(customerId));
    const expiresAt = stored?.expiresAt ?? (now + 120 * 60_000);

    try {
      await sendSms(phone, pin);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "SMS send failed";
      logger.error({ err }, "Failed to send SMS");
      return res.status(502).json({ error: `SMS delivery failed: ${msg}` });
    }

    const expireMin = process.env["SMS_PIN_EXPIRE_MIN"] ?? "120";
    return res.json({
      success: true,
      reused: false,
      message: `Verification code sent to ${phone.slice(0, 4)}****${phone.slice(-3)}`,
      expiresInMinutes: Number(expireMin),
      expiresAt,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Internal server error";
    logger.error({ err }, "Unhandled error in request-redeem-sms");
    if (!res.headersSent) {
      return res.status(500).json({ error: msg });
    }
    return;
  }
});

router.post("/confirm-redeem", async (req, res) => {
  const { customerId, pin, stationId, staffId, pointsToRedeem } = req.body as {
    customerId?: number;
    pin?: string;
    stationId?: number;
    staffId?: number;
    pointsToRedeem?: number;
  };

  if (!customerId || !pin || !stationId || !staffId || !pointsToRedeem) {
    return res.status(400).json({ error: "Missing required fields" });
  }

  const result = await validatePin(Number(customerId), String(pin).trim());

  if (!result.valid) {
    const messages: Record<string, string> = {
      not_found: "No verification code found. Please request a new code.",
      expired: "Verification code has expired. Please request a new code.",
      used: "Verification code has already been used. Please request a new code.",
      mismatch: "Invalid verification code. Please check and try again.",
    };
    return res.status(400).json({
      error: messages[result.reason] ?? "Invalid code",
      reason: result.reason,
    });
  }

  await deletePin(Number(customerId)); // delete immediately — never kept after successful use

  const customers = await db
    .select()
    .from(customersTable)
    .where(eq(customersTable.id, Number(customerId)))
    .limit(1);

  if (!customers[0]) return res.status(404).json({ error: "Customer not found" });
  const customer = customers[0];

  if (customer.points < Number(pointsToRedeem)) {
    return res.status(400).json({ error: "Insufficient points" });
  }

  const balanceAfter = customer.points - Number(pointsToRedeem);
  await db
    .update(customersTable)
    .set({ points: balanceAfter })
    .where(eq(customersTable.id, Number(customerId)));

  const [transaction] = await db
    .insert(transactionsTable)
    .values({
      stationId: Number(stationId),
      customerId: Number(customerId),
      staffId: Number(staffId),
      type: "redeem",
      fuelType: null,
      amount: null,
      pointsEarned: -Number(pointsToRedeem),
      balanceAfter,
    })
    .returning();

  const staffRow = await db
    .select({ fullName: staffTable.fullName })
    .from(staffTable)
    .where(eq(staffTable.id, Number(staffId)))
    .limit(1);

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

export default router;
