//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Router } from "express";
import { eq, and, desc, gte, lte, SQL } from "drizzle-orm";
import { businessDateRange } from "../lib/cutoff";
import {
  db,
  fuelLevelsTable,
  stationTankSettingsTable,
  stationsTable,
  staffTable,
} from "@workspace/db";
import { sendPushNotification, getFuelThreshold } from "../lib/fcm";

const router = Router();

const SHIFTS = ["06:00-13:00", "13:00-17:30", "17:30-06:00"] as const;
type Shift = (typeof SHIFTS)[number];

function getPreviousShift(shift: Shift, shiftDate: string): { shift: Shift; shiftDate: string } {
  const idx = SHIFTS.indexOf(shift);
  if (idx === 0) {
    // Shift 1 (06:00-13:00): previous is Shift 3 (17:30-06:00) of prior day
    const d = new Date(shiftDate + "T00:00:00");
    d.setDate(d.getDate() - 1);
    const prev = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return { shift: SHIFTS[2], shiftDate: prev };
  }
  return { shift: SHIFTS[idx - 1], shiftDate };
}

// ── Station endpoints ─────────────────────────────────────────────────────────

// POST /fuel-levels/batch — save one full shift (all 3 fuel types)
// Optional: pass `oldShift` to delete the previous slot when the shift label changes.
router.post("/fuel-levels/batch", async (req, res) => {
  const { stationId, staffId, shift, shiftDate, entries, oldShift } = req.body;
  if (!stationId || !staffId || !shift || !shiftDate || !Array.isArray(entries) || !entries.length) {
    return res.status(400).json({ error: "Missing required fields" });
  }
  if (!SHIFTS.includes(shift)) {
    return res.status(400).json({ error: "Invalid shift value" });
  }

  // If shift label changed, wipe the old slot entirely first
  if (oldShift && SHIFTS.includes(oldShift) && oldShift !== shift) {
    await db.delete(fuelLevelsTable).where(
      and(
        eq(fuelLevelsTable.stationId, stationId),
        eq(fuelLevelsTable.shiftDate, shiftDate),
        eq(fuelLevelsTable.shift, oldShift),
      )
    );
  }

  const saved = [];
  for (const entry of entries) {
    const { fuelType, beginningLevel, dischargeLevel, sales, actualEnding } = entry;
    if (!fuelType || beginningLevel == null || sales == null || actualEnding == null) continue;
    const discharge = Number(dischargeLevel ?? 0);
    const calculated = Math.max(0, Number(beginningLevel) + discharge - Number(sales));

    // Upsert: delete existing entry for same station/shift/date/fuelType
    await db.delete(fuelLevelsTable).where(
      and(
        eq(fuelLevelsTable.stationId, stationId),
        eq(fuelLevelsTable.shift, shift),
        eq(fuelLevelsTable.shiftDate, shiftDate),
        eq(fuelLevelsTable.fuelType, fuelType)
      )
    );

    const [row] = await db
      .insert(fuelLevelsTable)
      .values({
        stationId,
        staffId,
        shift,
        shiftDate,
        fuelType,
        beginningLevel: Number(beginningLevel),
        dischargeLevel: discharge,
        sales: Number(sales),
        calculatedEnding: calculated,
        actualEnding: Number(actualEnding),
        variance: Number(actualEnding) - calculated,
      })
      .returning();
    saved.push(row);
  }

  // Check if any fuel type dropped below the admin-configured threshold
  const threshold = await getFuelThreshold();
  const lowEntries = saved.filter((r) => r.actualEnding < threshold);
  if (lowEntries.length > 0) {
    const list = lowEntries.map((r) => `${r.fuelType}: ${r.actualEnding}L`).join(", ");
    sendPushNotification(
      "⚠️ Low Fuel Level Alert",
      `Fuel below ${threshold}L threshold at station #${stationId}: ${list}`,
      { type: "fuel_low", stationId: String(stationId) },
    ).catch(() => {});
  }

  return res.json({ saved });
});

// GET /fuel-levels/station/:stationId/previous-ending — auto-fill beginning levels for next shift
router.get("/fuel-levels/station/:stationId/previous-ending", async (req, res) => {
  const stationId = parseInt(req.params.stationId);
  if (isNaN(stationId)) return res.status(400).json({ error: "Invalid stationId" });

  const { shift, shiftDate } = req.query as { shift?: string; shiftDate?: string };
  if (!shift || !shiftDate) return res.status(400).json({ error: "shift and shiftDate required" });
  if (!SHIFTS.includes(shift as Shift)) return res.status(400).json({ error: "Invalid shift" });

  const { shift: prevShift, shiftDate: prevDate } = getPreviousShift(shift as Shift, shiftDate);

  const rows = await db
    .select()
    .from(fuelLevelsTable)
    .where(
      and(
        eq(fuelLevelsTable.stationId, stationId),
        eq(fuelLevelsTable.shift, prevShift),
        eq(fuelLevelsTable.shiftDate, prevDate)
      )
    );

  const result: Record<string, number | null> = { unleaded: null, diesel: null, premium: null };
  for (const row of rows) {
    result[row.fuelType] = row.actualEnding;
  }
  return res.json(result);
});

// GET /fuel-levels/station/:stationId/history — full shift history
// Optional query params: startDate, endDate (YYYY-MM-DD), limit (default 150, max 1000)
router.get("/fuel-levels/station/:stationId/history", async (req, res) => {
  const stationId = parseInt(req.params.stationId);
  if (isNaN(stationId)) return res.status(400).json({ error: "Invalid stationId" });

  const { startDate, endDate, limit: limitParam } = req.query as {
    startDate?: string; endDate?: string; limit?: string;
  };
  const limit = Math.min(1000, Math.max(1, parseInt(limitParam ?? "150") || 150));

  const conditions: SQL[] = [eq(fuelLevelsTable.stationId, stationId)];
  if (startDate) conditions.push(gte(fuelLevelsTable.shiftDate, startDate));
  if (endDate)   conditions.push(lte(fuelLevelsTable.shiftDate, endDate));

  const rows = await db
    .select({
      id: fuelLevelsTable.id,
      stationId: fuelLevelsTable.stationId,
      staffId: fuelLevelsTable.staffId,
      shift: fuelLevelsTable.shift,
      shiftDate: fuelLevelsTable.shiftDate,
      fuelType: fuelLevelsTable.fuelType,
      beginningLevel: fuelLevelsTable.beginningLevel,
      dischargeLevel: fuelLevelsTable.dischargeLevel,
      sales: fuelLevelsTable.sales,
      calculatedEnding: fuelLevelsTable.calculatedEnding,
      actualEnding: fuelLevelsTable.actualEnding,
      variance: fuelLevelsTable.variance,
      createdAt: fuelLevelsTable.createdAt,
      staffName: staffTable.fullName,
    })
    .from(fuelLevelsTable)
    .leftJoin(staffTable, eq(fuelLevelsTable.staffId, staffTable.id))
    .where(and(...conditions))
    .orderBy(desc(fuelLevelsTable.createdAt))
    .limit(limit);

  return res.json(rows);
});

// ── Admin endpoints ───────────────────────────────────────────────────────────

// GET /admin/fuel-levels/overview — current fuel level overview for all stations
router.get("/admin/fuel-levels/overview", async (req, res) => {
  const stations = await db.select().from(stationsTable);

  const results = await Promise.all(
    stations.map(async (station) => {
      const settingsRows = await db
        .select()
        .from(stationTankSettingsTable)
        .where(eq(stationTankSettingsTable.stationId, station.id))
        .limit(1);
      const ts = settingsRows[0];
      const tankSettings = {
        unleadedLimit: ts?.unleadedLimit ?? 6000,
        dieselLimit: ts?.dieselLimit ?? 6000,
        premiumLimit: ts?.premiumLimit ?? 6000,
      };

      const currentLevels: Record<string, number | null> = { unleaded: null, diesel: null, premium: null };
      const lastUpdated: Record<string, string | null> = { unleaded: null, diesel: null, premium: null };

      for (const ft of ["unleaded", "diesel", "premium"] as const) {
        const latest = await db
          .select()
          .from(fuelLevelsTable)
          .where(and(eq(fuelLevelsTable.stationId, station.id), eq(fuelLevelsTable.fuelType, ft)))
          .orderBy(desc(fuelLevelsTable.createdAt))
          .limit(1);
        if (latest[0]) {
          currentLevels[ft] = latest[0].actualEnding;
          lastUpdated[ft] = latest[0].createdAt?.toISOString?.() ?? null;
        }
      }

      return { stationId: station.id, stationName: station.name, tankSettings, currentLevels, lastUpdated };
    })
  );

  return res.json(results);
});

// GET /admin/fuel-levels/station/:stationId/chart — 30-day history for chart
router.get("/admin/fuel-levels/station/:stationId/chart", async (req, res) => {
  const stationId = parseInt(req.params.stationId);
  if (isNaN(stationId)) return res.status(400).json({ error: "Invalid stationId" });

  const { fuelType } = req.query as { fuelType?: string };

  // Use PH business-day cutoff for the look-back window (admin only)
  const thirtyDaysAgo = businessDateRange(undefined, undefined, 30).fromDate;

  const conditions: SQL<unknown>[] = [
    eq(fuelLevelsTable.stationId, stationId),
    gte(fuelLevelsTable.createdAt, thirtyDaysAgo),
  ];
  if (fuelType && ["unleaded", "diesel", "premium"].includes(fuelType)) {
    conditions.push(eq(fuelLevelsTable.fuelType, fuelType as "unleaded" | "diesel" | "premium"));
  }

  const rows = await db
    .select({
      shiftDate: fuelLevelsTable.shiftDate,
      shift: fuelLevelsTable.shift,
      fuelType: fuelLevelsTable.fuelType,
      actualEnding: fuelLevelsTable.actualEnding,
      sales: fuelLevelsTable.sales,
      variance: fuelLevelsTable.variance,
      createdAt: fuelLevelsTable.createdAt,
    })
    .from(fuelLevelsTable)
    .where(and(...conditions))
    .orderBy(fuelLevelsTable.shiftDate, fuelLevelsTable.shift, fuelLevelsTable.fuelType);

  return res.json(rows);
});

// GET /admin/tank-settings/:stationId — get tank limits
router.get("/admin/tank-settings/:stationId", async (req, res) => {
  const stationId = parseInt(req.params.stationId);
  if (isNaN(stationId)) return res.status(400).json({ error: "Invalid stationId" });

  const rows = await db
    .select()
    .from(stationTankSettingsTable)
    .where(eq(stationTankSettingsTable.stationId, stationId))
    .limit(1);

  if (rows[0]) return res.json(rows[0]);
  return res.json({ stationId, unleadedLimit: 6000, dieselLimit: 6000, premiumLimit: 6000 });
});

// PUT /admin/tank-settings/:stationId — update tank limits
router.put("/admin/tank-settings/:stationId", async (req, res) => {
  const stationId = parseInt(req.params.stationId);
  if (isNaN(stationId)) return res.status(400).json({ error: "Invalid stationId" });

  const unleadedLimit = Number(req.body.unleadedLimit);
  const dieselLimit = Number(req.body.dieselLimit);
  const premiumLimit = Number(req.body.premiumLimit);

  if (!unleadedLimit || !dieselLimit || !premiumLimit) {
    return res.status(400).json({ error: "All three limits are required" });
  }

  const existing = await db
    .select()
    .from(stationTankSettingsTable)
    .where(eq(stationTankSettingsTable.stationId, stationId))
    .limit(1);

  if (existing[0]) {
    const [updated] = await db
      .update(stationTankSettingsTable)
      .set({ unleadedLimit, dieselLimit, premiumLimit, updatedAt: new Date() })
      .where(eq(stationTankSettingsTable.stationId, stationId))
      .returning();
    return res.json(updated);
  } else {
    const [created] = await db
      .insert(stationTankSettingsTable)
      .values({ stationId, unleadedLimit, dieselLimit, premiumLimit })
      .returning();
    return res.json(created);
  }
});

// GET /admin/fuel-levels/export — CSV download
router.get("/admin/fuel-levels/export", async (req, res) => {
  const { stationId } = req.query as { stationId?: string };

  const whereClause = stationId && !isNaN(parseInt(stationId))
    ? eq(fuelLevelsTable.stationId, parseInt(stationId))
    : undefined;

  const rows = await db
    .select({
      id: fuelLevelsTable.id,
      stationName: stationsTable.name,
      staffName: staffTable.fullName,
      shift: fuelLevelsTable.shift,
      shiftDate: fuelLevelsTable.shiftDate,
      fuelType: fuelLevelsTable.fuelType,
      beginningLevel: fuelLevelsTable.beginningLevel,
      dischargeLevel: fuelLevelsTable.dischargeLevel,
      sales: fuelLevelsTable.sales,
      calculatedEnding: fuelLevelsTable.calculatedEnding,
      actualEnding: fuelLevelsTable.actualEnding,
      variance: fuelLevelsTable.variance,
      createdAt: fuelLevelsTable.createdAt,
    })
    .from(fuelLevelsTable)
    .leftJoin(stationsTable, eq(fuelLevelsTable.stationId, stationsTable.id))
    .leftJoin(staffTable, eq(fuelLevelsTable.staffId, staffTable.id))
    .where(whereClause)
    .orderBy(desc(fuelLevelsTable.createdAt))
    .limit(50000);

  const header = "ID,Station,Staff,Shift,Date,Fuel Type,Beginning (L),Discharge (L),Sales (L),Calc. Ending (L),Actual Ending (L),Variance (L),Timestamp";
  const csvRows = rows.map(
    (r) =>
      `${r.id},"${r.stationName ?? ""}","${r.staffName ?? ""}","${r.shift}","${r.shiftDate}","${r.fuelType}",${r.beginningLevel},${r.dischargeLevel},${r.sales},${r.calculatedEnding},${r.actualEnding},${r.variance},"${r.createdAt?.toISOString?.() ?? ""}"`
  );

  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="fuel-levels-${new Date().toISOString().split("T")[0]}.csv"`);
  return res.send([header, ...csvRows].join("\n"));
});

export default router;
