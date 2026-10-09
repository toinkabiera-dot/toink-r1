// R1 Loyalty customer social feed.
import {
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const socialPostsTable = pgTable(
  "social_posts",
  {
    id: serial("id").primaryKey(),
    postType: text("post_type", { enum: ["post", "reminder"] })
      .notNull()
      .default("post"),
    content: text("content").notNull().default(""),
    mediaKey: text("media_key"),
    mediaType: text("media_type", { enum: ["image", "video"] }),
    createdBy: text("created_by").notNull().default("HQ Admin"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [index("social_posts_created_at_idx").on(table.createdAt)],
);

export const socialPostLikesTable = pgTable(
  "social_post_likes",
  {
    id: serial("id").primaryKey(),
    postId: integer("post_id")
      .references(() => socialPostsTable.id, { onDelete: "cascade" })
      .notNull(),
    visitorId: text("visitor_id").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("social_post_likes_post_visitor_idx").on(
      table.postId,
      table.visitorId,
    ),
  ],
);

export const socialPostCommentsTable = pgTable(
  "social_post_comments",
  {
    id: serial("id").primaryKey(),
    postId: integer("post_id")
      .references(() => socialPostsTable.id, { onDelete: "cascade" })
      .notNull(),
    visitorId: text("visitor_id").notNull(),
    authorName: text("author_name").notNull().default("Guest"),
    content: text("content").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("social_post_comments_post_created_idx").on(
      table.postId,
      table.createdAt,
    ),
    index("social_post_comments_visitor_created_idx").on(
      table.visitorId,
      table.createdAt,
    ),
  ],
);

export type SocialPost = typeof socialPostsTable.$inferSelect;
export type SocialPostLike = typeof socialPostLikesTable.$inferSelect;
export type SocialPostComment = typeof socialPostCommentsTable.$inferSelect;
