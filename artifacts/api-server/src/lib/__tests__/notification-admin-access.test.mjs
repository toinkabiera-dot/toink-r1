import assert from "node:assert/strict";
import { build } from "esbuild";
import express from "express";
import { createServer } from "node:http";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { after, describe, it } from "node:test";

const apiServerRoot = path.resolve(import.meta.dirname, "../../..");
const routesFile = path.join(apiServerRoot, "src/routes/notifications.ts");
const tempDirectory = await mkdtemp(path.join(apiServerRoot, ".notification-admin-access-test-"));
let router;

const mockModules = {
  "virtual:jwt": `
    export function verifyAdminToken(token) {
      if (token === "master" || token === "sub") {
        return { accountType: token === "master" ? "master" : "sub", sessionId: 1 };
      }
      return null;
    }
  `,
  "virtual:admin-auth": `
    export function requireAdminAuth(req, res, next) {
      const header = req.headers.authorization ?? "";
      const token = header.startsWith("Bearer ") ? header.slice(7) : "";
      if (token !== "master" && token !== "sub") {
        return res.status(401).json({ error: "Authentication required" });
      }
      req.admin = { accountType: token === "master" ? "master" : "sub" };
      return next();
    }
    export function requireMasterAdmin(req, res, next) {
      if (req.admin?.accountType !== "master") {
        return res.status(403).json({ error: "Master admin access required" });
      }
      return next();
    }
  `,
  "virtual:fcm": `
    export const addFCMToken = async () => {};
    export const archiveNotification = async (id) => {
      globalThis.__notificationAccessHarness.archivedIds.push(id);
      return true;
    };
    export const getConfig = async () => ({ fuelThreshold: 500, fcmTokens: [] });
    export const setFuelThreshold = async () => {};
    export const getNotificationHistory = async (_sinceId, view) => {
      globalThis.__notificationAccessHarness.views.push(view);
      return view === "deleted"
        ? [{ id: 17, title: "Archived item", body: "Archived", type: "test", timestamp: 1, deletedAt: 2 }]
        : [{ id: 18, title: "Active item", body: "Active", type: "test", timestamp: 3 }];
    };
    export const getNotificationImageMediaKey = async () => null;
    export const hasFCMToken = async () => false;
  `,
  "virtual:app-storage": `
    export const getPostMediaFile = () => null;
    export const isAppStorageMediaKey = () => false;
  `,
};

async function loadRouter() {
  const result = await build({
    entryPoints: [routesFile],
    bundle: true,
    platform: "node",
    format: "esm",
    packages: "external",
    write: false,
    plugins: [{
      name: "notification-access-test-mocks",
      setup(pluginBuild) {
        pluginBuild.onResolve({ filter: /\/lib\/jwt$/ }, () => ({
          path: "virtual:jwt",
          namespace: "mocks",
        }));
        pluginBuild.onResolve({ filter: /\/middleware\/adminAuth$/ }, () => ({
          path: "virtual:admin-auth",
          namespace: "mocks",
        }));
        pluginBuild.onResolve({ filter: /\/lib\/fcm$/ }, () => ({
          path: "virtual:fcm",
          namespace: "mocks",
        }));
        pluginBuild.onResolve({ filter: /\/lib\/app-storage$/ }, () => ({
          path: "virtual:app-storage",
          namespace: "mocks",
        }));
        pluginBuild.onLoad({ filter: /.*/, namespace: "mocks" }, ({ path: mockPath }) => ({
          contents: mockModules[mockPath],
          loader: "js",
        }));
      },
    }],
  });
  const bundlePath = path.join(tempDirectory, "notifications.mjs");
  await writeFile(bundlePath, result.outputFiles[0].contents);
  ({ default: router } = await import(pathToFileURL(bundlePath).href));
}

async function requestAs(token, pathname, method = "GET") {
  const server = await new Promise((resolve) => {
    const app = express();
    app.use(router);
    const instance = createServer(app);
    instance.listen(0, "127.0.0.1", () => resolve(instance));
  });

  try {
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}${pathname}`, {
      method,
      headers: { Authorization: `Bearer ${token}` },
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : undefined };
  } finally {
    server.closeAllConnections();
    server.unref();
    server.close();
  }
}

await loadRouter();

after(async () => {
  await rm(tempDirectory, { recursive: true, force: true });
});

describe("notification archive access", () => {
  it("blocks subaccounts from reading archived notifications or archiving items", async () => {
    const harness = { archivedIds: [], views: [] };
    globalThis.__notificationAccessHarness = harness;

    try {
      const deletedFeed = await requestAs("sub", "/notifications/feed?view=deleted");
      const archive = await requestAs("sub", "/notifications/17", "DELETE");

      assert.equal(deletedFeed.status, 403);
      assert.equal(archive.status, 403);
      assert.deepEqual(harness.views, []);
      assert.deepEqual(harness.archivedIds, []);
    } finally {
      delete globalThis.__notificationAccessHarness;
    }
  });

  it("allows Master Admins to read archived notifications and archive items", async () => {
    const harness = { archivedIds: [], views: [] };
    globalThis.__notificationAccessHarness = harness;

    try {
      const deletedFeed = await requestAs("master", "/notifications/feed?view=deleted");
      const archive = await requestAs("master", "/notifications/17", "DELETE");

      assert.equal(deletedFeed.status, 200);
      assert.equal(deletedFeed.body.items[0].id, 17);
      assert.equal(archive.status, 204);
      assert.deepEqual(harness.views, ["deleted"]);
      assert.deepEqual(harness.archivedIds, [17]);
    } finally {
      delete globalThis.__notificationAccessHarness;
    }
  });
});
