//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
/**
 * R1 Loyalty — Admin Daily Business-Day Cutoff  (ADMIN ONLY)
 *
 * Official rule:
 *   Cutoff = 13:00 Philippines Standard Time (PST = UTC+8) every day.
 *
 *   Business day D runs from:
 *     (D-1) 13:00 PST  →  D 12:59:59.999 PST
 *     (D-1) 05:00 UTC  →  D 04:59:59.999 UTC
 *
 *   Example:
 *     Aug 9 business day = records from Aug 8 13:00 PST to Aug 9 12:59:59 PST
 *     Records from Aug 9 13:00 PST onward belong to Aug 10 business day.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  ONE-NUMBER EDIT — to change the cutoff, update CUTOFF_HOUR_UTC only.
 *    13:00 PST (UTC+8)  →  13 − 8 = 5   →  CUTOFF_HOUR_UTC = 5
 *    12:00 PST (UTC+8)  →  12 − 8 = 4   →  CUTOFF_HOUR_UTC = 4
 *     6:00 PST (UTC+8)  →   6 − 8 = −2  →  CUTOFF_HOUR_UTC = 22 (prev UTC day)
 * ─────────────────────────────────────────────────────────────────────────────
 */

/** Cutoff hour expressed in UTC. This is the ONLY number to change. */
export const CUTOFF_HOUR_UTC = 5; // 13:00 PST → 05:00 UTC

/**
 * Hours added to a raw UTC timestamp so that DATE(ts + interval) yields the
 * correct business date.  Formula: 24 − CUTOFF_HOUR_UTC.
 * Used in raw SQL: DATE(created_at + INTERVAL '<SHIFT_HOURS> hours')
 */
export const SHIFT_HOURS = 24 - CUTOFF_HOUR_UTC; // 19

/** Ready-to-use SQL interval string for embedding in raw queries. */
export const SHIFT_SQL_INTERVAL = `${SHIFT_HOURS} hours`;

// ── Internal helper ────────────────────────────────────────────────────────────

function toUTCDateStr(d: Date): string {
  return (
    d.getUTCFullYear() +
    "-" +
    String(d.getUTCMonth() + 1).padStart(2, "0") +
    "-" +
    String(d.getUTCDate()).padStart(2, "0")
  );
}

// ── Public API ─────────────────────────────────────────────────────────────────

/**
 * Returns the current business-date string (YYYY-MM-DD) in PST.
 * At or after 13:00 PST the business date has already rolled forward to the
 * next calendar day.
 */
export function currentBusinessDate(): string {
  const now = new Date();
  // Shift to PST (UTC+8)
  const pstMs = now.getTime() + 8 * 3_600_000;
  const pst = new Date(pstMs);

  // At/after 13:00 PST the next calendar date is the active business date
  if (pst.getUTCHours() >= 13) {
    return toUTCDateStr(new Date(pstMs + 86_400_000));
  }
  return toUTCDateStr(pst);
}

/**
 * Returns the UTC start timestamp of today's business day.
 * This is (yesterday-in-business-terms) at CUTOFF_HOUR_UTC:00 UTC.
 */
export function currentBusinessDayStart(): Date {
  return businessDayBounds(currentBusinessDate()).start;
}

/**
 * Given a calendar business-date string (YYYY-MM-DD), returns the exact UTC
 * [start, end] window for that business day.
 *
 *   start = (D-1) at CUTOFF_HOUR_UTC:00:00.000 UTC
 *   end   =  D    at CUTOFF_HOUR_UTC:00:00.000 UTC  −1 ms
 */
export function businessDayBounds(dateStr: string): { start: Date; end: Date } {
  const parts = dateStr.split("-").map(Number);
  const y = parts[0], m = parts[1], d = parts[2];
  const start = new Date(Date.UTC(y, m - 1, d - 1, CUTOFF_HOUR_UTC, 0, 0, 0));
  const end   = new Date(Date.UTC(y, m - 1, d,     CUTOFF_HOUR_UTC, 0, 0, 0) - 1);
  return { start, end };
}

/**
 * Converts optional calendar date strings into UTC Date range bounds using
 * the business-day cutoff.  Defaults to the last `defaultDays` business days.
 */
export function businessDateRange(
  fromStr: string | undefined,
  toStr: string | undefined,
  defaultDays = 30,
): { fromDate: Date; toDate: Date } {
  const todayBD = currentBusinessDate();

  const toDate = toStr
    ? businessDayBounds(toStr).end
    : businessDayBounds(todayBD).end;

  let fromDate: Date;
  if (fromStr) {
    fromDate = businessDayBounds(fromStr).start;
  } else {
    const [y, m, d] = todayBD.split("-").map(Number);
    const earliest = new Date(Date.UTC(y, m - 1, d - (defaultDays - 1)));
    fromDate = businessDayBounds(toUTCDateStr(earliest)).start;
  }

  return { fromDate, toDate };
}
