import { Router } from "express";
import { eq } from "drizzle-orm";
import { db, stationsTable } from "@workspace/db";
import { CreateStationBody, UpdateStationBody } from "@workspace/api-zod";
import { sendPushNotification } from "../lib/fcm";

const router = Router();

router.get("/stations", async (_req, res) => {
  const stations = await db.select({
    id: stationsTable.id,
    name: stationsTable.name,
    username: stationsTable.username,
    createdAt: stationsTable.createdAt,
  }).from(stationsTable);
  return res.json(stations);
});

router.post("/stations", async (req, res) => {
  const parsed = CreateStationBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request body" });
  }
  const existing = await db.select().from(stationsTable).where(eq(stationsTable.username, parsed.data.username)).limit(1);
  if (existing[0]) {
    return res.status(400).json({ error: "Username already taken" });
  }
  const [station] = await db.insert(stationsTable).values(parsed.data).returning({
    id: stationsTable.id,
    name: stationsTable.name,
    username: stationsTable.username,
    createdAt: stationsTable.createdAt,
  });
  sendPushNotification(
    "⛽ New Station Added",
    `Station "${station.name}" has been added to the system.`,
    { type: "new_station", stationId: String(station.id) },
  ).catch(() => {});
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
  }).from(stationsTable).where(eq(stationsTable.id, id)).limit(1);
  if (!stations[0]) return res.status(404).json({ error: "Station not found" });
  return res.json(stations[0]);
});

router.patch("/stations/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
  const parsed = UpdateStationBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid request body" });
  const [updated] = await db.update(stationsTable).set(parsed.data).where(eq(stationsTable.id, id)).returning({
    id: stationsTable.id,
    name: stationsTable.name,
    username: stationsTable.username,
    createdAt: stationsTable.createdAt,
  });
  if (!updated) return res.status(404).json({ error: "Station not found" });
  return res.json(updated);
});

router.delete("/stations/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });
  await db.delete(stationsTable).where(eq(stationsTable.id, id));
  return res.status(204).send();
});

export default router;
