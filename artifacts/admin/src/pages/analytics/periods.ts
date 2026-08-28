//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
export type PeriodFilter = "today" | "yesterday" | "weekly" | "monthly" | "customMonth" | "customRange";

export function philippinesToday(now = new Date()): string {
  const ph = new Date(now.getTime() + 8 * 3_600_000);
  if (ph.getUTCHours() >= 13) {
    ph.setUTCDate(ph.getUTCDate() + 1);
  }
  return `${ph.getUTCFullYear()}-${String(ph.getUTCMonth() + 1).padStart(2, "0")}-${String(ph.getUTCDate()).padStart(2, "0")}`;
}

export function shiftDate(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return shifted.toISOString().slice(0, 10);
}

function shiftMonth(monthValue: string, months: number): string {
  const [year, month] = monthValue.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1 + months, 1));
  return shifted.toISOString().slice(0, 7);
}

function monthBounds(monthValue: string): { from: string; to: string } {
  const [year, month] = monthValue.split("-").map(Number);
  const from = new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10);
  const to = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return { from, to };
}

export function formatDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function resolvePeriod({
  periodFilter,
  periodOffset,
  customMonth,
  customFrom,
  customTo,
  now = new Date(),
}: {
  periodFilter: PeriodFilter;
  periodOffset: number;
  customMonth: string;
  customFrom: string;
  customTo: string;
  now?: Date;
}): { from: string; to: string; granularity: "day" } {
  const today = philippinesToday(now);
  if (periodFilter === "today") {
    const date = shiftDate(today, periodOffset);
    return { from: date, to: date, granularity: "day" };
  }
  if (periodFilter === "yesterday") {
    const date = shiftDate(today, -1 + periodOffset);
    return { from: date, to: date, granularity: "day" };
  }
  if (periodFilter === "weekly") {
    const end = shiftDate(today, periodOffset * 7);
    return { from: shiftDate(end, -6), to: end, granularity: "day" };
  }
  if (periodFilter === "monthly") {
    return { ...monthBounds(shiftMonth(today.slice(0, 7), periodOffset)), granularity: "day" };
  }
  if (periodFilter === "customMonth") {
    return { ...monthBounds(shiftMonth(customMonth, periodOffset)), granularity: "day" };
  }
  if (customFrom && customTo && customFrom <= customTo) {
    const durationDays = Math.round((Date.parse(`${customTo}T00:00:00Z`) - Date.parse(`${customFrom}T00:00:00Z`)) / 86_400_000) + 1;
    const shift = periodOffset * durationDays;
    return { from: shiftDate(customFrom, shift), to: shiftDate(customTo, shift), granularity: "day" };
  }
  return { from: today, to: today, granularity: "day" };
}