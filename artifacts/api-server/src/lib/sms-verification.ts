import Database from "@replit/database";

const replitDb = new Database();
const PIN_PREFIX = "sms_pin:";

function getExpireMs(): number {
  const mins = parseInt(process.env["SMS_PIN_EXPIRE_MIN"] ?? "10", 10);
  return Math.min(mins, 10) * 60 * 1000; // hard cap: 10 minutes max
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
  if (!raw) return null;
  try {
    const str = typeof raw === "string" ? raw : JSON.stringify(raw);
    return JSON.parse(str) as PinRecord;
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
  if (!record) return { valid: false, reason: "not_found" };
  if (record.used) return { valid: false, reason: "used" };
  if (Date.now() > record.expiresAt) return { valid: false, reason: "expired" };
  if (record.pin !== pin) return { valid: false, reason: "mismatch" };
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

async function sendTermuxSms(phone: string, pin: string): Promise<void> {
  // Convert Philippine 09xxxxxxxxx → +639xxxxxxxxx before sending.
  // All other formats (already international, non-PH numbers) are left unchanged.
  const digits = phone.replace(/\D/g, "");
  const formattedPhone =
    digits.startsWith("09") && digits.length === 11
      ? `+63${digits.slice(1)}`
      : phone;

  const message = `Your R1 Gas OTP is ${pin}`;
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
  // Env var names: UNISOFTSMS_API_KEY / UNISOFTSMS_SENDER_ID
  // (legacy aliases UNISMS_API_KEY / UNISMS_SENDER_ID also accepted for backwards compat)
  const apiKey = process.env["UNISOFTSMS_API_KEY"] ?? process.env["UNISMS_API_KEY"];
  const senderId = (
    process.env["UNISOFTSMS_SENDER_ID"]?.trim() ||
    process.env["UNISMS_SENDER_ID"]?.trim() ||
    "UnisoftSMS"
  ); // must be pre-approved in your UniSMS dashboard; falls back to the approved sender id
  const expireMin = process.env["SMS_PIN_EXPIRE_MIN"] ?? "10";

  let uniSmsError: string | null = null;

  // ── 1. Try UniSMS ────────────────────────────────────────────────────────────
  if (!apiKey) {
    uniSmsError = "UNISMS_API_KEY is not configured";
    console.warn("[UniSMS] no API key — switching to Termux Bridge immediately");
  } else {
    try {
      // Format: 639xxxxxxxxx (no + prefix — unismsapi.com requires this exact format)
      const recipient = formatPhilippineNumber(phone);
      const content = `Your R1 Loyalty redemption code is: ${pin}. Valid for ${expireMin} minutes. Do not share this code.`;

      // Philippine UniSMS (unismsapi.com) — HTTP Basic Auth only.
      // Username = full secret key, Password = empty string.
      // Colon MUST be present: Buffer.from("sk_xxx:") — missing it causes 400/104110.
      const authHeader = "Basic " + Buffer.from(`${apiKey}:`).toString("base64");

      const body = { recipient, content, sender_id: senderId };
      console.info("[UniSMS] sending with sender_id:", senderId);

      const uniController = new AbortController();
      const uniTimeoutId = setTimeout(() => uniController.abort(), 15_000); // 15 s hard limit
      let rawBody: string;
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

        rawBody = await response.text();

        // Log full request + response so errors are always visible in server logs
        console.info("[UniSMS] POST /api/sms", {
          recipient,
          sender_id: senderId,
          status: response.status,
          response: rawBody,
        });

        if (!response.ok) {
          throw new Error(`UniSMS ${response.status}: ${rawBody}`);
        }
      } finally {
        clearTimeout(uniTimeoutId);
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
    await sendTermuxSms(phone, pin);
    // Termux succeeded — done
    return;
  } catch (termuxErr) {
    const termuxError = termuxErr instanceof Error ? termuxErr.message : String(termuxErr);
    console.error("[Termux] also failed:", termuxError);
    // Both providers failed — surface combined error
    throw new Error(`SMS delivery failed — UniSMS: ${uniSmsError} | Termux: ${termuxError}`);
  }
}
