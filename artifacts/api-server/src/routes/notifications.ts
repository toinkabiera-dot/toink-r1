//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Router } from "express";
import { addFCMToken, getConfig, getNotificationHistory } from "../lib/fcm";
import { requireAdminAuth } from "../middleware/adminAuth";

const router = Router();

/**
 * GET /notifications/feed?sinceId=<n>
 * Returns recent notification events (newest first) for the admin bell.
 * With sinceId, returns only events newer than that id.
 */
router.get("/notifications/feed", requireAdminAuth, (req, res) => {
  const sinceIdRaw = req.query.sinceId;
  const sinceId = sinceIdRaw !== undefined ? Number(sinceIdRaw) : undefined;
  const items = getNotificationHistory(
    sinceId !== undefined && Number.isFinite(sinceId) && sinceId > 0 ? sinceId : undefined,
  );
  return res.json({ items });
});

/**
 * POST /notifications/fcm-token
 * Admin browser calls this after receiving its FCM registration token.
 * Token is persisted so the server can send push messages to it.
 */
router.post("/notifications/fcm-token", (req, res) => {
  const { token } = req.body as { token?: string };
  if (!token || typeof token !== "string" || !token.trim()) {
    return res.status(400).json({ error: "token required" });
  }
  addFCMToken(token.trim());
  return res.json({ ok: true });
});

/**
 * GET /notifications/settings
 * Returns current notification configuration (threshold, registered token count).
 */
router.get("/notifications/settings", (_req, res) => {
  const cfg = getConfig();
  return res.json({
    tokenCount: cfg.fcmTokens.length,
  });
});

export default router;
