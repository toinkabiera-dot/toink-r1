//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Router } from "express";
import { and, eq, ne } from "drizzle-orm";
import { db, staffTable } from "@workspace/db";
import { CreateStaffBody, UpdateStaffBody } from "@workspace/api-zod";

const router = Router();

router.get("/stations/:stationId/staff", async (req, res) => {
  const stationId = parseInt(req.params.stationId);
  if (isNaN(stationId)) return res.status(400).json({ error: "Invalid stationId" });
  const staffList = await db.select({
    id: staffTable.id,
    stationId: staffTable.stationId,
    fullName: staffTable.fullName,
    active: staffTable.active,
    createdAt: staffTable.createdAt,
  }).from(staffTable).where(eq(staffTable.stationId, stationId));
  return res.json(staffList);
});

router.post("/stations/:stationId/staff", async (req, res) => {
  const stationId = parseInt(req.params.stationId);
  if (isNaN(stationId)) return res.status(400).json({ error: "Invalid stationId" });
  const parsed = CreateStaffBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request body" });

  // Enforce PIN uniqueness within the station
  const [existing] = await db
    .select({ id: staffTable.id })
    .from(staffTable)
    .where(and(eq(staffTable.stationId, stationId), eq(staffTable.pinCode, parsed.data.pinCode)))
    .limit(1);
  if (existing) return res.status(409).json({ error: "PIN already taken" });

  const [staff] = await db.insert(staffTable).values({ ...parsed.data, stationId }).returning({
    id: staffTable.id,
    stationId: staffTable.stationId,
    fullName: staffTable.fullName,
    active: staffTable.active,
    createdAt: staffTable.createdAt,
  });
  return res.status(201).json(staff);
});

router.patch("/staff/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
  const parsed = UpdateStaffBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request body" });

  // If a new PIN is being set, check it isn't already used by another staff at this station
  if (parsed.data.pinCode) {
    const [current] = await db.select({ stationId: staffTable.stationId }).from(staffTable).where(eq(staffTable.id, id)).limit(1);
    if (current) {
      const [conflict] = await db
        .select({ id: staffTable.id })
        .from(staffTable)
        .where(and(eq(staffTable.stationId, current.stationId), eq(staffTable.pinCode, parsed.data.pinCode), ne(staffTable.id, id)))
        .limit(1);
      if (conflict) return res.status(409).json({ error: "PIN already taken" });
    }
  }

  const [updated] = await db.update(staffTable).set(parsed.data).where(eq(staffTable.id, id)).returning({
    id: staffTable.id,
    stationId: staffTable.stationId,
    fullName: staffTable.fullName,
    active: staffTable.active,
    createdAt: staffTable.createdAt,
  });
  if (!updated) return res.status(404).json({ error: "Staff not found" });
  return res.json(updated);
});

router.delete("/staff/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
  await db.delete(staffTable).where(eq(staffTable.id, id));
  return res.status(204).send();
});

export default router;
