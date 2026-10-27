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
  it("coalesces duplicate refresh calls and persists rotated local tokens", async () => {
    writeSession(41, "legacy-refresh");
    selectSession(41);
    let resolveRefresh!: (value: Response) => void;
    const fetchMock = vi.fn((_url: string, _options?: RequestInit) => new Promise<Response>(resolve => { resolveRefresh = resolve; }));
    vi.stubGlobal("fetch", fetchMock);
    const auth = await loadAuth();
    const one = auth.tryRefreshAdminSession();
    const two = auth.tryRefreshAdminSession();
    await vi.waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => url === "/api/auth/admin-refresh")).toHaveLength(1));
    const request = fetchMock.mock.calls.find(([url]) => url === "/api/auth/admin-refresh")?.[1] as RequestInit;
    expect(request.credentials).toBe("same-origin");
    expect(request.headers).toMatchObject({ "x-admin-session-id": "41" });
    expect(JSON.parse(String(request.body))).toMatchObject({ refreshToken: "legacy-refresh" });
    resolveRefresh(response(200, {
      token: tokenFor(41),
      refreshToken: "rotated-refresh",
      isMaster: true,
      fullName: "HQ Admin",
    }));
    await expect(Promise.all([one, two])).resolves.toEqual([true, true]);
    expect(localStorage.getItem("admin_token:41")).toBe(tokenFor(41));
    expect(localStorage.getItem("admin_refresh_token:41")).toBe("rotated-refresh");
    expect(auth.getAdminToken()).toBe(tokenFor(41));
  });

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
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: { request: (_name: string, callback: () => Promise<unknown>) => callback() },
    });
    const refresh = auth.tryRefreshAdminSession();
    await vi.advanceTimersByTimeAsync(22_000);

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
    const requestSessionIds: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
      if (url !== "/api/auth/admin-refresh") return response(200);
      const headers = options?.headers as Record<string, string>;
      const isMaster = headers["x-admin-session-id"] === "71";
      requestSessionIds.push(headers["x-admin-session-id"]);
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

    expect(requestSessionIds).toEqual(["71", "72"]);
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
