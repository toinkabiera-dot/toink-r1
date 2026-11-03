//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Request, Response, NextFunction } from "express";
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
export function requireAdminAuth(req: Request, res: Response, next: NextFunction) {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authentication required" });
  }
  const token = auth.slice(7);
  const payload = verifyAdminToken(token);
  if (!payload) {
    return res.status(401).json({ error: "Invalid or expired admin token" });
  }
  req.admin = payload;
  return next();
}

/** Must be used AFTER requireAdminAuth. Allows master admin only. */
export function requireMasterAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.admin?.accountType !== "master") {
    return res.status(403).json({ error: "Master admin access required" });
  }
  return next();
}
