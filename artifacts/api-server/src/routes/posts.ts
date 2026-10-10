// R1 Loyalty customer social feed.
import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { Router } from "express";
import {
  AdminCreatePostBody,
  AdminDeleteUnusedPostMediaBody,
  AdminUploadPostMediaBody,
  AdminUpdatePostBody,
  PublicCreatePostCommentBody,
  PublicSetPostLikeBody,
} from "@workspace/api-zod";
import {
  db,
  socialPostCommentsTable,
  socialPostLikesTable,
  socialPostsTable,
} from "@workspace/db";
import { requireAdminAuth, requireMasterAdmin } from "../middleware/adminAuth";
import { requireStation } from "../middleware/requireStation";
import {
  activateAndroidApkRelease,
  ANDROID_APK_CONTENT_TYPE,
  ANDROID_APK_MAX_BYTES,
  AndroidApkValidationError,
  createPostMediaUploadTicket,
  getAndroidApkRelease,
  getPostMediaFile,
  isAppStorageMediaKey,
  validateAndroidApkUpload,
} from "../lib/app-storage";
import { getFirebaseStorageBucket } from "../lib/firebase-admin";
import { logger } from "../lib/logger";

const router = Router();
const MAX_MEDIA_BYTES = 100 * 1024 * 1024;
const MAX_POSTS = 60;
const MAX_COMMENTS_PER_POST = 100;
const COMMENT_WINDOW_MS = 10 * 60 * 1000;
const MAX_COMMENTS_PER_WINDOW = 5;
const ADMIN_ANDROID_APK_MEDIA_KEY = "/objects/uploads/5102a943-b112-49dd-aaf8-855267bd2962";
const POS_ANDROID_APK_MEDIA_KEY = "/objects/uploads/c21d440c-3aad-4d1a-8ab5-4e083a291f3e";
const POS_ANDROID_APK_VERSION = "1.0.0";
const APK_DOWNLOAD_TICKET_TTL_MS = 5 * 60 * 1000;
const apkDownloadTickets = new Map<string, { mediaKey: string; filename: string; expiresAt: number }>();

function issueApkDownloadTicket(mediaKey: string, filename: string) {
  const now = Date.now();
  for (const [ticket, value] of apkDownloadTickets) {
    if (value.expiresAt <= now) apkDownloadTickets.delete(ticket);
  }
  const ticket = randomUUID();
  apkDownloadTickets.set(ticket, {
    mediaKey,
    filename,
    expiresAt: now + APK_DOWNLOAD_TICKET_TTL_MS,
  });
  return `/api/app-updates/android-apk?ticket=${encodeURIComponent(ticket)}`;
}
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MEDIA_KEY_PATTERN =
  /^(?:social-posts\/[0-9a-f-]{36}\.(?:jpg|png|webp|gif|mp4|webm|mov)|\/objects\/uploads\/[0-9a-f-]{36})$/i;

const supportedMediaTypes: Record<string, { type: "image" | "video"; extension: string }> = {
  "image/jpeg": { type: "image", extension: "jpg" },
  "image/png": { type: "image", extension: "png" },
  "image/webp": { type: "image", extension: "webp" },
  "image/gif": { type: "image", extension: "gif" },
  "video/mp4": { type: "video", extension: "mp4" },
  "video/webm": { type: "video", extension: "webm" },
  "video/quicktime": { type: "video", extension: "mov" },
};

type PostInput = {
  postType: "post" | "reminder";
  content: string;
  mediaKey: string | null;
  mediaType: "image" | "video" | null;
};

function getMediaFile(mediaKey: string) {
  if (isAppStorageMediaKey(mediaKey)) {
    return getPostMediaFile(mediaKey);
  }
  return getFirebaseStorageBucket()?.file(mediaKey) ?? null;
}

function positiveId(raw: string): number | null {
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function routePostId(raw: string | string[] | undefined): number | null {
  return typeof raw === "string" ? positiveId(raw) : null;
}

async function getPostCounts(postIds: number[]) {
  if (postIds.length === 0) {
    return { likes: new Map<number, number>(), comments: new Map<number, number>() };
  }

  const [likeRows, commentRows] = await Promise.all([
    db
      .select({
        postId: socialPostLikesTable.postId,
        count: sql<number>`count(*)::int`,
      })
      .from(socialPostLikesTable)
      .where(inArray(socialPostLikesTable.postId, postIds))
      .groupBy(socialPostLikesTable.postId),
    db
      .select({
        postId: socialPostCommentsTable.postId,
        count: sql<number>`count(*)::int`,
      })
      .from(socialPostCommentsTable)
      .where(inArray(socialPostCommentsTable.postId, postIds))
      .groupBy(socialPostCommentsTable.postId),
  ]);

  return {
    likes: new Map(likeRows.map((row) => [row.postId, row.count])),
    comments: new Map(commentRows.map((row) => [row.postId, row.count])),
  };
}

function postMediaUrl(postId: number, mediaKey: string | null) {
  return mediaKey ? `/api/public/posts/${postId}/media` : null;
}

function validatePostContent(input: PostInput): string | null {
  const content = input.content.trim();
  if (!content && !input.mediaKey) return "Add text or attach an image/video.";
  if (input.postType === "reminder" && !content) {
    return "A reminder needs a message.";
  }
  if ((input.mediaKey === null) !== (input.mediaType === null)) {
    return "Media file and media type must be set together.";
  }
  if (input.mediaKey && !MEDIA_KEY_PATTERN.test(input.mediaKey)) {
    return "The uploaded media reference is invalid.";
  }
  if (input.mediaKey && input.mediaType) {
    if (!isAppStorageMediaKey(input.mediaKey)) {
      const extension = input.mediaKey.split(".").at(-1)?.toLowerCase();
      const isImage = ["jpg", "png", "webp", "gif"].includes(extension ?? "");
      const isVideo = ["mp4", "webm", "mov"].includes(extension ?? "");
      if ((input.mediaType === "image" && !isImage) || (input.mediaType === "video" && !isVideo)) {
        return "The media type does not match the uploaded file.";
      }
    }
  }
  return null;
}

async function uploadedMediaIsAvailable(
  mediaKey: string | null,
  mediaType: "image" | "video" | null,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (!mediaKey) return { ok: true };

  try {
    const file = getMediaFile(mediaKey);
    if (!file) {
      return { ok: false, status: 503, error: "Post media storage is unavailable." };
    }
    const [exists] = await file.exists();
    if (!exists) {
      return { ok: false, status: 400, error: "Upload the selected media again before publishing." };
    }
    const [metadata] = await file.getMetadata();
    const size = Number(metadata.size ?? 0);
    if (!Number.isSafeInteger(size) || size <= 0) {
      return { ok: false, status: 400, error: "The uploaded media file is empty or unreadable." };
    }
    if (size > MAX_MEDIA_BYTES) {
      await file.delete({ ignoreNotFound: true }).catch(() => {});
      return { ok: false, status: 413, error: "Media files must be 100 MB or smaller." };
    }
    const contentType = metadata.contentType ?? "";
    const storedAsImage = contentType.startsWith("image/");
    const storedAsVideo = contentType.startsWith("video/");
    if ((mediaType === "image" && !storedAsImage) || (mediaType === "video" && !storedAsVideo)) {
      return { ok: false, status: 400, error: "The uploaded media does not match its selected type." };
    }
    return { ok: true };
  } catch (error) {
    logger.error({ err: error }, "Could not verify uploaded social post media");
    return { ok: false, status: 503, error: "Could not verify the uploaded media. Try again." };
  }
}

async function deleteMediaIfUnused(mediaKey: string | null) {
  if (!mediaKey) return;
  const references = await db
    .select({ id: socialPostsTable.id })
    .from(socialPostsTable)
    .where(eq(socialPostsTable.mediaKey, mediaKey))
    .limit(1);
  if (references.length > 0) return;

  try {
    const file = getMediaFile(mediaKey);
    if (!file) return;
    await file.delete({ ignoreNotFound: true });
  } catch (error) {
    logger.warn({ err: error, mediaKey }, "Unused social post media could not be removed");
  }
}

async function adminPostResponse(post: typeof socialPostsTable.$inferSelect) {
  const counts = await getPostCounts([post.id]);
  return {
    ...post,
    mediaUrl: postMediaUrl(post.id, post.mediaKey),
    likeCount: counts.likes.get(post.id) ?? 0,
    commentCount: counts.comments.get(post.id) ?? 0,
  };
}

router.get("/admin/posts", requireAdminAuth, async (_req, res) => {
  const posts = await db
    .select()
    .from(socialPostsTable)
    .orderBy(desc(socialPostsTable.createdAt))
    .limit(200);
  const counts = await getPostCounts(posts.map((post) => post.id));
  return res.json(
    posts.map((post) => ({
      ...post,
      mediaUrl: postMediaUrl(post.id, post.mediaKey),
      likeCount: counts.likes.get(post.id) ?? 0,
      commentCount: counts.comments.get(post.id) ?? 0,
    })),
  );
});

router.post("/admin/posts", requireAdminAuth, async (req, res) => {
  const parsed = AdminCreatePostBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid post." });
  }
  const input = parsed.data as PostInput;
  const invalid = validatePostContent(input);
  if (invalid) return res.status(400).json({ error: invalid });
  const mediaCheck = await uploadedMediaIsAvailable(input.mediaKey, input.mediaType);
  if (!mediaCheck.ok) return res.status(mediaCheck.status).json({ error: mediaCheck.error });

  const [created] = await db
    .insert(socialPostsTable)
    .values({
      postType: input.postType,
      content: input.content.trim(),
      mediaKey: input.mediaKey,
      mediaType: input.mediaType,
      createdBy: req.admin?.accountType === "master" ? "HQ Admin" : "Admin",
    })
    .returning();
  return res.status(201).json(await adminPostResponse(created));
});

router.patch("/admin/posts/:postId", requireAdminAuth, async (req, res) => {
  const postId = routePostId(req.params.postId);
  if (!postId) return res.status(400).json({ error: "Invalid post ID." });
  const parsed = AdminUpdatePostBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid post." });
  }
  const input = parsed.data as PostInput;
  const invalid = validatePostContent(input);
  if (invalid) return res.status(400).json({ error: invalid });
  const [existing] = await db
    .select()
    .from(socialPostsTable)
    .where(eq(socialPostsTable.id, postId))
    .limit(1);
  if (!existing) return res.status(404).json({ error: "Post not found." });

  const mediaCheck = await uploadedMediaIsAvailable(input.mediaKey, input.mediaType);
  if (!mediaCheck.ok) return res.status(mediaCheck.status).json({ error: mediaCheck.error });
  const [updated] = await db
    .update(socialPostsTable)
    .set({
      postType: input.postType,
      content: input.content.trim(),
      mediaKey: input.mediaKey,
      mediaType: input.mediaType,
      updatedAt: new Date(),
    })
    .where(eq(socialPostsTable.id, postId))
    .returning();

  if (existing.mediaKey && existing.mediaKey !== updated.mediaKey) {
    await deleteMediaIfUnused(existing.mediaKey);
  }
  return res.json(await adminPostResponse(updated));
});

router.delete("/admin/posts/:postId", requireAdminAuth, async (req, res) => {
  const postId = routePostId(req.params.postId);
  if (!postId) return res.status(400).json({ error: "Invalid post ID." });
  const [existing] = await db
    .select()
    .from(socialPostsTable)
    .where(eq(socialPostsTable.id, postId))
    .limit(1);
  if (!existing) return res.status(404).json({ error: "Post not found." });
  await db.delete(socialPostsTable).where(eq(socialPostsTable.id, postId));
  await deleteMediaIfUnused(existing.mediaKey);
  return res.json({ ok: true });
});

router.post(
  "/admin/posts/media",
  requireAdminAuth,
  requireAdminAuth,
  async (req, res) => {
    const parsed = AdminUploadPostMediaBody.safeParse(req.body);
    if (!parsed.success) {
      return res.status(415).json({ error: "Choose a JPG, PNG, WEBP, GIF, MP4, WEBM, or MOV file." });
    }
    const { name, size, contentType } = parsed.data;
    const supported = supportedMediaTypes[contentType];
    if (!supported || !name.trim()) {
      return res.status(415).json({ error: "Choose a supported image or video file." });
    }
    if (size > MAX_MEDIA_BYTES) {
      return res.status(413).json({ error: "Media files must be 100 MB or smaller." });
    }

    try {
      const ticket = await createPostMediaUploadTicket();
      return res.status(201).json({
        ...ticket,
        mediaType: supported.type,
      });
    } catch (error) {
      logger.error({ err: error }, "App Storage upload URL generation failed");
      return res.status(503).json({
        error: "Replit App Storage is unavailable. Try again in a moment.",
      });
    }
  },
);

router.delete(
  "/admin/posts/media",
  requireAdminAuth,
  requireAdminAuth,
  async (req, res) => {
    const parsed = AdminDeleteUnusedPostMediaBody.safeParse(req.body);
    if (!parsed.success || !MEDIA_KEY_PATTERN.test(parsed.data.mediaKey)) {
      return res.status(400).json({ error: "Invalid uploaded media reference." });
    }
    const [reference] = await db
      .select({ id: socialPostsTable.id })
      .from(socialPostsTable)
      .where(eq(socialPostsTable.mediaKey, parsed.data.mediaKey))
      .limit(1);
    if (reference) {
      return res.status(409).json({ error: "This media is attached to a published post." });
    }
    try {
      const file = getMediaFile(parsed.data.mediaKey);
      if (!file) {
        return res.status(503).json({ error: "Post media storage is unavailable." });
      }
      await file.delete({ ignoreNotFound: true });
      return res.json({ ok: true });
    } catch (error) {
      logger.error({ err: error }, "Unused social post media deletion failed");
      return res.status(500).json({ error: "The uploaded media could not be deleted." });
    }
  },
);

router.get("/admin/app-downloads/android-apk/release", requireAdminAuth, async (_req, res) => {
  try {
    const release = await getAndroidApkRelease();
    const file = getPostMediaFile(release?.mediaKey ?? ADMIN_ANDROID_APK_MEDIA_KEY);
    const [metadata] = await file.getMetadata();
    return res.json({
      version: release?.version ?? "1.0.0",
      uploadedAt: release?.uploadedAt ?? metadata.timeCreated ?? null,
    });
  } catch (error) {
    logger.warn({ err: error }, "Android app release details could not be read");
    return res.status(404).json({ error: "Android app release details are unavailable." });
  }
});

router.post("/admin/app-downloads/android-apk/update-ticket", requireAdminAuth, async (_req, res) => {
  try {
    const release = await getAndroidApkRelease();
    return res.json({
      downloadUrl: issueApkDownloadTicket(
        release?.mediaKey ?? ADMIN_ANDROID_APK_MEDIA_KEY,
        "R1-Loyalty-Admin.apk",
      ),
    });
  } catch (error) {
    logger.warn({ err: error }, "Admin Android APK update ticket could not be created");
    return res.status(404).json({ error: "Android app update is unavailable." });
  }
});

router.post(
  "/admin/app-downloads/android-apk/upload-ticket",
  requireAdminAuth,
  requireMasterAdmin,
  async (req, res) => {
    const { name, size, contentType, version } = req.body ?? {};
    if (
      typeof name !== "string" ||
      !name.trim().toLowerCase().endsWith(".apk") ||
      typeof size !== "number" ||
      !Number.isSafeInteger(size) ||
      size <= 0 ||
      typeof contentType !== "string" ||
      contentType !== ANDROID_APK_CONTENT_TYPE ||
      typeof version !== "string" ||
      !version.trim() ||
      version.trim().length > 64
    ) {
      return res.status(400).json({
        error: "Choose an APK file up to 200 MB and enter a version (up to 64 characters).",
      });
    }
    if (size > ANDROID_APK_MAX_BYTES) {
      return res.status(413).json({ error: "APK files must be 200 MB or smaller." });
    }

    try {
      const ticket = await createPostMediaUploadTicket();
      return res.status(201).json(ticket);
    } catch (error) {
      logger.error({ err: error }, "Android APK upload URL generation failed");
      return res.status(503).json({ error: "App Storage is unavailable. Try again in a moment." });
    }
  },
);

router.post(
  "/admin/app-downloads/android-apk/activate",
  requireAdminAuth,
  requireMasterAdmin,
  async (req, res) => {
    const { mediaKey, version } = req.body ?? {};
    if (
      typeof mediaKey !== "string" ||
      !isAppStorageMediaKey(mediaKey) ||
      typeof version !== "string" ||
      !version.trim() ||
      version.trim().length > 64
    ) {
      return res.status(400).json({ error: "The APK release details are invalid." });
    }

    try {
      await validateAndroidApkUpload(mediaKey);
      const release = await activateAndroidApkRelease(mediaKey, version);
      return res.json({
        version: release.version,
        uploadedAt: release.uploadedAt,
      });
    } catch (error) {
      if (error instanceof AndroidApkValidationError) {
        return res.status(error.status).json({ error: error.message });
      }
      logger.error({ err: error }, "Android APK release activation failed");
      return res.status(503).json({
        error: "The APK could not be verified or activated. The previous download is unchanged.",
      });
    }
  },
);

router.get("/admin/app-downloads/mobile-apk/release", requireAdminAuth, async (_req, res) => {
  try {
    const release = await getAndroidApkRelease("mobile");
    return res.json({
      version: release?.version ?? POS_ANDROID_APK_VERSION,
      uploadedAt: release?.uploadedAt ?? null,
    });
  } catch (error) {
    logger.warn({ err: error }, "POS Android APK release details could not be read");
    return res.status(404).json({ error: "POS app release details are unavailable." });
  }
});

router.post(
  "/admin/app-downloads/mobile-apk/upload-ticket",
  requireAdminAuth,
  requireMasterAdmin,
  async (req, res) => {
    const { name, size, contentType, version } = req.body ?? {};
    if (
      typeof name !== "string" || !name.trim().toLowerCase().endsWith(".apk") ||
      typeof size !== "number" || !Number.isSafeInteger(size) || size <= 0 ||
      contentType !== ANDROID_APK_CONTENT_TYPE ||
      typeof version !== "string" || !version.trim() || version.trim().length > 64
    ) {
      return res.status(400).json({ error: "Choose an APK up to 200 MB and enter a version label." });
    }
    if (size > ANDROID_APK_MAX_BYTES) {
      return res.status(413).json({ error: "APK files must be 200 MB or smaller." });
    }
    try {
      return res.status(201).json(await createPostMediaUploadTicket());
    } catch (error) {
      logger.error({ err: error }, "POS Android APK upload URL generation failed");
      return res.status(503).json({ error: "App Storage is unavailable. Try again in a moment." });
    }
  },
);

router.post(
  "/admin/app-downloads/mobile-apk/activate",
  requireAdminAuth,
  requireMasterAdmin,
  async (req, res) => {
    const { mediaKey, version } = req.body ?? {};
    if (
      typeof mediaKey !== "string" || !isAppStorageMediaKey(mediaKey) ||
      typeof version !== "string" || !version.trim() || version.trim().length > 64
    ) {
      return res.status(400).json({ error: "The POS APK release details are invalid." });
    }
    try {
      await validateAndroidApkUpload(mediaKey);
      const release = await activateAndroidApkRelease(mediaKey, version, "mobile");
      return res.json({ version: release.version, uploadedAt: release.uploadedAt });
    } catch (error) {
      if (error instanceof AndroidApkValidationError) {
        return res.status(error.status).json({ error: error.message });
      }
      logger.error({ err: error }, "POS APK release activation failed");
      return res.status(503).json({ error: "The POS APK could not be verified or activated." });
    }
  },
);

router.get("/admin/app-downloads/android-apk", requireAdminAuth, async (_req, res) => {
  try {
    const release = await getAndroidApkRelease();
    const file = getPostMediaFile(release?.mediaKey ?? ADMIN_ANDROID_APK_MEDIA_KEY);
    const [metadata] = await file.getMetadata();
    const size = Number(metadata.size ?? 0);
    if (!Number.isSafeInteger(size) || size <= 0) {
      return res.status(404).json({ error: "Android app download is unavailable." });
    }

    res.setHeader("Content-Type", "application/vnd.android.package-archive");
    res.setHeader("Content-Disposition", 'attachment; filename="R1-Loyalty-Admin.apk"');
    res.setHeader("Content-Length", String(size));
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");

    const stream = file.createReadStream();
    stream.on("error", (error) => {
      logger.error({ err: error }, "Admin Android APK download stream failed");
      if (!res.headersSent) res.status(502).end();
      else res.destroy(error);
    });
    return stream.pipe(res);
  } catch (error) {
    logger.warn({ err: error }, "Admin Android APK could not be read from App Storage");
    return res.status(404).json({ error: "Android app download is unavailable." });
  }
});

router.get("/stations/app-downloads/android-apk/release", requireStation, async (_req, res) => {
  try {
    const release = await getAndroidApkRelease("mobile");
    const file = getPostMediaFile(release?.mediaKey ?? POS_ANDROID_APK_MEDIA_KEY);
    const [metadata] = await file.getMetadata();
    return res.json({
      version: release?.version ?? POS_ANDROID_APK_VERSION,
      uploadedAt: release?.uploadedAt ?? metadata.timeCreated ?? null,
    });
  } catch (error) {
    logger.warn({ err: error }, "POS Android APK release details could not be read");
    return res.status(404).json({ error: "POS app release details are unavailable." });
  }
});

router.post("/stations/app-downloads/android-apk/update-ticket", requireStation, async (_req, res) => {
  try {
    const release = await getAndroidApkRelease("mobile");
    return res.json({
      downloadUrl: issueApkDownloadTicket(
        release?.mediaKey ?? POS_ANDROID_APK_MEDIA_KEY,
        "R1-POS.apk",
      ),
    });
  } catch (error) {
    logger.warn({ err: error }, "POS Android APK update ticket could not be created");
    return res.status(404).json({ error: "POS app update is unavailable." });
  }
});

router.get("/app-updates/android-apk", async (req, res) => {
  const ticket = typeof req.query.ticket === "string" ? req.query.ticket : "";
  const issued = apkDownloadTickets.get(ticket);
  if (!issued || issued.expiresAt <= Date.now()) {
    if (issued) apkDownloadTickets.delete(ticket);
    return res.status(410).json({ error: "This update download link has expired. Request it again from the app." });
  }

  try {
    const file = getPostMediaFile(issued.mediaKey);
    const [metadata] = await file.getMetadata();
    const size = Number(metadata.size ?? 0);
    if (!Number.isSafeInteger(size) || size <= 0) {
      return res.status(404).json({ error: "Android app update is unavailable." });
    }

    res.setHeader("Content-Type", "application/vnd.android.package-archive");
    res.setHeader("Content-Disposition", `attachment; filename="${issued.filename}"`);
    res.setHeader("Content-Length", String(size));
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");

    const stream = file.createReadStream();
    stream.on("error", (error) => {
      logger.error({ err: error }, "Android APK update download stream failed");
      if (!res.headersSent) res.status(502).end();
      else res.destroy(error);
    });
    return stream.pipe(res);
  } catch (error) {
    logger.warn({ err: error }, "Android APK update could not be read from App Storage");
    return res.status(404).json({ error: "Android app update is unavailable." });
  }
});

router.get("/stations/app-downloads/android-apk", requireStation, async (_req, res) => {
  try {
    const release = await getAndroidApkRelease("mobile");
    const file = getPostMediaFile(release?.mediaKey ?? POS_ANDROID_APK_MEDIA_KEY);
    const [metadata] = await file.getMetadata();
    const size = Number(metadata.size ?? 0);
    if (!Number.isSafeInteger(size) || size <= 0) {
      return res.status(404).json({ error: "POS Android app download is unavailable." });
    }

    res.setHeader("Content-Type", "application/vnd.android.package-archive");
    res.setHeader("Content-Disposition", 'attachment; filename="R1-POS.apk"');
    res.setHeader("Content-Length", String(size));
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");

    const stream = file.createReadStream();
    stream.on("error", (error) => {
      logger.error({ err: error }, "POS Android APK download stream failed");
      if (!res.headersSent) res.status(502).end();
      else res.destroy(error);
    });
    return stream.pipe(res);
  } catch (error) {
    logger.warn({ err: error }, "POS Android APK could not be read from App Storage");
    return res.status(404).json({ error: "POS Android app download is unavailable." });
  }
});

router.get("/public/posts", async (req, res) => {
  const visitorId = typeof req.query.visitorId === "string" ? req.query.visitorId : null;
  if (visitorId && !UUID_PATTERN.test(visitorId)) {
    return res.status(400).json({ error: "Invalid visitor ID." });
  }
  const posts = await db
    .select()
    .from(socialPostsTable)
    .orderBy(desc(socialPostsTable.createdAt))
    .limit(MAX_POSTS);
  if (posts.length === 0) return res.json([]);

  const counts = await getPostCounts(posts.map((post) => post.id));
  const likedIds = visitorId
    ? await db
        .select({ postId: socialPostLikesTable.postId })
        .from(socialPostLikesTable)
        .where(
          and(
            eq(socialPostLikesTable.visitorId, visitorId),
            inArray(
              socialPostLikesTable.postId,
              posts.map((post) => post.id),
            ),
          ),
        )
    : [];

  const likedPostIds = new Set(likedIds.map((row) => row.postId));
  return res.json(
    posts.map((post) => ({
      id: post.id,
      postType: post.postType,
      content: post.content,
      mediaType: post.mediaType,
      mediaUrl: postMediaUrl(post.id, post.mediaKey),
      likeCount: counts.likes.get(post.id) ?? 0,
      commentCount: counts.comments.get(post.id) ?? 0,
      likedByViewer: likedPostIds.has(post.id),
      createdAt: post.createdAt,
    })),
  );
});

router.get("/public/posts/:postId/media", async (req, res) => {
  const postId = routePostId(req.params.postId);
  if (!postId) return res.status(400).json({ error: "Invalid post ID." });
  const [post] = await db
    .select({
      mediaKey: socialPostsTable.mediaKey,
      mediaType: socialPostsTable.mediaType,
    })
    .from(socialPostsTable)
    .where(eq(socialPostsTable.id, postId))
    .limit(1);
  if (!post?.mediaKey || !MEDIA_KEY_PATTERN.test(post.mediaKey)) {
    return res.status(404).json({ error: "Post media not found." });
  }

  try {
    const file = getMediaFile(post.mediaKey);
    if (!file) return res.status(503).json({ error: "Post media storage is unavailable." });
    const [metadata] = await file.getMetadata();
    const totalSize = Number(metadata.size ?? 0);
    if (!Number.isSafeInteger(totalSize) || totalSize <= 0) {
      return res.status(404).json({ error: "Post media not found." });
    }

    res.setHeader("Content-Type", metadata.contentType ?? "application/octet-stream");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Accept-Ranges", "bytes");
    // The media URL is stable per post, so allow edits to show up promptly.
    res.setHeader("Cache-Control", "public, max-age=60, must-revalidate");

    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (!match) {
        res.setHeader("Content-Range", `bytes */${totalSize}`);
        return res.status(416).end();
      }
      const start = Number(match[1]);
      const end = match[2] ? Math.min(Number(match[2]), totalSize - 1) : totalSize - 1;
      if (start >= totalSize || end < start) {
        res.setHeader("Content-Range", `bytes */${totalSize}`);
        return res.status(416).end();
      }
      res.status(206);
      res.setHeader("Content-Range", `bytes ${start}-${end}/${totalSize}`);
      res.setHeader("Content-Length", String(end - start + 1));
      const stream = file.createReadStream({ start, end });
      stream.on("error", (error) => {
        logger.error({ err: error, postId }, "Social post media stream failed");
        if (!res.headersSent) res.status(502).end();
        else res.destroy(error);
      });
      return stream.pipe(res);
    }

    res.setHeader("Content-Length", String(totalSize));
    const stream = file.createReadStream();
    stream.on("error", (error) => {
      logger.error({ err: error, postId }, "Social post media stream failed");
      if (!res.headersSent) res.status(502).end();
      else res.destroy(error);
    });
    return stream.pipe(res);
  } catch (error) {
    logger.warn({ err: error, postId }, "Social post media could not be read");
    return res.status(404).json({ error: "Post media not found." });
  }
});

router.get("/public/posts/:postId/comments", async (req, res) => {
  const postId = routePostId(req.params.postId);
  if (!postId) return res.status(400).json({ error: "Invalid post ID." });
  const [post] = await db
    .select({ id: socialPostsTable.id })
    .from(socialPostsTable)
    .where(eq(socialPostsTable.id, postId))
    .limit(1);
  if (!post) return res.status(404).json({ error: "Post not found." });
  const comments = await db
    .select({
      id: socialPostCommentsTable.id,
      postId: socialPostCommentsTable.postId,
      authorName: socialPostCommentsTable.authorName,
      content: socialPostCommentsTable.content,
      createdAt: socialPostCommentsTable.createdAt,
    })
    .from(socialPostCommentsTable)
    .where(eq(socialPostCommentsTable.postId, postId))
    .orderBy(socialPostCommentsTable.createdAt)
    .limit(MAX_COMMENTS_PER_POST);
  return res.json(comments);
});

router.post("/public/posts/:postId/comments", async (req, res) => {
  const postId = routePostId(req.params.postId);
  if (!postId) return res.status(400).json({ error: "Invalid post ID." });
  const parsed = PublicCreatePostCommentBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid comment." });
  }
  const visitorId = parsed.data.visitorId;
  const content = parsed.data.content.trim();
  if (!content) return res.status(400).json({ error: "Write a comment before posting." });

  const [post] = await db
    .select({ id: socialPostsTable.id })
    .from(socialPostsTable)
    .where(eq(socialPostsTable.id, postId))
    .limit(1);
  if (!post) return res.status(404).json({ error: "Post not found." });

  const windowStart = new Date(Date.now() - COMMENT_WINDOW_MS);
  const [recentComments] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(socialPostCommentsTable)
    .where(
      and(
        eq(socialPostCommentsTable.visitorId, visitorId),
        gt(socialPostCommentsTable.createdAt, windowStart),
      ),
    );
  if ((recentComments?.count ?? 0) >= MAX_COMMENTS_PER_WINDOW) {
    return res.status(429).json({ error: "Please wait a few minutes before commenting again." });
  }

  const [comment] = await db
    .insert(socialPostCommentsTable)
    .values({
      postId,
      visitorId,
      authorName: "Guest",
      content,
    })
    .returning({
      id: socialPostCommentsTable.id,
      postId: socialPostCommentsTable.postId,
      authorName: socialPostCommentsTable.authorName,
      content: socialPostCommentsTable.content,
      createdAt: socialPostCommentsTable.createdAt,
    });
  return res.status(201).json(comment);
});

router.put("/public/posts/:postId/like", async (req, res) => {
  const postId = positiveId(req.params.postId);
  if (!postId) return res.status(400).json({ error: "Invalid post ID." });
  const parsed = PublicSetPostLikeBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid like request." });
  }
  const [post] = await db
    .select({ id: socialPostsTable.id })
    .from(socialPostsTable)
    .where(eq(socialPostsTable.id, postId))
    .limit(1);
  if (!post) return res.status(404).json({ error: "Post not found." });

  if (parsed.data.liked) {
    await db
      .insert(socialPostLikesTable)
      .values({ postId, visitorId: parsed.data.visitorId })
      .onConflictDoNothing();
  } else {
    await db
      .delete(socialPostLikesTable)
      .where(
        and(
          eq(socialPostLikesTable.postId, postId),
          eq(socialPostLikesTable.visitorId, parsed.data.visitorId),
        ),
      );
  }

  const [count] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(socialPostLikesTable)
    .where(eq(socialPostLikesTable.postId, postId));
  return res.json({
    liked: parsed.data.liked,
    likeCount: count?.count ?? 0,
  });
});

export default router;
