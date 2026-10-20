// src/routes/notifications.ts
import { Router } from "express";

// mocks:virtual:fcm
var addFCMToken = async () => {
};
var archiveNotification = async (id) => {
  globalThis.__notificationAccessHarness.archivedIds.push(id);
  return true;
};
var getConfig = async () => ({ fuelThreshold: 500, fcmTokens: [] });
var setFuelThreshold = async () => {
};
var getNotificationHistory = async (_sinceId, view) => {
  globalThis.__notificationAccessHarness.views.push(view);
  return view === "deleted" ? [{ id: 17, title: "Archived item", body: "Archived", type: "test", timestamp: 1, deletedAt: 2 }] : [{ id: 18, title: "Active item", body: "Active", type: "test", timestamp: 3 }];
};
var getNotificationImageMediaKey = async () => null;
var hasFCMToken = async () => false;

// src/middleware/adminAuth.ts
import { and, eq, gt } from "drizzle-orm";
import { adminSessionsTable, db } from "@workspace/db";

// mocks:virtual:jwt
function verifyAdminToken(token) {
  if (token === "master" || token === "sub") {
    return { accountType: token === "master" ? "master" : "sub" };
  }
  return null;
}

// src/middleware/adminAuth.ts
async function requireAdminAuth(req, res, next) {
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
    const [session] = await db.select({ id: adminSessionsTable.id }).from(adminSessionsTable).where(and(
      eq(adminSessionsTable.id, payload.sessionId),
      eq(adminSessionsTable.adminId, payload.adminId),
      eq(adminSessionsTable.isRevoked, false),
      gt(adminSessionsTable.expiresAt, /* @__PURE__ */ new Date())
    )).limit(1);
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
function requireMasterAdmin(req, res, next) {
  if (req.admin?.accountType !== "master") {
    return res.status(403).json({ error: "Master admin access required" });
  }
  return next();
}

// mocks:virtual:app-storage
var getPostMediaFile = () => null;
var isAppStorageMediaKey = () => false;

// src/routes/notifications.ts
var router = Router();
router.get("/notifications/feed", requireAdminAuth, async (req, res) => {
  const sinceIdRaw = req.query.sinceId;
  const sinceId = sinceIdRaw !== void 0 && !Array.isArray(sinceIdRaw) ? Number(sinceIdRaw) : void 0;
  const view = req.query.view === void 0 ? "active" : req.query.view;
  if (sinceIdRaw !== void 0 && (!Number.isSafeInteger(sinceId) || Number(sinceId) <= 0) || view !== "active" && view !== "deleted") {
    res.status(400).json({ error: "Invalid notification view or cursor." });
    return;
  }
  if (view === "deleted" && req.admin?.accountType !== "master") {
    res.status(403).json({ error: "Master admin access required." });
    return;
  }
  const items = await getNotificationHistory(
    sinceId !== void 0 && Number.isFinite(sinceId) && sinceId > 0 ? sinceId : void 0,
    view
  );
  return res.json({ items });
});
router.delete("/notifications/:notificationId", requireAdminAuth, requireMasterAdmin, async (req, res) => {
  const rawId = Array.isArray(req.params.notificationId) ? req.params.notificationId[0] : req.params.notificationId;
  const notificationId = Number(rawId);
  if (!Number.isSafeInteger(notificationId) || notificationId <= 0) {
    res.status(400).json({ error: "Invalid notification ID." });
    return;
  }
  if (!await archiveNotification(notificationId)) {
    res.status(404).json({ error: "Notification not found." });
    return;
  }
  res.sendStatus(204);
});
router.get("/notifications/:notificationId/image", requireAdminAuth, async (req, res) => {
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
router.post("/notifications/fcm-token", requireAdminAuth, async (req, res) => {
  const { token } = req.body;
  if (!token || typeof token !== "string" || !token.trim()) {
    return res.status(400).json({ error: "token required" });
  }
  await addFCMToken(token.trim());
  return res.json({ ok: true });
});
router.post("/notifications/fcm-token/status", requireAdminAuth, async (req, res) => {
  const { token } = req.body;
  if (!token || typeof token !== "string" || !token.trim()) {
    return res.status(400).json({ error: "token required" });
  }
  return res.json({ registered: await hasFCMToken(token.trim()) });
});
router.get("/notifications/settings", requireAdminAuth, async (_req, res) => {
  const cfg = await getConfig();
  return res.json({
    fuelThreshold: cfg.fuelThreshold,
    tokenCount: cfg.fcmTokens.length
  });
});
router.put("/notifications/fuel-threshold", requireAdminAuth, async (req, res) => {
  const value = Number(req.body.threshold);
  if (isNaN(value) || value < 0) {
    return res.status(400).json({ error: "threshold must be a non-negative number" });
  }
  await setFuelThreshold(value);
  return res.json({ ok: true, fuelThreshold: value });
});
var notifications_default = router;
export {
  notifications_default as default
};
