import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import test from "node:test";

const mobileDir = fileURLToPath(new URL("..", import.meta.url));
const serviceWorkerSource = readFileSync(`${mobileDir}/public/sw.js`, "utf8");
const pageSource = readFileSync(`${mobileDir}/index.html`, "utf8");

function createResponse(body, ok = true) {
  return {
    body,
    ok,
    async text() {
      return body;
    },
    clone() {
      return createResponse(body, ok);
    },
  };
}

function requestKey(request) {
  return typeof request === "string" ? request : request.url;
}

function createServiceWorker(source = serviceWorkerSource, fetchImpl = async () => {
  throw new Error("offline");
}) {
  const listeners = new Map();
  const cacheData = new Map();
  const cacheNames = {
    async open(name) {
      if (!cacheData.has(name)) cacheData.set(name, new Map());
      const entries = cacheData.get(name);
      return {
        async addAll(urls) {
          for (const url of urls) {
            entries.set(url, createResponse(`pre-cached:${url}`));
          }
        },
        async match(request) {
          return entries.get(requestKey(request))?.clone();
        },
        async put(request, response) {
          entries.set(requestKey(request), response.clone());
        },
      };
    },
    async keys() {
      return [...cacheData.keys()];
    },
    async delete(name) {
      return cacheData.delete(name);
    },
  };
  const self = {
    location: { origin: "https://r1.example" },
    skipWaitingCalled: false,
    claimCalled: false,
    clients: {
      async claim() {
        self.claimCalled = true;
      },
    },
    skipWaiting() {
      self.skipWaitingCalled = true;
    },
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
  };
  const context = {
    self,
    caches: cacheNames,
    fetch: fetchImpl,
    URL,
    Promise,
    Error,
  };
  vm.runInNewContext(source, context, { filename: "sw.js" });

  return {
    cacheData,
    cacheNames,
    listeners,
    self,
    async dispatchLifecycle(type) {
      const work = [];
      listeners.get(type)({ waitUntil(promise) { work.push(promise); } });
      await Promise.all(work);
    },
    async dispatchFetch(request) {
      let responsePromise;
      listeners.get("fetch")({
        request,
        respondWith(promise) { responsePromise = promise; },
      });
      assert.ok(responsePromise, "service worker should respond to the request");
      return responsePromise;
    },
  };
}

function getCacheVersion() {
  const match = serviceWorkerSource.match(/const CACHE_VERSION = ['"]([^'"]+)['"]/);
  assert.ok(match, "service worker should declare a versioned cache");
  return match[1];
}

test("install precaches the app shell in the current versioned cache", async () => {
  const worker = createServiceWorker();

  await worker.dispatchLifecycle("install");

  const cacheName = `r1-loyalty-${getCacheVersion()}`;
  assert.deepEqual(await worker.cacheNames.keys(), [cacheName]);
  assert.deepEqual([...worker.cacheData.get(cacheName).keys()], [
    "/mobile/",
    "/mobile/index.html",
    "/mobile/manifest.json",
  ]);
  assert.equal(worker.self.skipWaitingCalled, true);
});

test("activating a newer worker retires old app caches and keeps unrelated caches", async () => {
  const currentVersion = getCacheVersion();
  const nextVersion = `${currentVersion}-test-upgrade`;
  const nextWorkerSource = serviceWorkerSource.replace(
    /const CACHE_VERSION = ['"][^'"]+['"]/,
    `const CACHE_VERSION = '${nextVersion}'`,
  );
  const worker = createServiceWorker(nextWorkerSource);
  worker.cacheData.set(`r1-loyalty-${currentVersion}`, new Map());
  worker.cacheData.set("r1-loyalty-older", new Map());
  worker.cacheData.set("unrelated-cache", new Map());

  await worker.dispatchLifecycle("install");
  await worker.dispatchLifecycle("activate");

  assert.deepEqual(
    new Set(await worker.cacheNames.keys()),
    new Set([`r1-loyalty-${nextVersion}`, "unrelated-cache"]),
  );
  assert.equal(worker.self.claimCalled, true);
});

for (const asset of [
  { name: "hashed JavaScript", extension: "js", destination: "script" },
  { name: "hashed CSS", extension: "css", destination: "style" },
]) {
  test(`online ${asset.name} requests fetch and cache the fresh response`, async () => {
    const requestUrl = `https://r1.example/mobile/assets/app-a1b2c3.${asset.extension}`;
    let fetchOptions;
    const worker = createServiceWorker(serviceWorkerSource, async (_request, options) => {
      fetchOptions = options;
      return createResponse(`fresh ${asset.extension}`);
    });

    const response = await worker.dispatchFetch({
      url: requestUrl,
      destination: asset.destination,
      mode: "no-cors",
    });
    const cached = await (await worker.cacheNames.open(`r1-loyalty-${getCacheVersion()}`))
      .match({ url: requestUrl });

    assert.equal(response.body, `fresh ${asset.extension}`);
    assert.equal(cached.body, `fresh ${asset.extension}`);
    assert.equal(fetchOptions.cache, "no-cache");
  });

  test(`offline ${asset.name} requests fall back to the cached response`, async () => {
    const requestUrl = `https://r1.example/mobile/assets/app-a1b2c3.${asset.extension}`;
    const worker = createServiceWorker();
    const cache = await worker.cacheNames.open(`r1-loyalty-${getCacheVersion()}`);
    await cache.put({ url: requestUrl }, createResponse(`cached ${asset.extension}`));

    const response = await worker.dispatchFetch({
      url: requestUrl,
      destination: asset.destination,
      mode: "no-cors",
    });

    assert.equal(response.body, `cached ${asset.extension}`);
  });
}

test("offline navigation falls back to the cached app shell", async () => {
  const worker = createServiceWorker();
  await worker.dispatchLifecycle("install");

  const response = await worker.dispatchFetch({
    url: "https://r1.example/mobile/fuel-level",
    destination: "document",
    mode: "navigate",
  });

  assert.equal(response.body, "pre-cached:/mobile/index.html");
});

const refreshScript = pageSource
  .split(/<script(?:\s[^>]*)?>/i)
  .map((script) => script.split(/<\/script>/i, 1)[0])
  .find((script) => script.includes("checkForFreshVersion"));
assert.ok(refreshScript, "index.html should contain the refresh guard script");

function createPageHarness({ queue = [], edited = false } = {}) {
  const listeners = new Map();
  const timers = [];
  const statusMessage = { textContent: "New version available" };
  const location = {
    href: "https://r1.example/mobile/",
    origin: "https://r1.example",
    pathname: "/mobile/",
    reloadCount: 0,
    reload() {
      this.reloadCount += 1;
    },
  };
  class HTMLInputElement {}
  class HTMLTextAreaElement {}
  class HTMLSelectElement {}
  const input = Object.assign(new HTMLInputElement(), {
    disabled: false,
    type: "text",
    defaultValue: "saved",
    value: edited ? "unsaved" : "saved",
  });
  const currentAssets = [
    { tagName: "SCRIPT", attributes: { src: "/mobile/assets/app-old.js" } },
    { tagName: "LINK", attributes: { href: "/mobile/assets/app-old.css" } },
  ];
  const latestAssets = [
    { tagName: "SCRIPT", attributes: { src: "/mobile/assets/app-new.js" } },
    { tagName: "LINK", attributes: { href: "/mobile/assets/app-new.css" } },
  ];
  function nodesFor(assets) {
    return assets.map(({ tagName, attributes }) => ({
      tagName,
      getAttribute(name) {
        return attributes[name];
      },
    }));
  }
  const document = {
    hidden: false,
    querySelectorAll(selector) {
      if (selector === "input, textarea, select") return [input];
      return nodesFor(currentAssets);
    },
    querySelector(selector) {
      return selector === "#r1-sw-update-banner span" ? statusMessage : null;
    },
    addEventListener(type, handler) {
      const handlers = listeners.get(`document:${type}`) ?? [];
      handlers.push(handler);
      listeners.set(`document:${type}`, handlers);
    },
  };
  const window = {
    location,
    setTimeout(callback) {
      timers.push(callback);
      return timers.length;
    },
    clearTimeout() {},
    addEventListener(type, handler) {
      const handlers = listeners.get(type) ?? [];
      handlers.push(handler);
      listeners.set(type, handlers);
    },
    dispatchEvent(event) {
      for (const handler of listeners.get(event.type) ?? []) handler(event);
    },
  };
  const localStorage = {
    getItem(key) {
      return key === "fuelLevelOfflineQueue" ? JSON.stringify(queue) : null;
    },
  };
  const sessionValues = new Map();
  const sessionStorage = {
    getItem(key) { return sessionValues.get(key) ?? null; },
    setItem(key, value) { sessionValues.set(key, value); },
    removeItem(key) { sessionValues.delete(key); },
  };
  const context = {
    window,
    document,
    navigator: { onLine: true },
    localStorage,
    sessionStorage,
    URL,
    Date,
    Array,
    JSON,
    Promise,
    HTMLInputElement,
    HTMLTextAreaElement,
    HTMLSelectElement,
    DOMParser: class {
      parseFromString() {
        return { querySelectorAll: () => nodesFor(latestAssets) };
      }
    },
    fetch: async () => ({
      ok: true,
      async text() { return "<html>new build</html>"; },
    }),
  };
  vm.runInNewContext(refreshScript, context, { filename: "index-refresh.js" });

  return {
    listeners,
    location,
    sessionValues,
    statusMessage,
    async triggerAutomaticRefresh() {
      for (const handler of listeners.get("pageshow") ?? []) await handler();
    },
    triggerServiceWorkerRefresh() {
      window.dispatchEvent({ type: "r1-sw-update-refresh" });
    },
  };
}

for (const refreshPath of ["service-worker banner", "automatic asset check"]) {
  for (const pendingWork of [
    { name: "unsaved form edits", options: { edited: true }, message: "Save form changes before refreshing" },
    { name: "queued offline shifts", options: { queue: [{ id: "shift-1" }] }, message: "Sync pending shifts before refreshing" },
  ]) {
    test(`${refreshPath} blocks refresh while ${pendingWork.name} remain`, async () => {
      const page = createPageHarness(pendingWork.options);

      if (refreshPath === "service-worker banner") {
        page.triggerServiceWorkerRefresh();
      } else {
        await page.triggerAutomaticRefresh();
      }

      assert.equal(page.location.reloadCount, 0);
      if (refreshPath === "service-worker banner") {
        assert.equal(page.statusMessage.textContent, pendingWork.message);
      }
    });
  }
}

test("both refresh paths reload when no offline work or edits remain", async () => {
  const bannerPath = createPageHarness();
  bannerPath.triggerServiceWorkerRefresh();
  assert.equal(bannerPath.location.reloadCount, 1);

  const automaticPath = createPageHarness();
  await automaticPath.triggerAutomaticRefresh();
  assert.equal(automaticPath.location.reloadCount, 1);
});
