//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Switch, Route, Router as WouterRouter, Redirect } from "wouter";
import { QueryClient, QueryClientProvider, QueryCache, MutationCache } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import { NotificationCenter } from "@/components/NotificationCenter";
import Login from "@/pages/login";
import Dashboard from "@/pages/dashboard";
import Stations from "@/pages/stations/index";
import StationDetail from "@/pages/stations/detail";
import Transactions from "@/pages/transactions";
import Customers from "@/pages/customers/index";
import Analytics from "@/pages/analytics/index";
import Redemptions from "@/pages/analytics/redemptions";
import Notifications from "@/pages/notifications";
import Settings from "@/pages/settings/index";
import PointRates from "@/pages/point-rates/index";
import Rewards from "@/pages/rewards/index";
import Devices from "@/pages/devices/index";
import Subaccounts from "@/pages/subaccounts/index";
import { getAdminToken, removeAdminToken } from "@/lib/auth";
import { setAuthTokenGetter } from "@workspace/api-client-react";

setAuthTokenGetter(() => getAdminToken());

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
      removeAdminToken();
      // Hard redirect so React state is fully reset.
      window.location.replace(
        import.meta.env.BASE_URL
          ? `${import.meta.env.BASE_URL.replace(/\/$/, "")}/login`
          : "/admin/login",
      );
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
      <Route path="/transactions" component={Transactions} />
      <Route path="/redeem-history" component={Redemptions} />
      <Route path="/customers" component={Customers} />
      <Route path="/analytics" component={Analytics} />
      <Route path="/analytics/redemptions" component={Redemptions} />
      <Route path="/notifications" component={Notifications} />
      <Route path="/point-rates" component={PointRates} />
      <Route path="/rewards" component={Rewards} />
      <Route path="/devices" component={Devices} />
      <Route path="/subaccounts" component={Subaccounts} />
      <Route path="/settings" component={Settings} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
        <NotificationCenter />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
