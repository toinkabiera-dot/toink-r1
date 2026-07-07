import Database from "@replit/database";

const replitDb = new Database();
const PIN_PREFIX = "sms_pin:";

function getExpireMs(): number {
  const mins = parseInt(process.env["SMS_PIN_EXPIRE_MIN"] ?? "60", 10);
  return mins * 60 * 1000;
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

export async function sendSms(phone: string, pin: string): Promise<void> {
  const apiKey = process.env["UNISMS_API_KEY"];
  const senderId = process.env["UNISMS_SENDER_ID"];  // must be pre-approved in your UniSMS dashboard
  const expireMin = process.env["SMS_PIN_EXPIRE_MIN"] ?? "60";

  if (!apiKey) throw new Error("UNISMS_API_KEY is not configured");
  if (!senderId) throw new Error("UNISMS_SENDER_ID is not configured — set it to the sender name approved in your UniSMS dashboard");

  // Format: 639xxxxxxxxx (no + prefix — unismsapi.com requires this exact format)
  const recipient = formatPhilippineNumber(phone);
  const content = `Your R1 Loyalty redemption code is: ${pin}. Valid for ${expireMin} minutes. Do not share this code.`;

  // Philippine UniSMS (unismsapi.com) — HTTP Basic Auth only.
  // Username = full secret key, Password = empty string.
  // Colon MUST be present: Buffer.from("sk_xxx:") — missing it causes 400/104110.
  const authHeader = "Basic " + Buffer.from(`${apiKey}:`).toString("base64");

  const body = { recipient, content, sender_id: senderId };

  const response = await fetch("https://unismsapi.com/api/sms", {
    method: "POST",
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const rawBody = await response.text();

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
}
