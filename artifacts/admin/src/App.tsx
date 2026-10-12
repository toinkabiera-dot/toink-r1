//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useEffect, useState } from "react";
import { Switch, Route, Router as WouterRouter, Redirect } from "wouter";
import { QueryClient, QueryClientProvider, QueryCache, MutationCache } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import { NotificationCenter } from "@/components/NotificationCenter";
import { ApkUpdatePrompt } from "@/components/ApkUpdatePrompt";
import { QueryLoadingTimeoutNotice } from "@/components/QueryLoadingTimeoutNotice";
import Login from "@/pages/login";
import Dashboard from "@/pages/dashboard";
import Stations from "@/pages/stations/index";
import StationDetail from "@/pages/stations/detail";
import Customers from "@/pages/customers/index";
import Analytics from "@/pages/analytics/index";
import Settings from "@/pages/settings/index";
import PointRates from "@/pages/point-rates/index";
import Rewards from "@/pages/rewards/index";
import NotificationsPage from "@/pages/notifications/index";
import Devices from "@/pages/devices/index";
import Subaccounts from "@/pages/subaccounts/index";
import FuelLevelDashboard from "@/pages/fuel-level/index";
import Posts from "@/pages/posts/index";
import Transactions from "@/pages/transactions/index";
import EarnApprovals from "@/pages/approvals/index";
import {
  getAdminAccessToken,
  getAdminRefreshToken,
  getAdminToken,
  removeAdminToken,
  tryRefreshAdminSession,
} from "@/lib/auth";
import { setAuthTokenGetter } from "@workspace/api-client-react";

setAuthTokenGetter(() => getAdminAccessToken());

let authRecoveryInFlight: Promise<void> | null = null;

function adminLoginUrl() {
  return import.meta.env.BASE_URL
    ? `${import.meta.env.BASE_URL.replace(/\/$/, "")}/login`
    : "/admin/login";
}

/**
 * Global 401 handler — fires when any query or mutation receives an
 * Unauthorized response (expired / revoked token).  Clears the stored
 * token and sends the admin to /login so they see a clean login screen
 * instead of broken error states.  This is the ONLY automatic logout
 * path; all other navigations require the admin to tap "Sign Out".
 */
function handleAuthError(error: unknown) {
  const status = (error as { status?: number })?.status;
  if (status === 401) {
    // Only act if there's actually a token stored (avoids redirect loops
    // on the login page itself where there is no token yet).
    if (getAdminToken()) {
      if (getAdminRefreshToken()) {
        if (!authRecoveryInFlight) {
          authRecoveryInFlight = tryRefreshAdminSession()
            .then((refreshed) => {
              if (refreshed) {
                void queryClient.invalidateQueries();
                return;
              }
              if (!getAdminToken()) window.location.replace(adminLoginUrl());
            })
            .finally(() => {
              authRecoveryInFlight = null;
            });
        }
        return;
      }
      removeAdminToken();
      // Hard redirect so React state is fully reset.
      window.location.replace(adminLoginUrl());
    }
  }
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: handleAuthError }),
  mutationCache: new MutationCache({ onError: handleAuthError }),
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => {
        // Never retry 401s — the token is expired; retry won't help.
        if ((error as { status?: number })?.status === 401) return false;
        return failureCount < 1;
      },
      staleTime: 0,
      gcTime: 0,
      refetchOnWindowFocus: true,
    },
  },
});

function Router() {
  return (
    <Switch>
      <Route path="/" component={() => <Redirect to="/dashboard" />} />
      <Route path="/login" component={Login} />
      <Route path="/dashboard" component={Dashboard} />
      <Route path="/stations" component={Stations} />
      <Route path="/stations/:id" component={StationDetail} />
      <Route path="/customers" component={Customers} />
      <Route path="/transactions" component={Transactions} />
      <Route path="/approvals" component={EarnApprovals} />
      <Route path="/analytics" component={Analytics} />
      <Route path="/notifications" component={NotificationsPage} />
      <Route path="/point-rates" component={PointRates} />
      <Route path="/rewards" component={Rewards} />
      <Route path="/devices" component={Devices} />
      <Route path="/subaccounts" component={Subaccounts} />
      <Route path="/fuel-level" component={FuelLevelDashboard} />
      <Route path="/posts" component={Posts} />
      <Route path="/settings" component={Settings} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  const [sessionReady, setSessionReady] = useState(false);
  const [sessionTimedOut, setSessionTimedOut] = useState(false);

  useEffect(() => {
    if (sessionReady) return;
    const timeout = window.setTimeout(() => setSessionTimedOut(true), 15_000);
    return () => window.clearTimeout(timeout);
  }, [sessionReady]);

  useEffect(() => {
    let cancelled = false;

    async function initializeSession() {
      const hadRefreshToken = Boolean(getAdminRefreshToken());
      if (hadRefreshToken) {
        await tryRefreshAdminSession();
        if (!getAdminToken() && !getAdminRefreshToken()) {
          window.location.replace(adminLoginUrl());
        }
      }
      if (!cancelled) setSessionReady(true);
    }

    const refreshIfDue = () => {
      if (document.visibilityState === "visible") {
        void getAdminAccessToken();
      }
    };
    void initializeSession();
    const timer = window.setInterval(refreshIfDue, 45 * 60 * 1000);
    document.addEventListener("visibilitychange", refreshIfDue);
    window.addEventListener("pageshow", refreshIfDue);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfDue);
      window.removeEventListener("pageshow", refreshIfDue);
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          {sessionReady ? (
            <>
              <Router />
              <NotificationCenter />
              <ApkUpdatePrompt />
            </>
          ) : (
            <div className="min-h-screen bg-background px-5 py-10" role="status" aria-busy={!sessionTimedOut}>
              <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
                {sessionTimedOut ? (
                  <div className="neumorphic rounded-2xl p-6 text-center">
                    <p className="font-semibold text-foreground">Admin sign-in is taking longer than expected.</p>
                    <p className="mt-2 text-sm text-muted-foreground">Check your connection, then retry.</p>
                    <button
                      type="button"
                      onClick={() => window.location.reload()}
                      className="mt-4 rounded-full bg-primary px-5 py-2 text-sm font-bold text-white"
                    >
                      Retry
                    </button>
                  </div>
                ) : (
                  <>
                    <p className="text-sm text-muted-foreground">Checking admin session…</p>
                    <div className="h-20 animate-pulse rounded-2xl bg-muted" />
                    <div className="h-40 animate-pulse rounded-2xl bg-muted" />
                  </>
                )}
              </div>
            </div>
          )}
          <QueryLoadingTimeoutNotice />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
