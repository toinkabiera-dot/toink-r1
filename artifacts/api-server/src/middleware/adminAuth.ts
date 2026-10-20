//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Request, Response, NextFunction } from "express";
import { and, eq, gt } from "drizzle-orm";
import { adminSessionsTable, db } from "@workspace/db";
import { verifyAdminToken, AdminTokenPayload } from "../lib/jwt";

// Extend Express Request so route handlers get type-safe req.admin
declare global {
  namespace Express {
    interface Request {
      admin?: AdminTokenPayload;
    }
  }
}

/** Verifies the Bearer admin JWT. Attaches payload to req.admin on success. */
export async function requireAdminAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const token = auth.slice(7);
  const payload = verifyAdminToken(token);
  if (!payload) {
    res.status(401).json({ error: "Invalid or expired admin token" });
    return;
  }

  try {
    const [session] = await db
      .select({ id: adminSessionsTable.id })
      .from(adminSessionsTable)
      .where(and(
        eq(adminSessionsTable.id, payload.sessionId),
        eq(adminSessionsTable.adminId, payload.adminId),
        eq(adminSessionsTable.isRevoked, false),
        gt(adminSessionsTable.expiresAt, new Date()),
      ))
      .limit(1);
    if (!session) {
      res.status(401).json({ error: "Admin session expired or revoked" });
      return;
    }
  } catch (err) {
    next(err);
    return;
  }

  req.admin = payload;
  next();
}

/** Must be used AFTER requireAdminAuth. Allows master admin only. */
export function requireMasterAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.admin?.accountType !== "master") {
    return res.status(403).json({ error: "Master admin access required" });
  }
  return next();
}
