//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Router } from "express";
import { addFCMToken, archiveNotification, getConfig, setFuelThreshold, getNotificationHistory, getNotificationImageMediaKey, hasFCMToken } from "../lib/fcm";
import { requireAdminAuth, requireMasterAdmin } from "../middleware/adminAuth";
import { getPostMediaFile, isAppStorageMediaKey } from "../lib/app-storage";

const router = Router();

/**
 * GET /notifications/feed?sinceId=<n>
 * Returns recent notification events (newest first) for the admin bell.
 * With sinceId, returns only events newer than that id.
 */
router.get("/notifications/feed", requireAdminAuth, async (req, res) => {
  const sinceIdRaw = req.query.sinceId;
  const sinceId = sinceIdRaw !== undefined && !Array.isArray(sinceIdRaw) ? Number(sinceIdRaw) : undefined;
  const view = req.query.view === undefined ? "active" : req.query.view;
  if ((sinceIdRaw !== undefined && (!Number.isSafeInteger(sinceId) || Number(sinceId) <= 0)) ||
      (view !== "active" && view !== "deleted")) {
    res.status(400).json({ error: "Invalid notification view or cursor." });
    return;
  }
  if (view === "deleted" && req.admin?.accountType !== "master") {
    res.status(403).json({ error: "Master admin access required." });
    return;
  }
  const items = await getNotificationHistory(
    sinceId !== undefined && Number.isFinite(sinceId) && sinceId > 0 ? sinceId : undefined,
    view,
  );
  return res.json({ items });
});

router.delete("/notifications/:notificationId", requireAdminAuth, requireMasterAdmin, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.notificationId) ? req.params.notificationId[0] : req.params.notificationId;
  const notificationId = Number(rawId);
  if (!Number.isSafeInteger(notificationId) || notificationId <= 0) {
    res.status(400).json({ error: "Invalid notification ID." });
    return;
  }
  if (!(await archiveNotification(notificationId))) {
    res.status(404).json({ error: "Notification not found." });
    return;
  }
  res.sendStatus(204);
});

router.get("/notifications/:notificationId/image", requireAdminAuth, async (req, res): Promise<void> => {
  const notificationId = Number(req.params.notificationId);
  if (!Number.isSafeInteger(notificationId) || notificationId <= 0) {
    res.status(400).json({ error: "Invalid notification ID." });
    return;
  }
  const mediaKey = await getNotificationImageMediaKey(notificationId);
  if (!mediaKey || !isAppStorageMediaKey(mediaKey)) {
    res.status(404).json({ error: "Notification image not found." });
    return;
  }
  try {
    const file = getPostMediaFile(mediaKey);
    const [metadata] = await file.getMetadata();
    const contentType = metadata.contentType ?? "";
    if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) {
      res.status(415).json({ error: "Unsupported notification image." });
      return;
    }
    res.setHeader("Content-Type", contentType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    file.createReadStream().on("error", () => res.destroy()).pipe(res);
    return;
  } catch {
    if (!res.headersSent) {
      res.status(404).json({ error: "Notification image not found." });
      return;
    }
    res.destroy();
    return;
  }
});

/**
 * POST /notifications/fcm-token
 * Admin browser calls this after receiving its FCM registration token.
 * Token is persisted so the server can send push messages to it.
 */
router.post("/notifications/fcm-token", requireAdminAuth, async (req, res) => {
  const { token } = req.body as { token?: string };
  if (!token || typeof token !== "string" || !token.trim()) {
    return res.status(400).json({ error: "token required" });
  }
  await addFCMToken(token.trim());
  return res.json({ ok: true });
});

/**
 * POST /notifications/fcm-token/status
 * Checks whether this browser's token is registered without returning the
 * server's stored token list.
 */
router.post("/notifications/fcm-token/status", requireAdminAuth, async (req, res) => {
  const { token } = req.body as { token?: string };
  if (!token || typeof token !== "string" || !token.trim()) {
    return res.status(400).json({ error: "token required" });
  }
  return res.json({ registered: await hasFCMToken(token.trim()) });
});

/**
 * GET /notifications/settings
 * Returns current notification configuration (threshold, registered token count).
 */
router.get("/notifications/settings", requireAdminAuth, async (_req, res) => {
  const cfg = await getConfig();
  return res.json({
    fuelThreshold: cfg.fuelThreshold,
    tokenCount: cfg.fcmTokens.length,
  });
});

/**
 * PUT /notifications/fuel-threshold
 * Admin updates the litre threshold below which a push alert fires.
 */
router.put("/notifications/fuel-threshold", requireAdminAuth, async (req, res) => {
  const value = Number(req.body.threshold);
  if (isNaN(value) || value < 0) {
    return res.status(400).json({ error: "threshold must be a non-negative number" });
  }
  await setFuelThreshold(value);
  return res.json({ ok: true, fuelThreshold: value });
});

export default router;
