import { Router } from "express";
import { addFCMToken, getConfig, setFuelThreshold } from "../lib/fcm";

const router = Router();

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
    fuelThreshold: cfg.fuelThreshold,
    tokenCount: cfg.fcmTokens.length,
  });
});

/**
 * PUT /notifications/fuel-threshold
 * Admin updates the litre threshold below which a push alert fires.
 */
router.put("/notifications/fuel-threshold", (req, res) => {
  const value = Number(req.body.threshold);
  if (isNaN(value) || value < 0) {
    return res.status(400).json({ error: "threshold must be a non-negative number" });
  }
  setFuelThreshold(value);
  return res.json({ ok: true, fuelThreshold: value });
});

export default router;
