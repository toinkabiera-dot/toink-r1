import test from "node:test";
import assert from "node:assert/strict";
import {
  authCookieName,
  clearAuthCookie,
  readAuthCookie,
  requestSessionId,
  setAuthCookie,
} from "../auth-cookies.ts";

test("refresh cookies are HTTP-only, secure, Lax, and expire after 30 days", () => {
  let cookie;
  let options;
  setAuthCookie({ cookie: (name, value, opts) => { cookie = { name, value }; options = opts; } }, "admin", 14, "opaque");
  assert.deepEqual(cookie, { name: "r1_admin_refresh_14", value: "opaque" });
  assert.deepEqual(options, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: 30 * 24 * 60 * 60 * 1000,
    path: "/api/auth",
  });
  assert.equal(authCookieName("station", 14), "r1_station_refresh_14");
});

test("reads and clears only the selected session cookie", () => {
  const req = {
    headers: { cookie: "r1_admin_refresh_14=one;r1_admin_refresh_15=two" },
    get: (name) => name === "x-admin-session-id" ? "15" : undefined,
  };
  assert.equal(readAuthCookie(req, "admin", 15), "two");
  assert.equal(requestSessionId(req, "x-admin-session-id"), 15);
  let cleared;
  clearAuthCookie({ clearCookie: (name, opts) => { cleared = { name, opts }; } }, "admin", 15);
  assert.equal(cleared.name, "r1_admin_refresh_15");
  assert.equal(cleared.opts.path, "/api/auth");
});
