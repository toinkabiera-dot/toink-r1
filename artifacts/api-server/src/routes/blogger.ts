//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Router } from "express";
import { eq } from "drizzle-orm";
import { db, bloggerSettingsTable } from "@workspace/db";

const router = Router();
const BLOGGER_SETTINGS_ID = 1;
const DEFAULT_BLOGGER_URL = "https://r1loyalty.blogspot.com/";

async function getOrCreateBloggerSettings() {
  const existing = await db
    .select()
    .from(bloggerSettingsTable)
    .where(eq(bloggerSettingsTable.id, BLOGGER_SETTINGS_ID))
    .limit(1);

  if (existing[0]) return existing[0];

  const [created] = await db
    .insert(bloggerSettingsTable)
    .values({ id: BLOGGER_SETTINGS_ID, blogUrl: DEFAULT_BLOGGER_URL })
    .returning();

  return created;
}

router.get("/public/blogger-settings", async (_req, res) => {
  const settings = await getOrCreateBloggerSettings();
  return res.json({ blogUrl: settings.blogUrl, updatedAt: settings.updatedAt });
});

router.get("/admin/blogger-settings", async (_req, res) => {
  const settings = await getOrCreateBloggerSettings();
  return res.json({ blogUrl: settings.blogUrl, updatedAt: settings.updatedAt });
});

router.put("/admin/blogger-settings", async (req, res) => {
  const blogUrl = typeof req.body?.blogUrl === "string" ? req.body.blogUrl.trim() : "";
  if (!blogUrl) return res.status(400).json({ error: "Blogger website link is required" });

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(blogUrl);
  } catch {
    return res.status(400).json({ error: "Enter a valid website link" });
  }

  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    return res.status(400).json({ error: "The link must start with http:// or https://" });
  }

  await getOrCreateBloggerSettings();
  const [updated] = await db
    .update(bloggerSettingsTable)
    .set({ blogUrl, updatedAt: new Date() })
    .where(eq(bloggerSettingsTable.id, BLOGGER_SETTINGS_ID))
    .returning();

  return res.json({ blogUrl: updated.blogUrl, updatedAt: updated.updatedAt });
});

export default router;