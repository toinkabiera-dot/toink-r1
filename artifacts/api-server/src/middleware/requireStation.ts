//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Request, Response, NextFunction } from "express";
import { and, eq, gt } from "drizzle-orm";
import { db, stationSessionsTable } from "@workspace/db";
import { verifyStationToken, StationTokenPayload } from "../lib/jwt";

// Augment Express Request so TypeScript knows about the verified fields
declare global {
  namespace Express {
    interface Request {
      /** The station ID extracted from the verified JWT — never from the request body. */
      verifiedStation?: StationTokenPayload;
    }
  }
}

/**
 * Middleware that enforces a valid signed station JWT on the request.
 *
 * On success: attaches req.verifiedStation = { stationId, stationName }
 * On failure: responds 401 immediately — the handler never runs.
 *
 * The stationId in req.verifiedStation is cryptographically guaranteed to be
 * the station that logged in. Handlers MUST use this value for all writes and
 * MUST NOT trust any stationId supplied in the request body.
 */
export async function requireStation(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers["authorization"];
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or malformed Authorization header" });
    return;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  const payload = verifyStationToken(token);

  if (!payload) {
    res.status(401).json({ error: "Invalid or expired station token" });
    return;
  }

  try {
    const [session] = await db
      .select({ id: stationSessionsTable.id })
      .from(stationSessionsTable)
      .where(and(
        eq(stationSessionsTable.id, payload.sessionId),
        eq(stationSessionsTable.stationId, payload.stationId),
        eq(stationSessionsTable.isRevoked, false),
        gt(stationSessionsTable.expiresAt, new Date()),
      ))
      .limit(1);
    if (!session) {
      res.status(401).json({ error: "Station session expired or revoked" });
      return;
    }
  } catch (err) {
    next(err);
    return;
  }

  req.verifiedStation = payload;
  next();
}
