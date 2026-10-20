//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Router } from "express";
import { and, eq, gte, sql } from "drizzle-orm";
import { db, customersTable, transactionsTable, staffTable } from "@workspace/db";
import { generatePin, storePin, validatePin, deletePin, sendSms, sendSmsMessage, getPin } from "../lib/sms-verification";
import { logger } from "../lib/logger";

const router = Router();

// ── Helper: mask a value for safe logging (shows first char + ***) ────────────
function maskValue(v: string): string {
  if (!v || v.length === 0) return "****";
  return v[0] + "***";
}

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

    // Always generate a fresh OTP on every request.
    // Never reuse an existing code — the user might have lost/missed the previous SMS,
    // which is exactly why they are requesting again.
    // Overwriting the old record means only the newest code is ever valid.
    const pin = generatePin();
    const expireSec = parseInt(process.env["SMS_PIN_EXPIRE_SEC"] ?? "120", 10);

    await storePin(Number(customerId), pin);

    // Verify the store succeeded by reading the record back immediately.
    // If this returns null or a different pin, something went wrong with the DB.
    const stored = await getPin(Number(customerId));
    if (!stored) {
      logger.error({ customerId: Number(customerId) }, "[OTP] store verification failed — record missing after write");
      return res.status(500).json({ error: "Failed to store verification code. Please try again." });
    }
    if (stored.pin !== pin) {
      // Another concurrent request overwrote our pin between store and verify.
      // Return an error so the user can retry rather than sending a code that won't match.
      logger.error(
        { customerId: Number(customerId), stored: maskValue(stored.pin), expected: maskValue(pin) },
        "[OTP] store verification failed — concurrent write detected",
      );
      return res.status(409).json({ error: "Concurrent OTP request detected. Please try again." });
    }

    logger.info(
      { customerId: Number(customerId), expireSec, expiresAt: stored.expiresAt },
      "[OTP] code generated and stored successfully",
    );

    // Send AFTER storage is confirmed. If SMS fails, delete the stored record so the
    // user is not left with a code they cannot receive.
    try {
      await sendSms(phone, pin);
    } catch (err) {
      // Clean up only if the stored pin is still OURS — a newer request may have
      // already overwritten it, and we must not delete that newer valid code.
      const current = await getPin(Number(customerId));
      if (current && current.pin === pin) {
        await deletePin(Number(customerId));
      }
      const msg = err instanceof Error ? err.message : "SMS send failed";
      logger.error({ err, customerId: Number(customerId) }, "[OTP] SMS delivery failed — record deleted");
      return res.status(502).json({ error: `SMS delivery failed: ${msg}` });
    }

    logger.info({ customerId: Number(customerId) }, "[OTP] SMS delivered successfully");

    return res.json({
      success: true,
      message: `Verification code sent to ${phone.slice(0, 4)}****${phone.slice(-3)}`,
      expiresInSeconds: expireSec,
      expiresAt: stored.expiresAt,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Internal server error";
    logger.error({ err }, "[OTP] Unhandled error in request-redeem-sms");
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
    idempotencyKey?: string;
  };

  if (!customerId || !pin || !stationId || !staffId || !pointsToRedeem) {
    return res.status(400).json({ error: "Missing required fields" });
  }

  const idempotencyKey = typeof req.body.idempotencyKey === "string" && req.body.idempotencyKey.trim()
    ? req.body.idempotencyKey.trim()
    : null;
  if (idempotencyKey) {
    const [existing] = await db.select().from(transactionsTable)
      .where(eq(transactionsTable.idempotencyKey, idempotencyKey)).limit(1);
    if (existing) {
      if (existing.type !== "redeem" || existing.source !== "mobile_otp" ||
          existing.customerId !== Number(customerId) || existing.stationId !== Number(stationId) ||
          existing.staffId !== Number(staffId) || Math.abs(Number(existing.pointsEarned)) !== Number(pointsToRedeem)) {
        return res.status(409).json({ error: "This redemption key was already used for a different request." });
      }
      return res.json({ transaction: existing, newBalance: existing.balanceAfter, deduplicated: true });
    }
  }

  const submittedPin = String(pin).trim();
  const result = await validatePin(Number(customerId), submittedPin);

  // Log the outcome (reason only — no raw OTP values in logs)
  logger.info(
    {
      customerId: Number(customerId),
      valid: result.valid,
      reason: result.valid ? "ok" : result.reason,
      submittedMasked: maskValue(submittedPin),
    },
    "[OTP] confirm-redeem validation result",
  );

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

  await deletePin(Number(customerId)); // delete immediately — single-use

  const redemption = await db.transaction(async (tx) => {
    const redemptionAmount = Number(pointsToRedeem);
    const [customer] = await tx
      .update(customersTable)
      .set({
        points: sql`${customersTable.points} - ${redemptionAmount}`,
        lastUpdatedDate: new Date(),
      })
      .where(and(
        eq(customersTable.id, Number(customerId)),
        gte(customersTable.points, redemptionAmount),
      ))
      .returning();

    if (!customer) {
      const [existingCustomer] = await tx
        .select({ id: customersTable.id })
        .from(customersTable)
        .where(eq(customersTable.id, Number(customerId)))
        .limit(1);
      return existingCustomer ? { kind: "insufficient" as const } : { kind: "not_found" as const };
    }

    const [transaction] = await tx
      .insert(transactionsTable)
      .values({
        stationId: Number(stationId),
        customerId: Number(customerId),
        staffId: Number(staffId),
        type: "redeem",
        fuelType: null,
        amount: null,
        pointsEarned: -redemptionAmount,
        balanceAfter: customer.points,
        idempotencyKey,
        source: "mobile_otp", // SMS-verified mobile-web redemption
      })
      .returning();

    return { kind: "redeemed" as const, customer, transaction };
  });

  if (redemption.kind === "not_found") return res.status(404).json({ error: "Customer not found" });
  if (redemption.kind === "insufficient") return res.status(400).json({ error: "Insufficient points" });
  const { customer, transaction } = redemption;
  const balanceAfter = customer.points;

  const staffRow = await db
    .select({ fullName: staffTable.fullName })
    .from(staffTable)
    .where(eq(staffTable.id, Number(staffId)))
    .limit(1);

  logger.info(
    { customerId: Number(customerId), pointsToRedeem: Number(pointsToRedeem), balanceAfter },
    "[OTP] redemption completed successfully",
  );

  // Automated rule (mobile web only): send a confirmation SMS to the customer's
  // registered phone number. Fire-and-forget — SMS failure must never undo or
  // block an already-completed redemption.
  const confirmationMessage =
    `You have successfully redeemed, Ma'am/Sir ${customer.fullName}. ` +
    `Points used: ${Number(pointsToRedeem)}. ` +
    `Enjoy your reward! Thank you for redeeming and buying gas at R1 Gas station. ` +
    `Your remaining points balance is: ${balanceAfter}`;
  sendSmsMessage(customer.phone, confirmationMessage)
    .then(() => {
      logger.info({ customerId: Number(customerId) }, "[OTP] confirmation SMS sent");
    })
    .catch(err => {
      logger.error({ err, customerId: Number(customerId) }, "[OTP] confirmation SMS failed");
    });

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
