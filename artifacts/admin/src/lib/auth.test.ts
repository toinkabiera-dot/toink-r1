import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("wouter", () => ({
  useLocation: () => ["/", vi.fn()],
}));

type AuthModule = typeof import("./auth");

function tokenFor(sessionId: number, accountType: "master" | "sub" = "master") {
  const payload = btoa(JSON.stringify({
    sessionId,
    accountType,
    exp: 2_000_000_000,
  }));
  return `header.${payload}.signature`;
}

function writeSession(
  sessionId: number,
  refreshToken: string,
  accountType: "master" | "sub" = "master",
) {
  localStorage.setItem(`admin_token:${sessionId}`, tokenFor(sessionId, accountType));
  localStorage.setItem(`admin_refresh_token:${sessionId}`, refreshToken);
  localStorage.setItem(`admin_last_refresh_at:${sessionId}`, String(Date.now()));
  localStorage.setItem(
    `admin_session:${sessionId}`,
    JSON.stringify({
      isMaster: accountType === "master",
      fullName: accountType === "master" ? "HQ Admin" : "Branch Manager",
      allowedStations: accountType === "master" ? [] : [12],
      permissions: accountType === "master" ? {} : { customers: true },
    }),
  );
}

function selectSession(sessionId: number) {
  sessionStorage.setItem("admin_active_session_id", String(sessionId));
  localStorage.setItem("admin_last_session_id", String(sessionId));
}

function response(status: number, body?: unknown) {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  } as Response;
}

async function loadAuth(): Promise<AuthModule> {
  return import("./auth");
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetModules();
});

describe("admin session refresh reliability", () => {
  it.each([false, true])(
    "coordinates duplicate refreshes across tabs (Web Locks available: %s)",
    async (webLocksAvailable) => {
      vi.useFakeTimers();
      writeSession(41, "refresh-original");
      selectSession(41);

      if (webLocksAvailable) {
        const lockTails = new Map<string, Promise<void>>();
        Object.defineProperty(navigator, "locks", {
          configurable: true,
          value: {
            request: vi.fn((name: string, callback: () => Promise<unknown>) => {
              const previous = lockTails.get(name) ?? Promise.resolve();
              let release!: () => void;
              const tail = new Promise<void>((resolve) => { release = resolve; });
              lockTails.set(name, tail);
              return previous.then(callback).finally(() => {
                release();
                if (lockTails.get(name) === tail) lockTails.delete(name);
              });
            }),
          },
        });
      } else {
        Object.defineProperty(navigator, "locks", {
          configurable: true,
          value: undefined,
        });
      }

      let resolveRefresh!: (value: Response) => void;
      let refreshRequests = 0;
      vi.stubGlobal("fetch", vi.fn((url: string) => {
        if (url === "/api/auth/admin-refresh") {
          refreshRequests += 1;
          return new Promise<Response>((resolve) => { resolveRefresh = resolve; });
        }
        return Promise.resolve(response(200));
      }));

      // Separate module instances model separate tabs: their in-memory maps differ,
      // while localStorage (including the fallback lease) remains shared.
      const firstTab = await loadAuth();
      const secondTab = await import("./auth?second-tab");
      const firstRefresh = firstTab.tryRefreshAdminSession();
      const secondRefresh = secondTab.tryRefreshAdminSession();

      await vi.waitFor(() => expect(refreshRequests).toBe(1));
      resolveRefresh(response(200, {
        token: tokenFor(41),
        refreshToken: "refresh-rotated",
        isMaster: true,
        fullName: "HQ Admin",
        allowedStations: [],
        permissions: {},
      }));
      await vi.advanceTimersByTimeAsync(200);

      await expect(Promise.all([firstRefresh, secondRefresh])).resolves.toEqual([true, true]);
      expect(refreshRequests).toBe(1);
      expect(localStorage.getItem("admin_refresh_token:41")).toBe("refresh-rotated");
      expect(localStorage.getItem("admin_token:41")).toBe(tokenFor(41));
    },
  );

  it("retries network and server failures without discarding the saved credentials", async () => {
    vi.useFakeTimers();
    writeSession(51, "refresh-still-valid");
    selectSession(51);
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError("network unavailable"))
      .mockResolvedValueOnce(response(503))
      .mockRejectedValueOnce(new TypeError("network unavailable"))
      .mockResolvedValueOnce(response(502));
    vi.stubGlobal("fetch", fetchMock);

    const auth = await loadAuth();
    const refresh = auth.tryRefreshAdminSession();
    await vi.advanceTimersByTimeAsync(10_000);

    await expect(refresh).resolves.toBe(false);
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/auth/admin-refresh")).toHaveLength(4);
    expect(localStorage.getItem("admin_token:51")).toBe(tokenFor(51));
    expect(localStorage.getItem("admin_refresh_token:51")).toBe("refresh-still-valid");
    expect(localStorage.getItem("admin_session:51")).not.toBeNull();
  });

  it("clears only the session that receives a genuine revoked-session response", async () => {
    vi.useFakeTimers();
    writeSession(61, "revoked-master-refresh", "master");
    writeSession(62, "active-sub-refresh", "sub");
    selectSession(61);
    vi.stubGlobal("fetch", vi.fn((url: string) => Promise.resolve(
      url === "/api/auth/admin-refresh" ? response(401) : response(200),
    )));

    const auth = await loadAuth();
    const refresh = auth.tryRefreshAdminSession();
    await vi.advanceTimersByTimeAsync(1_500);

    await expect(refresh).resolves.toBe(false);
    expect(localStorage.getItem("admin_token:61")).toBeNull();
    expect(localStorage.getItem("admin_refresh_token:61")).toBeNull();
    expect(localStorage.getItem("admin_session:61")).toBeNull();
    expect(localStorage.getItem("admin_token:62")).toBe(tokenFor(62, "sub"));
    expect(localStorage.getItem("admin_refresh_token:62")).toBe("active-sub-refresh");
    expect(localStorage.getItem("admin_session:62")).not.toBeNull();
  });

  it("keeps master and subaccount refresh state isolated", async () => {
    writeSession(71, "master-refresh", "master");
    writeSession(72, "sub-refresh", "sub");
    selectSession(71);
    const requestBodies: Array<{ refreshToken?: string }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
      if (url !== "/api/auth/admin-refresh") return response(200);
      const body = JSON.parse(String(options?.body)) as { refreshToken?: string };
      requestBodies.push(body);
      const isMaster = body.refreshToken === "master-refresh";
      const sessionId = isMaster ? 71 : 72;
      return response(200, {
        token: tokenFor(sessionId, isMaster ? "master" : "sub"),
        refreshToken: isMaster ? "master-refresh-next" : "sub-refresh-next",
        isMaster,
        fullName: isMaster ? "HQ Admin" : "Branch Manager",
        allowedStations: isMaster ? [] : [12],
        permissions: isMaster ? {} : { customers: true },
      });
    }));

    const auth = await loadAuth();
    await expect(auth.tryRefreshAdminSession()).resolves.toBe(true);
    selectSession(72);
    await expect(auth.tryRefreshAdminSession()).resolves.toBe(true);

    expect(requestBodies.map((body) => body.refreshToken)).toEqual(["master-refresh", "sub-refresh"]);
    expect(localStorage.getItem("admin_refresh_token:71")).toBe("master-refresh-next");
    expect(localStorage.getItem("admin_refresh_token:72")).toBe("sub-refresh-next");

    selectSession(71);
    expect(auth.getAdminSession()).toMatchObject({ isMaster: true, fullName: "HQ Admin" });
    expect(auth.getAdminRefreshToken()).toBe("master-refresh-next");
    selectSession(72);
    expect(auth.getAdminSession()).toMatchObject({
      isMaster: false,
      fullName: "Branch Manager",
      allowedStations: [12],
    });
    expect(auth.getAdminRefreshToken()).toBe("sub-refresh-next");
  });
});
