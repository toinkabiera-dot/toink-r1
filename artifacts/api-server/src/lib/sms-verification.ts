//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import Database from "@replit/database";

const replitDb = new Database();
const PIN_PREFIX = "sms_pin:";

function getExpireMs(): number {
  const secs = parseInt(process.env["SMS_PIN_EXPIRE_SEC"] ?? "120", 10);
  return secs * 1000; // respect env var; default 120 seconds
}

export interface PinRecord {
  pin: string;
  customerId: number;
  createdAt: number;
  expiresAt: number;
  used: boolean;
}

export function generatePin(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function formatPhilippineNumber(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("63") && digits.length === 12) return digits;       // 639xxxxxxxxx ✓
  if (digits.startsWith("09") && digits.length === 11) return `63${digits.slice(1)}`; // 09x → 639x
  if (digits.startsWith("9") && digits.length === 10) return `63${digits}`; // 9x → 639x
  return digits;
}

export async function storePin(customerId: number, pin: string): Promise<void> {
  const key = `${PIN_PREFIX}${customerId}`;
  const now = Date.now();
  const record: PinRecord = {
    pin,
    customerId,
    createdAt: now,
    expiresAt: now + getExpireMs(),
    used: false,
  };
  await replitDb.set(key, JSON.stringify(record));
}

export async function getPin(customerId: number): Promise<PinRecord | null> {
  const key = `${PIN_PREFIX}${customerId}`;
  const raw = await replitDb.get(key);
  if (raw === null || raw === undefined) return null;
  try {
    // @replit/database v3 wraps results: { ok: true, value: <stored string> }.
    // Older versions return the stored value directly. Handle both.
    let value: unknown = raw;
    if (typeof raw === "object" && raw !== null && "ok" in raw) {
      const wrapped = raw as { ok: boolean; value?: unknown };
      if (!wrapped.ok) return null;
      value = wrapped.value;
    }
    if (value === null || value === undefined) return null;
    const record = (typeof value === "string" ? JSON.parse(value) : value) as PinRecord;
    // Sanity check — must actually look like a complete, well-formed pin record
    if (
      typeof record?.pin !== "string" ||
      !Number.isFinite(record.expiresAt) ||
      !Number.isFinite(record.createdAt) ||
      record.customerId !== customerId
    ) {
      return null;
    }
    return record;
  } catch {
    return null;
  }
}

export type PinValidationResult =
  | { valid: true }
  | { valid: false; reason: "not_found" | "expired" | "used" | "mismatch" };

export async function validatePin(
  customerId: number,
  pin: string,
): Promise<PinValidationResult> {
  const record = await getPin(customerId);
  const now = Date.now();

  if (!record) {
    console.info(`[OTP] validate cid=${customerId} → not_found`);
    return { valid: false, reason: "not_found" };
  }

  const ageMs = now - record.createdAt;
  const remainMs = record.expiresAt - now;

  // Mask stored & submitted pins for log safety (first digit + ***)
  const maskPin = (p: string) => (p?.length ? p[0] + "***" : "????");

  if (record.used) {
    console.info(`[OTP] validate cid=${customerId} → used  age=${Math.round(ageMs / 1000)}s`);
    return { valid: false, reason: "used" };
  }
  if (now > record.expiresAt) {
    console.info(`[OTP] validate cid=${customerId} → expired  age=${Math.round(ageMs / 1000)}s  overdue=${Math.round(-remainMs / 1000)}s`);
    return { valid: false, reason: "expired" };
  }
  if (record.pin !== pin) {
    // Logs whether the first character matches — enough to detect off-by-one/trim issues
    // without exposing the full code.
    console.info(
      `[OTP] validate cid=${customerId} → mismatch  stored=${maskPin(record.pin)}  submitted=${maskPin(pin)}  firstCharMatch=${record.pin[0] === pin[0]}  lengthMatch=${record.pin.length === pin.length}  age=${Math.round(ageMs / 1000)}s`,
    );
    return { valid: false, reason: "mismatch" };
  }

  console.info(`[OTP] validate cid=${customerId} → valid  age=${Math.round(ageMs / 1000)}s  remain=${Math.round(remainMs / 1000)}s`);
  return { valid: true };
}

export async function markPinUsed(customerId: number): Promise<void> {
  const record = await getPin(customerId);
  if (!record) return;
  record.used = true;
  const key = `${PIN_PREFIX}${customerId}`;
  await replitDb.set(key, JSON.stringify(record));
}

// Immediately removes the OTP record after successful verification — never kept permanently
export async function deletePin(customerId: number): Promise<void> {
  const key = `${PIN_PREFIX}${customerId}`;
  await replitDb.delete(key);
}

// ── Termux Bridge fallback sender ─────────────────────────────────────────────
// Used automatically when UniSMS returns any error or timeout.
// Settings are fixed per deployment contract — do not change these values.
const TERMUX_URL = "https://75aa7a9949021631-161-49-193-185.serveusercontent.com";
const TERMUX_API_KEY = "BL@NK@mine824";

async function sendTermuxSms(phone: string, message: string): Promise<void> {
  // Convert Philippine 09xxxxxxxxx → +639xxxxxxxxx before sending.
  // All other formats (already international, non-PH numbers) are left unchanged.
  const digits = phone.replace(/\D/g, "");
  const formattedPhone =
    digits.startsWith("09") && digits.length === 11
      ? `+63${digits.slice(1)}`
      : phone;
  console.info("[Termux] sending fallback SMS", { phone: formattedPhone });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15_000); // 15 s hard limit
  try {
    const response = await fetch(TERMUX_URL, {
      method: "POST",
      headers: {
        "X-API-key": TERMUX_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ mobile: formattedPhone, message }),
      signal: controller.signal,
    });

    const rawBody = await response.text();
    console.info("[Termux] response", { status: response.status, body: rawBody });

    if (!response.ok) {
      throw new Error(`Termux ${response.status}: ${rawBody}`);
    }
  } finally {
    clearTimeout(timeoutId);
  }
}

// ── Primary: UniSMS — Auto-failover: Termux Bridge ────────────────────────────
// Rule: try UniSMS first. On ANY error/timeout/non-ok → immediately switch to
// Termux Bridge (no retry, no delay). Only throw if BOTH providers fail.
export async function sendSms(phone: string, pin: string): Promise<void> {
  const expireSec = process.env["SMS_PIN_EXPIRE_SEC"] ?? "120";
  const content = `Your R1 Loyalty redemption code is: ${pin}. Valid for ${expireSec} seconds. Do not share this code.`;
  return sendSmsMessage(phone, content);
}

// Generic SMS sender — same provider chain (UniSMS primary, Termux Bridge fallback)
// but with an arbitrary message body. Used for redemption confirmation texts.
export async function sendSmsMessage(phone: string, content: string): Promise<void> {
  // Env var names: UNISOFTSMS_API_KEY / UNISOFTSMS_SENDER_ID
  // (legacy aliases UNISMS_API_KEY / UNISMS_SENDER_ID also accepted for backwards compat)
  const apiKey = process.env["UNISOFTSMS_API_KEY"] ?? process.env["UNISMS_API_KEY"];
  const senderId = (
    process.env["UNISOFTSMS_SENDER_ID"]?.trim() ||
    process.env["UNISMS_SENDER_ID"]?.trim() ||
    "UnisoftSMS"
  ); // must be pre-approved in your UniSMS dashboard; falls back to the approved sender id

  let uniSmsError: string | null = null;

  // ── 1. Try UniSMS ────────────────────────────────────────────────────────────
  if (!apiKey) {
    uniSmsError = "UNISMS_API_KEY is not configured";
    console.warn("[UniSMS] no API key — switching to Termux Bridge immediately");
  } else {
    try {
      // Format: 639xxxxxxxxx (no + prefix — unismsapi.com requires this exact format)
      const recipient = formatPhilippineNumber(phone);

      // Philippine UniSMS (unismsapi.com) — HTTP Basic Auth only.
      // Username = full secret key, Password = empty string.
      // Colon MUST be present: Buffer.from("sk_xxx:") — missing it causes 400/104110.
      const authHeader = "Basic " + Buffer.from(`${apiKey}:`).toString("base64");

      // ── UniSMS request helper (retried without sender_id on 422) ──────────────
      const doUniRequest = async (includeSenderId: boolean): Promise<void> => {
        const body: Record<string, string> = { recipient, content };
        if (includeSenderId) body.sender_id = senderId;
        console.info("[UniSMS] sending", { sender_id: includeSenderId ? senderId : "(omitted)" });

        const uniController = new AbortController();
        const uniTimeoutId = setTimeout(() => uniController.abort(), 15_000);
        try {
          const response = await fetch("https://unismsapi.com/api/sms", {
            method: "POST",
            headers: {
              Authorization: authHeader,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
            signal: uniController.signal,
          });

          const rawBody = await response.text();
          console.info("[UniSMS] POST /api/sms", {
            recipient,
            sender_id: includeSenderId ? senderId : "(omitted)",
            status: response.status,
            response: rawBody,
          });

          if (!response.ok) {
            // If sender_id is inactive/invalid, surface a typed error so the
            // caller can retry without it rather than immediately falling over.
            const isSenderIdError =
              response.status === 422 &&
              rawBody.toLowerCase().includes("sender_id");
            const err: any = new Error(`UniSMS ${response.status}: ${rawBody}`);
            err.isSenderIdError = isSenderIdError;
            throw err;
          }
        } finally {
          clearTimeout(uniTimeoutId);
        }
      };

      // First attempt — with sender_id
      try {
        await doUniRequest(true);
      } catch (firstErr: any) {
        if (firstErr.isSenderIdError) {
          // sender_id is inactive in this account — retry once without it
          console.warn("[UniSMS] sender_id inactive — retrying without sender_id");
          await doUniRequest(false); // throws if this also fails
        } else {
          throw firstErr;
        }
      }

      // UniSMS succeeded — done
      return;
    } catch (err) {
      uniSmsError = err instanceof Error ? err.message : String(err);
      console.warn("[UniSMS] failed — switching to Termux Bridge immediately:", uniSmsError);
    }
  }

  // ── 2. Auto-failover: Termux Bridge (no delay, no retry loop) ───────────────
  try {
    await sendTermuxSms(phone, content);
    // Termux succeeded — done
    return;
  } catch (termuxErr) {
    const termuxError = termuxErr instanceof Error ? termuxErr.message : String(termuxErr);
    console.error("[Termux] also failed:", termuxError);
    // Both providers failed — surface combined error
    throw new Error(`SMS delivery failed — UniSMS: ${uniSmsError} | Termux: ${termuxError}`);
  }
}
