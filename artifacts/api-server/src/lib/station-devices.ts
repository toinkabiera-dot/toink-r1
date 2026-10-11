import { and, eq, gt } from "drizzle-orm";
import { db, stationSessionsTable, stationDevicesTable } from "@workspace/db";

/** Device IDs with a valid, unrevoked station session right now. */
export async function getConnectedStationDeviceIds(
  stationId: number,
  now = new Date(),
): Promise<Set<string>> {
  const sessions = await db
    .select({ deviceId: stationSessionsTable.deviceId })
    .from(stationSessionsTable)
    .where(
      and(
        eq(stationSessionsTable.stationId, stationId),
        eq(stationSessionsTable.isRevoked, false),
        gt(stationSessionsTable.expiresAt, now),
      ),
    );

  return new Set(sessions.map((session) => session.deviceId).filter((deviceId) => deviceId !== "unknown"));
}

export async function deactivateStationDevice(stationId: number, deviceId: string): Promise<void> {
  await db
    .update(stationDevicesTable)
    .set({ isActive: false })
    .where(
      and(
        eq(stationDevicesTable.stationId, stationId),
        eq(stationDevicesTable.deviceId, deviceId),
      ),
    );
}
