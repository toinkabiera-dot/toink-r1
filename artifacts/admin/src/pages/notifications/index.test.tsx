import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NotificationsPage from "./index";
import { NOTIFICATION_POLL_INTERVAL_MS } from "@/lib/notifications";

const mockAuth = vi.hoisted(() => ({ isMaster: true }));
const mockLocation = vi.hoisted(() => ({ set: vi.fn() }));

vi.mock("@/components/layout", () => ({
  Layout: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ isAuthenticated: true, isMaster: mockAuth.isMaster }),
  getAdminToken: () => "test-admin-token",
}));

vi.mock("@/lib/fcm", () => ({
  getCurrentFCMToken: vi.fn(),
  initFCM: vi.fn(),
}));

vi.mock("@workspace/api-client-react", () => ({
  getGetAdminCustomerTransactionsQueryKey: () => [],
  useGetAdminCustomerTransactions: () => ({}),
}));

vi.mock("wouter", () => ({
  useLocation: () => ["/notifications", mockLocation.set],
}));

const webViewUserAgent =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36; wv)";
const browserUserAgents = [
  [
    "Chrome",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36",
  ],
  [
    "Firefox",
    "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:136.0) Gecko/20100101 Firefox/136.0",
  ],
] as const;

const feedItem = {
  id: 204,
  title: "👤 New customer registered",
  body: "Maya Santos joined the loyalty program.",
  type: "new_customer",
  timestamp: 1_791_600_000_000,
};
const deletedFeedItem = {
  ...feedItem,
  id: 203,
  title: "👤 Archived customer notification",
  body: "Previously archived notification",
};
const approvalFeedItem = {
  id: 205,
  title: "Earn approval needed",
  body: "Possible duplicate: Maya Santos has 5 points held at demo. Tap to review.",
  type: "approval_needed",
  timestamp: 1_791_600_000_100,
  approvalId: 301,
  stationName: "demo",
  customerName: "Maya Santos",
};

function setBrowserEnvironment(userAgent: string) {
  Object.defineProperty(navigator, "userAgent", {
    configurable: true,
    value: userAgent,
  });
  Object.defineProperty(window, "isSecureContext", {
    configurable: true,
    value: true,
  });
  Object.defineProperty(window, "Notification", {
    configurable: true,
    value: { permission: "default" },
  });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {},
  });
  Object.defineProperty(window, "PushManager", {
    configurable: true,
    value: class PushManager {},
  });
}

function mockFeedRequest(activeItems = [feedItem]) {
  const request = vi.fn().mockImplementation((url: string) => Promise.resolve({
    ok: true,
    json: async () => ({
      items: String(url).includes("view=deleted") ? [deletedFeedItem] : activeItems,
    }),
  }));
  vi.stubGlobal("fetch", request);
  return request;
}

describe("Notifications page browser fallbacks", () => {
  beforeEach(() => {
    localStorage.clear();
    mockAuth.isMaster = true;
    mockLocation.set.mockClear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("keeps the server feed polling and visible in Android WebView without a push warning", async () => {
    setBrowserEnvironment(webViewUserAgent);
    const request = mockFeedRequest();
    const setIntervalSpy = vi.spyOn(window, "setInterval");

    render(<NotificationsPage />);

    expect(await screen.findByText("Maya Santos joined the loyalty program.")).toBeTruthy();
    expect(screen.getByText("Recent activity")).toBeTruthy();
    expect(screen.queryByText("Admin push notifications")).toBeNull();
    expect(screen.queryByText(/does not support push notifications/i)).toBeNull();

    const pollingCallback = setIntervalSpy.mock.calls.find(
      ([, delay]) => delay === NOTIFICATION_POLL_INTERVAL_MS,
    )?.[0];
    expect(pollingCallback).toBeTypeOf("function");
    await act(async () => {
      (pollingCallback as () => void)();
    });
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    expect(request).toHaveBeenNthCalledWith(
      2,
      "/api/notifications/feed",
      { headers: { Authorization: "Bearer test-admin-token" } },
    );
  });

  it.each(browserUserAgents)(
    "shows push setup controls in supported %s sessions",
    async (_browser, userAgent) => {
      setBrowserEnvironment(userAgent);
      mockFeedRequest();

      render(<NotificationsPage />);

      expect(await screen.findByText("Admin push notifications")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Allow notifications" })).toBeTruthy();
      expect(screen.queryByText(/does not support push notifications/i)).toBeNull();
    },
  );

  it("hides archive controls and never requests deleted notifications for a subaccount", async () => {
    mockAuth.isMaster = false;
    setBrowserEnvironment(webViewUserAgent);
    const request = mockFeedRequest();

    render(<NotificationsPage />);

    expect(await screen.findByText("Maya Santos joined the loyalty program.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Deleted" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Delete notification from/ }),
    ).toBeNull();
    expect(request.mock.calls.some(([url]) => String(url).includes("view=deleted"))).toBe(false);
    expect(request.mock.calls.some(([, options]) => options?.method === "DELETE")).toBe(false);
  });

  it("opens Approvals when an approval-needed notification is clicked", async () => {
    setBrowserEnvironment(webViewUserAgent);
    mockFeedRequest([approvalFeedItem]);

    render(<NotificationsPage />);

    expect(await screen.findByText(approvalFeedItem.body)).toBeTruthy();
    fireEvent.click(screen.getByTestId("button-notification-205"));

    expect(mockLocation.set).toHaveBeenCalledWith("/approvals");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows archive controls and loads the Deleted view for a Master Admin", async () => {
    mockAuth.isMaster = true;
    setBrowserEnvironment(webViewUserAgent);
    const request = mockFeedRequest();

    render(<NotificationsPage />);

    expect(await screen.findByText("Maya Santos joined the loyalty program.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Deleted" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Delete notification from New customer registered" }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Deleted" }));

    await waitFor(() => {
      expect(request.mock.calls.some(([url]) => String(url).includes("view=deleted"))).toBe(true);
    });
    expect(await screen.findByText("Previously archived notification")).toBeTruthy();
  });

  it("hides already-loaded archived notifications when a session changes to a subaccount", async () => {
    setBrowserEnvironment(webViewUserAgent);
    const request = mockFeedRequest();
    const { rerender } = render(<NotificationsPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Deleted" }));
    expect(await screen.findByText("Previously archived notification")).toBeTruthy();

    mockAuth.isMaster = false;
    rerender(<NotificationsPage />);

    expect(await screen.findByText("Recent activity")).toBeTruthy();
    expect(screen.queryByText("Previously archived notification")).toBeNull();
    expect(screen.queryByRole("button", { name: "Deleted" })).toBeNull();
    expect(request.mock.calls.filter(([url]) => String(url).includes("view=deleted"))).toHaveLength(1);
  });
});
