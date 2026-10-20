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
  const { customerId, pin, stationId, staffId, pointsToRedeem, idempotencyKey } = req.body as {
    customerId?: number;
    pin?: string;
    stationId?: number;
    staffId?: number;
    pointsToRedeem?: number;
    idempotencyKey?: string;
  };

  const numericCustomerId = Number(customerId);
  const numericStationId = Number(stationId);
  const numericStaffId = Number(staffId);
  const redemptionAmount = Number(pointsToRedeem);
  if (
    !Number.isInteger(numericCustomerId) || numericCustomerId <= 0 ||
    !Number.isInteger(numericStationId) || numericStationId <= 0 ||
    !Number.isInteger(numericStaffId) || numericStaffId <= 0 ||
    !Number.isFinite(redemptionAmount) || redemptionAmount <= 0 ||
    typeof idempotencyKey !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idempotencyKey)
  ) {
    return res.status(400).json({ error: "Missing required fields" });
  }

  const redemption = await db.transaction(async (tx) => {
    // Serialize redemption attempts for this customer. It prevents two different
    // request keys from consuming the same OTP concurrently.
    const [currentCustomer] = await tx
      .select()
      .from(customersTable)
      .where(eq(customersTable.id, numericCustomerId))
      .for("update")
      .limit(1);
    if (!currentCustomer) return { kind: "not_found" as const };

    // A prior request may have committed even though its response was lost.
    // Return that exact transaction before checking the now-consumed OTP.
    const [existingTransaction] = await tx
      .select()
      .from(transactionsTable)
      .where(eq(transactionsTable.idempotencyKey, idempotencyKey))
      .limit(1);
    if (existingTransaction) {
      const matchesRequest =
        existingTransaction.customerId === numericCustomerId &&
        existingTransaction.stationId === numericStationId &&
        existingTransaction.staffId === numericStaffId &&
        existingTransaction.type === "redeem" &&
        Number(existingTransaction.pointsEarned) === -redemptionAmount;
      if (!matchesRequest) return { kind: "key_conflict" as const };
      return {
        kind: "redeemed" as const,
        customer: currentCustomer,
        transaction: existingTransaction,
        deduplicated: true,
      };
    }

    const submittedPin = typeof pin === "string" ? pin.trim() : "";
    const validation = await validatePin(numericCustomerId, submittedPin);
    logger.info(
      {
        customerId: numericCustomerId,
        valid: validation.valid,
        reason: validation.valid ? "ok" : validation.reason,
        submittedMasked: maskValue(submittedPin),
      },
      "[OTP] confirm-redeem validation result",
    );
    if (!validation.valid) return { kind: "invalid_pin" as const, reason: validation.reason };

    // OTPs are single use. Delete while holding the customer row lock so another
    // redemption attempt cannot validate the same code before this transaction ends.
    await deletePin(numericCustomerId);

    const [customer] = await tx
      .update(customersTable)
      .set({
        points: sql`${customersTable.points} - ${redemptionAmount}`,
        lastUpdatedDate: new Date(),
      })
      .where(and(
        eq(customersTable.id, numericCustomerId),
        gte(customersTable.points, redemptionAmount),
      ))
      .returning();

    if (!customer) {
      return { kind: "insufficient" as const };
    }

    const [transaction] = await tx
      .insert(transactionsTable)
      .values({
        stationId: numericStationId,
        customerId: numericCustomerId,
        staffId: numericStaffId,
        type: "redeem",
        fuelType: null,
        amount: null,
        pointsEarned: -redemptionAmount,
        balanceAfter: customer.points,
        idempotencyKey,
        source: "mobile_otp", // SMS-verified mobile-web redemption
      })
      .returning();

    return { kind: "redeemed" as const, customer, transaction, deduplicated: false };
  });

  if (redemption.kind === "not_found") return res.status(404).json({ error: "Customer not found" });
  if (redemption.kind === "insufficient") return res.status(400).json({ error: "Insufficient points" });
  if (redemption.kind === "key_conflict") return res.status(409).json({ error: "This redemption key was already used for a different request." });
  if (redemption.kind === "invalid_pin") {
    const messages: Record<string, string> = {
      not_found: "No verification code found. Please request a new code.",
      expired: "Verification code has expired. Please request a new code.",
      used: "Verification code has already been used. Please request a new code.",
      mismatch: "Invalid verification code. Please check and try again.",
    };
    return res.status(400).json({
      error: messages[redemption.reason] ?? "Invalid code",
      reason: redemption.reason,
    });
  }
  const { customer, transaction } = redemption;
  const balanceAfter = transaction.balanceAfter;

  const staffRow = await db
    .select({ fullName: staffTable.fullName })
    .from(staffTable)
    .where(eq(staffTable.id, numericStaffId))
    .limit(1);

  logger.info(
    { customerId: numericCustomerId, pointsToRedeem: redemptionAmount, balanceAfter, deduplicated: redemption.deduplicated },
    "[OTP] redemption completed successfully",
  );

  // Automated rule (mobile web only): send a confirmation SMS to the customer's
  // registered phone number. Fire-and-forget — SMS failure must never undo or
  // block an already-completed redemption.
  const confirmationMessage =
    `You have successfully redeemed, Ma'am/Sir ${customer.fullName}. ` +
    `Points used: ${redemptionAmount}. ` +
    `Enjoy your reward! Thank you for redeeming and buying gas at R1 Gas station. ` +
    `Your remaining points balance is: ${balanceAfter}`;
  if (!redemption.deduplicated) {
    sendSmsMessage(customer.phone, confirmationMessage)
      .then(() => {
        logger.info({ customerId: numericCustomerId }, "[OTP] confirmation SMS sent");
      })
      .catch(err => {
        logger.error({ err, customerId: numericCustomerId }, "[OTP] confirmation SMS failed");
      });
  }

  return res.json({
    transaction: {
      ...transaction,
      customerName: customer.fullName,
      customerPhone: customer.phone,
      customerQrCode: customer.qrCode,
      staffName: staffRow[0]?.fullName ?? null,
    },
    newBalance: balanceAfter,
    deduplicated: redemption.deduplicated,
  });
});

export default router;
