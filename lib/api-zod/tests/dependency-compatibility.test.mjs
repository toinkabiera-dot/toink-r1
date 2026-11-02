import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AdminLoginBody,
  ListAdminTransactionsQueryParams,
  PublicListPostsQueryParams,
  PublicCreatePostCommentBody,
} from "../src/generated/api.ts";

test("Zod 4 preserves admin login field validation", () => {
  assert.equal(AdminLoginBody.safeParse({ username: "test-admin" }).success, false);
  assert.equal(AdminLoginBody.safeParse({ username: 123, password: "test-password" }).success, false);
  assert.equal(AdminLoginBody.safeParse({
    username: "test-admin",
    password: "test-password",
  }).success, true);
});

test("query schemas coerce numeric values and retain filter defaults", () => {
  const result = ListAdminTransactionsQueryParams.parse({
    stationId: "2",
    dates: "2026-11-01,2026-11-02",
  });
  assert.equal(result.stationId, 2);
  assert.equal(result.dates, "2026-11-01,2026-11-02");
  assert.equal(typeof result.limit, "number");
  assert.equal(result.offset, 0);
  assert.equal(ListAdminTransactionsQueryParams.safeParse({ stationId: "bad" }).success, false);
});

test("UUID query and body validators load successfully and reject malformed IDs", () => {
  const visitorId = "1b671a64-40d5-491e-99b0-da01ff1f3341";
  assert.equal(PublicListPostsQueryParams.safeParse({ visitorId }).success, true);
  assert.equal(PublicListPostsQueryParams.safeParse({ visitorId: "bad" }).success, false);
  assert.equal(PublicCreatePostCommentBody.safeParse({ visitorId, content: "Sample comment" }).success, true);
  assert.equal(PublicCreatePostCommentBody.safeParse({ visitorId: "bad", content: "Sample comment" }).success, false);
});
