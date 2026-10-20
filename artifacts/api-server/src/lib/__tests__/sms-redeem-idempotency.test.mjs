import assert from "node:assert/strict";
import { build } from "esbuild";
import express from "express";
import { createServer } from "node:http";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { after, describe, it } from "node:test";

const apiServerRoot = path.resolve(import.meta.dirname, "../../..");
const routesFile = path.join(apiServerRoot, "src/routes/sms-redeem.ts");
const tempDirectory = await mkdtemp(path.join(apiServerRoot, ".sms-redeem-test-"));
let router;

const mockModules = {
  "virtual:db": `
    export const db = {
      select: (...args) => globalThis.__smsRedeemTestHarness.db.select(...args),
      transaction: (...args) => globalThis.__smsRedeemTestHarness.db.transaction(...args),
    };
    export const customersTable = { name: "customers", id: "customer.id", points: "customer.points" };
    export const transactionsTable = { name: "transactions", idempotencyKey: "transaction.idempotencyKey" };
    export const staffTable = { name: "staff", id: "staff.id" };
  `,
  "virtual:drizzle": `
    export const and = (...args) => args;
    export const eq = (...args) => args;
    export const gte = (...args) => args;
    export const sql = (...args) => args;
  `,
  "virtual:sms-verification": `
    export const generatePin = () => "1234";
    export const storePin = async () => {};
    export const validatePin = (...args) => globalThis.__smsRedeemTestHarness.validatePin(...args);
    export const deletePin = (...args) => globalThis.__smsRedeemTestHarness.deletePin(...args);
    export const sendSms = async () => {};
    export const sendSmsMessage = (...args) => globalThis.__smsRedeemTestHarness.sendSmsMessage(...args);
    export const getPin = async () => null;
  `,
  "virtual:logger": `
    export const logger = { info() {}, error() {} };
  `,
};

function createQuery(resolve, onSet = () => {}, onValues = () => {}, initialTable = "") {
  let tableName = initialTable;
  const query = {
    from(table) { tableName = table.name; return query; },
    where() { return query; },
    for() { return query; },
    limit() { return Promise.resolve(resolve(tableName)); },
    set(value) { onSet(value); return query; },
    values(value) { onValues(value); return query; },
    returning() { return Promise.resolve(resolve(tableName)); },
    then(onFulfilled, onRejected) {
      return Promise.resolve(resolve(tableName)).then(onFulfilled, onRejected);
    },
  };
  return query;
}

function makeHarness({ balance = 50, pin = "1234" } = {}) {
  const state = {
    customer: {
      id: 41,
      fullName: "Test Customer",
      phone: "09171234567",
      qrCode: "QR-41",
      points: balance,
    },
    transaction: null,
    pin,
    pinUsed: false,
    pinValidationCount: 0,
    pinDeleteCount: 0,
    confirmationSmsCount: 0,
  };

  const queryFor = (tableName, tx = false) => {
    const resolve = (name) => {
      if (name === "customers") return state.customer ? [{ ...state.customer }] : [];
      if (name === "transactions") return state.transaction ? [{ ...state.transaction }] : [];
      if (name === "staff") return [{ fullName: "Test Staff" }];
      return [];
    };
    const onSet = (value) => {
      state.pendingCustomerUpdate = value;
    };
    const onValues = (value) => {
      state.pendingTransaction = value;
    };
    const builder = createQuery(resolve, onSet, onValues, tableName);
    if (tableName === "customers" && tx) {
      builder.returning = () => {
        if (state.customer.points < state.request.pointsToRedeem) return Promise.resolve([]);
        state.customer = {
          ...state.customer,
          points: state.customer.points - state.request.pointsToRedeem,
        };
        return Promise.resolve([{ ...state.customer }]);
      };
    }
    if (tableName === "transactions" && tx) {
      builder.returning = () => {
        state.transaction = { id: 901, ...state.pendingTransaction };
        return Promise.resolve([{ ...state.transaction }]);
      };
    }
    return builder;
  };

  const database = {
    select() {
      return createQuery((tableName) => {
        if (tableName === "staff") return [{ fullName: "Test Staff" }];
        return [];
      });
    },
    async transaction(callback) {
      const tx = {
        select: () => createQuery((tableName) => {
          if (tableName === "customers") return state.customer ? [{ ...state.customer }] : [];
          if (tableName === "transactions") return state.transaction ? [{ ...state.transaction }] : [];
          return [];
        }),
        update: (table) => queryFor(table.name, true),
        insert: (table) => queryFor(table.name, true),
      };
      return callback(tx);
    },
  };

  return {
    state,
    db: database,
    async validatePin(customerId, submittedPin) {
      state.pinValidationCount += 1;
      assert.equal(customerId, 41);
      return !state.pinUsed && submittedPin === state.pin
        ? { valid: true }
        : { valid: false, reason: state.pinUsed ? "used" : "mismatch" };
    },
    async deletePin() {
      state.pinUsed = true;
      state.pinDeleteCount += 1;
    },
    async sendSmsMessage() {
      state.confirmationSmsCount += 1;
    },
  };
}

async function requestRedeem(harness, body) {
  globalThis.__smsRedeemTestHarness = {
    ...harness,
    request: body,
  };
  harness.state.request = body;
  const server = await new Promise((resolve) => {
    const app = express();
    app.use(express.json());
    app.use(router);
    const instance = createServer(app);
    instance.listen(0, "127.0.0.1", () => resolve(instance));
  });

  try {
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/confirm-redeem`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  } finally {
    server.closeAllConnections();
    server.unref();
    server.close();
    delete globalThis.__smsRedeemTestHarness;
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
      name: "sms-redeem-test-mocks",
      setup(pluginBuild) {
        pluginBuild.onResolve({ filter: /^@workspace\/db$/ }, () => ({ path: "virtual:db", namespace: "mocks" }));
        pluginBuild.onResolve({ filter: /^drizzle-orm$/ }, () => ({ path: "virtual:drizzle", namespace: "mocks" }));
        pluginBuild.onResolve({ filter: /\/lib\/sms-verification$/ }, () => ({ path: "virtual:sms-verification", namespace: "mocks" }));
        pluginBuild.onResolve({ filter: /\/lib\/logger$/ }, () => ({ path: "virtual:logger", namespace: "mocks" }));
        pluginBuild.onLoad({ filter: /.*/, namespace: "mocks" }, ({ path: mockPath }) => ({
          contents: mockModules[mockPath],
          loader: "js",
        }));
      },
    }],
  });
  const bundlePath = path.join(tempDirectory, "sms-redeem.mjs");
  await writeFile(bundlePath, result.outputFiles[0].contents);
  ({ default: router } = await import(pathToFileURL(bundlePath).href));
}

await loadRouter();
after(async () => {
  await rm(tempDirectory, { recursive: true, force: true });
});

const validRequest = {
  customerId: 41,
  pin: "1234",
  stationId: 3,
  staffId: 5,
  pointsToRedeem: 20,
  idempotencyKey: "0e1b4ec2-bbd7-43d0-a18d-6eb28622a9b1",
};

describe("SMS-confirmed redemption idempotency", () => {
  it("returns the committed transaction after a lost response without subtracting points again", async () => {
    const harness = makeHarness();
    const first = await requestRedeem(harness, validRequest); // Simulates server commit; client misses this response.
    const retry = await requestRedeem(harness, validRequest);

    assert.equal(first.status, 200);
    assert.equal(retry.status, 200);
    assert.equal(first.body.transaction.id, retry.body.transaction.id);
    assert.equal(retry.body.deduplicated, true);
    assert.equal(harness.state.customer.points, 30);
    assert.equal(harness.state.pinValidationCount, 1);
    assert.equal(harness.state.pinDeleteCount, 1);
    assert.equal(harness.state.confirmationSmsCount, 1);
  });

  it("uses the current server balance and leaves points unchanged when it is insufficient", async () => {
    const harness = makeHarness({ balance: 15 });
    const response = await requestRedeem(harness, validRequest);

    assert.equal(response.status, 400);
    assert.match(response.body.error, /Insufficient points/);
    assert.equal(harness.state.customer.points, 15);
    assert.equal(harness.state.transaction, null);
  });

  it("does not allow one request key to replay a different redemption", async () => {
    const harness = makeHarness();
    await requestRedeem(harness, validRequest);

    const conflict = await requestRedeem(harness, {
      ...validRequest,
      pointsToRedeem: 10,
    });

    assert.equal(conflict.status, 409);
    assert.equal(harness.state.customer.points, 30);
    assert.equal(harness.state.pinValidationCount, 1);
  });
});
