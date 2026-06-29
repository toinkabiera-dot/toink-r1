import { Router } from "express";
import { eq, and } from "drizzle-orm";
import { db, stationsTable, staffTable } from "@workspace/db";
import { StationLoginBody, AdminLoginBody, VerifyPinBody } from "@workspace/api-zod";

const router = Router();

const ADMIN_USERNAME = "admin";
const ADMIN_PASSWORD = "09099252884";

router.post("/auth/station-login", async (req, res) => {
  const parsed = StationLoginBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request body" });
  }
  const { username, password } = parsed.data;
  const station = await db
    .select()
    .from(stationsTable)
    .where(eq(stationsTable.username, username))
    .limit(1);
  if (!station[0] || station[0].password !== password) {
    return res.status(401).json({ error: "Invalid username or password" });
  }
  const { password: _pw, ...safeStation } = station[0];
  return res.json({
    station: {
      id: safeStation.id,
      name: safeStation.name,
      username: safeStation.username,
      createdAt: safeStation.createdAt,
    },
    token: `station-${safeStation.id}-token`,
  });
});

router.post("/auth/admin-login", async (req, res) => {
  const parsed = AdminLoginBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request body" });
  }
  const { username, password } = parsed.data;
  if (username !== ADMIN_USERNAME || password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: "Invalid admin credentials" });
  }
  return res.json({ token: "admin-token" });
});

router.post("/auth/verify-pin", async (req, res) => {
  const parsed = VerifyPinBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request body" });
  }
  const { stationId, pin } = parsed.data;
  const staffList = await db
    .select()
    .from(staffTable)
    .where(and(eq(staffTable.stationId, stationId), eq(staffTable.pinCode, pin), eq(staffTable.active, true)))
    .limit(1);
  if (!staffList[0]) {
    return res.status(401).json({ error: "Invalid PIN" });
  }
  const staff = staffList[0];
  return res.json({
    valid: true,
    staff: {
      id: staff.id,
      stationId: staff.stationId,
      fullName: staff.fullName,
      active: staff.active,
      createdAt: staff.createdAt,
    },
  });
});

export default router;
