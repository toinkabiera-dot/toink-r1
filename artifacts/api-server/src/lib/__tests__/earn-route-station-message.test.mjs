import assert from "node:assert/strict";
import { build } from "esbuild";
import express from "express";
import { createServer } from "node:http";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { after, describe, it } from "node:test";
import { notificationHistoryDetailsFromData } from "../notification-history-data.ts";

const apiServerRoot = path.resolve(import.meta.dirname, "../../..");
const routesFile = path.join(apiServerRoot, "src/routes/transactions.ts");
const tempDirectory = await mkdtemp(path.join(apiServerRoot, ".earn-route-test-"));
let router;
let sendPushNotification;

const mockModules = {
  "virtual:db": `
    export const db = new Proxy({}, {
      get(_target, key) {
        return (...args) => globalThis.__earnRouteTestHarness.db[key](...args);
      },
    });
    export const customersTable = { name: "customers" };
    export const earnApprovalsTable = { name: "earnApprovals" };
    export const transactionsTable = { name: "transactions" };
    export const staffTable = { name: "staff" };
    export const pointRatesTable = { name: "pointRates" };
    export const stationsTable = { name: "stations" };
  `,
  "virtual:api-zod": `
    const schema = { safeParse: (data) => ({ success: true, data }) };
    export const EarnPointsBody = schema;
    export const RequestEarnAttachmentUploadTicketBody = schema;
    export const RedeemPointsBody = schema;
  `,
  "virtual:drizzle": `
    export const eq = (...args) => args;
    export const and = (...args) => args;
    export const gte = (...args) => args;
    export const lte = (...args) => args;
    export const desc = (...args) => args;
    export const sql = () => ({});
  `,
  "virtual:station-auth": `
    export function requireStation(req, _res, next) {
      req.verifiedStation = { stationId: 12, stationName: "North Station" };
      next();
    }
  `,
  "virtual:fcm": `
    export const sendPushNotification = (...args) =>
      globalThis.__earnRouteTestHarness.sentNotifications.push(args);
  `,
  "virtual:app-storage": `
    export const createPostMediaUploadTicket = async () => ({});
    export const isAppStorageMediaKey = (key) => key.startsWith("posts/");
  `,
};

function queryBuilder(resolve, onValues = () => {}, initialTableName) {
  let tableName = initialTableName;
  const builder = {
    from(table) {
      tableName = table.name;
      return builder;
    },
    where() { return builder; },
    orderBy() { return builder; },
    for() { return builder; },
    set() { return builder; },
    values(value) {
      onValues(tableName, value);
      return builder;
    },
    limit() {
      return Promise.resolve(resolve(tableName));
    },
    returning() {
      return Promise.resolve(resolve(tableName));
    },
    then(onFulfilled, onRejected) {
      return Promise.resolve(resolve(tableName)).then(onFulfilled, onRejected);
    },
  };
  return builder;
}

function makeDatabase(scenario) {
  const outsideSelects = {
    customers: [[scenario.customer]],
    pointRates: [[]],
    staff: [[{ fullName: "Morgan Staff" }]],
    transactions: [scenario.existingTransaction ? [scenario.existingTransaction] : []],
    earnApprovals: [scenario.existingApproval ? [scenario.existingApproval] : []],
    stations: [[{ name: "North Station" }], [{ name: "North Station" }]],
  };
  const transactionSelects = {
    customers: [[scenario.customer]],
    transactions: [scenario.matchedTransaction ? [scenario.matchedTransaction] : []],
    earnApprovals: [[]],
  };

  let transactionCalls = 0;
  return {
    get transactionCalls() { return transactionCalls; },
    select() {
      return queryBuilder((tableName) => outsideSelects[tableName]?.shift() ?? []);
    },
    async transaction(callback) {
      transactionCalls += 1;
      const tx = {
        select() {
          return queryBuilder((tableName) => transactionSelects[tableName]?.shift() ?? []);
        },
        update(table) {
          return queryBuilder(() => [scenario.updatedCustomer ?? scenario.customer], () => {}, table.name);
        },
        insert(table) {
          return queryBuilder((tableName) => {
            if (tableName === "earnApprovals") return [scenario.approval];
            if (tableName === "transactions") return [scenario.transaction];
            return [];
          }, () => {}, table.name);
        },
      };
      return callback(tx);
    },
  };
}

async function requestEarn(scenario, body) {
  const harness = {
    db: makeDatabase(scenario),
    sentNotifications: [],
  };
  globalThis.__earnRouteTestHarness = harness;

  const server = await new Promise((resolve) => {
    const app = express();
    app.use(express.json());
    app.use(router);
    const instance = createServer(app);
    instance.listen(0, "127.0.0.1", () => resolve(instance));
  });

  try {
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/customers/834/earn`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const responseBody = await response.json();

    // The route intentionally sends the push asynchronously. Let its queued
    // notification work complete before inspecting the captured payload.
    await new Promise((resolve) => setTimeout(resolve, 0));
    return {
      response,
      responseBody,
      notifications: harness.sentNotifications,
      transactionCalls: harness.db.transactionCalls,
    };
  } finally {
    server.closeAllConnections();
    server.unref();
    server.close();
    delete globalThis.__earnRouteTestHarness;
  }
}

async function loadRouter() {
  const result = await build({
    entryPoints: [routesFile],
    bundle: true,
    platform: "node",
    format: "esm",
    packages: "external",
    write: false,
    plugins: [{
      name: "earn-route-test-mocks",
      setup(pluginBuild) {
        pluginBuild.onResolve({ filter: /^@workspace\/db$/ }, () => ({ path: "virtual:db", namespace: "mocks" }));
        pluginBuild.onResolve({ filter: /^@workspace\/api-zod$/ }, () => ({ path: "virtual:api-zod", namespace: "mocks" }));
        pluginBuild.onResolve({ filter: /^drizzle-orm$/ }, () => ({ path: "virtual:drizzle", namespace: "mocks" }));
        pluginBuild.onResolve({ filter: /\/middleware\/requireStation$/ }, () => ({ path: "virtual:station-auth", namespace: "mocks" }));
        pluginBuild.onResolve({ filter: /\/lib\/fcm$/ }, () => ({ path: "virtual:fcm", namespace: "mocks" }));
        pluginBuild.onResolve({ filter: /\/lib\/app-storage$/ }, () => ({ path: "virtual:app-storage", namespace: "mocks" }));
        pluginBuild.onLoad({ filter: /.*/, namespace: "mocks" }, ({ path: mockPath }) => ({
          contents: mockModules[mockPath],
          loader: "js",
        }));
      },
    }],
  });
  const bundlePath = path.join(tempDirectory, "transactions.mjs");
  await writeFile(bundlePath, result.outputFiles[0].contents);
  ({ default: router } = await import(pathToFileURL(bundlePath).href));
}

await loadRouter();

after(async () => {
  await rm(tempDirectory, { recursive: true, force: true });
});

describe("earn route station-message history details", () => {
  it("returns the committed earn on retry without opening another points transaction", async () => {
    const idempotencyKey = "0e1b4ec2-bbd7-43d0-a18d-6eb28622a9b1";
    const request = {
      staffId: 4,
      fuelType: "premium",
      amount: 6.25,
      idempotencyKey,
    };
    const first = await requestEarn({
      customer: { id: 834, fullName: "Alex Customer", phone: "555-0100", qrCode: "QR-834", points: 25.125 },
      updatedCustomer: { id: 834, fullName: "Alex Customer", phone: "555-0100", qrCode: "QR-834", points: 37.625 },
      transaction: {
        id: 991,
        stationId: 12,
        customerId: 834,
        staffId: 4,
        type: "earn",
        fuelType: "premium",
        amount: 6.25,
        pointsEarned: 12.5,
        balanceAfter: 37.625,
      },
    }, request);

    assert.equal(first.response.status, 200, JSON.stringify(first.responseBody));
    assert.equal(first.responseBody.transaction.id, 991);
    assert.equal(first.transactionCalls, 1);

    // A separately constructed request harness represents the committed row
    // remaining in PostgreSQL after the first HTTP response is lost.
    const retry = await requestEarn({
      customer: { id: 834, fullName: "Alex Customer", phone: "555-0100", qrCode: "QR-834", points: 37.625 },
      existingTransaction: {
        ...first.responseBody.transaction,
        stationId: 12,
        customerId: 834,
        staffId: 4,
        type: "earn",
        fuelType: "premium",
        amount: 6.25,
        idempotencyKey,
      },
    }, request);

    assert.equal(retry.response.status, 200, JSON.stringify(retry.responseBody));
    assert.equal(retry.responseBody.transaction.id, 991);
    assert.equal(retry.responseBody.deduplicated, true);
    assert.equal(retry.responseBody.newBalance, 37.625);
    assert.equal(retry.notifications.length, 0);
    assert.equal(retry.transactionCalls, 0);
  });

  it("uses the inserted transaction points and balance for a text message", async () => {
    const result = await requestEarn({
      customer: { id: 834, fullName: "Alex Customer", phone: "555-0100", qrCode: "QR-834", points: 25.125 },
      updatedCustomer: { id: 834, fullName: "Alex Customer", phone: "555-0100", qrCode: "QR-834", points: 37.625 },
      transaction: { id: 991, pointsEarned: 12.5, balanceAfter: 37.625 },
    }, {
      staffId: 4,
      fuelType: "premium",
      amount: 6.25,
      message: "Thanks for visiting",
    });

    assert.equal(result.response.status, 200, JSON.stringify(result.responseBody));
    assert.equal(result.responseBody.transaction.id, 991);
    assert.equal(result.notifications.length, 1);
    const [title, body, data] = result.notifications.find(([, , payload]) => payload.type === "station_message");
    assert.equal(title, "North Station");
    assert.equal(body, "Thanks for visiting");
    assert.deepEqual(notificationHistoryDetailsFromData(data), {
      stationId: 12,
      customerId: 834,
      transactionId: 991,
      stationName: "North Station",
      message: "Thanks for visiting",
      imageMediaKey: undefined,
      customerName: "Alex Customer",
      pointsAdded: 12.5,
      currentPoints: 37.625,
      staffName: "Morgan Staff",
      pointsState: "added",
    });
  });

  it("uses pending approval points and the unchanged balance for an image message", async () => {
    const result = await requestEarn({
      customer: { id: 834, fullName: "Alex Customer", phone: "555-0100", qrCode: "QR-834", points: 25.125 },
      matchedTransaction: { id: 900 },
      approval: { id: 301, pointsEarned: 12.5, matchedTransactionId: 900, matchedApprovalId: null },
    }, {
      staffId: 4,
      fuelType: "premium",
      amount: 6.25,
      imageMediaKey: "posts/earn-note/visit.webp",
    });

    assert.equal(result.response.status, 200);
    assert.equal(result.responseBody.pendingApproval, true);
    assert.equal(result.responseBody.pointsPending, 12.5);
    assert.equal(result.responseBody.newBalance, 25.125);
    assert.equal(result.notifications.length, 2);
    const [title, body, data] = result.notifications.find(([, , payload]) => payload.type === "station_message");
    assert.equal(title, "North Station");
    assert.equal(body, "Image attached");
    assert.deepEqual(notificationHistoryDetailsFromData(data), {
      stationId: 12,
      customerId: 834,
      transactionId: undefined,
      stationName: "North Station",
      message: "",
      imageMediaKey: "posts/earn-note/visit.webp",
      customerName: "Alex Customer",
      pointsAdded: 12.5,
      currentPoints: 25.125,
      staffName: "Morgan Staff",
      pointsState: "pending",
    });
    const approvalNotification = result.notifications.find(([, , payload]) => payload.type === "approval_needed");
    assert.ok(approvalNotification);
    assert.equal(approvalNotification[0], "Earn approval needed");
    assert.equal(approvalNotification[2].approvalId, "301");
    assert.equal(approvalNotification[2].type, "approval_needed");
    assert.equal(approvalNotification[2].customerName, "Alex Customer");
    assert.equal(approvalNotification[2].matchedTransactionId, "900");
  });

  it("does not send a station-message event when neither text nor image is supplied", async () => {
    const result = await requestEarn({
      customer: { id: 834, fullName: "Alex Customer", phone: "555-0100", qrCode: "QR-834", points: 25.125 },
      updatedCustomer: { id: 834, fullName: "Alex Customer", phone: "555-0100", qrCode: "QR-834", points: 37.625 },
      transaction: { id: 992, pointsEarned: 12.5, balanceAfter: 37.625 },
    }, {
      staffId: 4,
      fuelType: "premium",
      amount: 6.25,
    });

    assert.equal(result.response.status, 200);
    assert.equal(result.notifications.length, 0);
  });

  it("notifies admins when a repeat earn is held even without a station message or image", async () => {
    const result = await requestEarn({
      customer: { id: 834, fullName: "Alex Customer", phone: "555-0100", qrCode: "QR-834", points: 25.125 },
      matchedTransaction: { id: 900 },
      approval: { id: 302, pointsEarned: 12.5, matchedTransactionId: 900, matchedApprovalId: null },
    }, {
      staffId: 4,
      fuelType: "premium",
      amount: 6.25,
    });

    assert.equal(result.response.status, 200);
    assert.equal(result.responseBody.pendingApproval, true);
    assert.equal(result.notifications.length, 1);
    assert.equal(result.notifications[0][2].type, "approval_needed");
    assert.equal(result.notifications[0][2].approvalId, "302");
    assert.equal(result.notifications[0][2].pointsState, "pending");
  });
});
