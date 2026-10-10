//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Router } from "express";
import { eq } from "drizzle-orm";
import { db, stationsTable } from "@workspace/db";
import { CreateStationBody, UpdateStationBody } from "@workspace/api-zod";
import { sendPushNotification } from "../lib/fcm";
import { getFirebaseAuth } from "../lib/firebase-admin";
import { requireAdminAuth, requireMasterAdmin } from "../middleware/adminAuth";

const router = Router();

router.get("/stations", async (_req, res) => {
  const stations = await db.select({
    id: stationsTable.id,
    name: stationsTable.name,
    username: stationsTable.username,
    createdAt: stationsTable.createdAt,
    tokens: stationsTable.tokens,
  }).from(stationsTable);
  return res.json(stations);
});

router.post("/stations", requireAdminAuth, requireMasterAdmin, async (req, res) => {
  const parsed = CreateStationBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request body" });
  }
  const existing = await db.select().from(stationsTable).where(eq(stationsTable.username, parsed.data.username)).limit(1);
  if (existing[0]) {
    return res.status(400).json({ error: "Username already taken" });
  }
  // New stations always start with 365 tokens
  const [station] = await db.insert(stationsTable).values({ ...parsed.data, tokens: 365 }).returning({
    id: stationsTable.id,
    name: stationsTable.name,
    username: stationsTable.username,
    createdAt: stationsTable.createdAt,
    tokens: stationsTable.tokens,
  });
  sendPushNotification(
    "⛽ New Station Added",
    `Station "${station.name}" has been added to the system.`,
    { type: "new_station", stationId: String(station.id) },
  ).catch(() => {});

  // Sync to Firebase Auth — best-effort, Postgres is the source of truth
  try {
    const fbAuth = getFirebaseAuth();
    if (fbAuth) {
      await fbAuth.createUser({
        uid: `station-${station.id}`,
        email: `${parsed.data.username}@r1station.internal`,
        password: parsed.data.password,
        displayName: station.name,
      });
      console.info(`[Firebase] Station user created: station-${station.id}`);
    }
  } catch (err) {
    console.warn("[Firebase] Station user creation failed (non-fatal):", err);
  }

  return res.status(201).json(station);
});

router.get("/stations/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
  const stations = await db.select({
    id: stationsTable.id,
    name: stationsTable.name,
    username: stationsTable.username,
    createdAt: stationsTable.createdAt,
    tokens: stationsTable.tokens,
  }).from(stationsTable).where(eq(stationsTable.id, id)).limit(1);
  if (!stations[0]) return res.status(404).json({ error: "Station not found" });
  return res.json(stations[0]);
});

router.patch("/stations/:id", requireAdminAuth, async (req, res) => {
  const id = parseInt(String(req.params.id));
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
  const parsed = UpdateStationBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request body" });
  const [updated] = await db.update(stationsTable).set(parsed.data).where(eq(stationsTable.id, id)).returning({
    id: stationsTable.id,
    name: stationsTable.name,
    username: stationsTable.username,
    createdAt: stationsTable.createdAt,
    tokens: stationsTable.tokens,
  });
  if (!updated) return res.status(404).json({ error: "Station not found" });
  return res.json(updated);
});

router.delete("/stations/:id", requireAdminAuth, requireMasterAdmin, async (req, res) => {
  const id = parseInt(String(req.params.id));
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
  await db.delete(stationsTable).where(eq(stationsTable.id, id));
  return res.status(204).send();
});

export default router;
