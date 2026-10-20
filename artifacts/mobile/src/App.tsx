//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Switch, Route, Router as WouterRouter } from "wouter";
import { MutationCache, QueryClient, QueryClientProvider, QueryCache } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Layout } from "@/components/Layout";
import NotFound from "@/pages/not-found";
import { setAuthTokenGetter } from "@workspace/api-client-react";
import {
  clearStationSession,
  getStationAccessToken,
  getStationSession,
  tryRefreshSession,
} from "@/lib/session";
import { QueryLoadingTimeoutNotice } from "@/components/QueryLoadingTimeoutNotice";

import Login from "@/pages/login";
import Dashboard from "@/pages/dashboard";
import NewCustomer from "@/pages/customers/new";
import CustomerDetail from "@/pages/customers/detail";
import EarnPoints from "@/pages/earn";
import RedeemPoints from "@/pages/redeem";
import Scan from "@/pages/scan";
import TransactionHistory from "@/pages/transactions";
import FuelLevel from "@/pages/fuel-level";
import StationPerformance from "@/pages/performance";
import Settings from "@/pages/settings";

// Wire up the API client to send the station JWT on every request.
// The token is read fresh from localStorage on each call so it stays
// current after login/logout without requiring a page reload.
setAuthTokenGetter(() => getStationAccessToken());

function handleAuthError(error: unknown) {
  if ((error as { status?: number })?.status !== 401) return;
  void tryRefreshSession().then((refreshed) => {
    if (refreshed) {
      void queryClient.invalidateQueries();
    } else if (!getStationSession()?.refreshToken) {
      clearStationSession();
      window.dispatchEvent(new Event("station-session-expired"));
    }
  });
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: handleAuthError }),
  mutationCache: new MutationCache({ onError: handleAuthError }),
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 0,
      gcTime: 0,
      refetchOnWindowFocus: true,
    },
  },
});

function Router() {
  return (
    <Layout>
      <Switch>
        <Route path="/login" component={Login} />
        <Route path="/dashboard" component={Dashboard} />
        <Route path="/customers/new" component={NewCustomer} />
        <Route path="/customers/:id" component={CustomerDetail} />
        <Route path="/earn/:customerId" component={EarnPoints} />
        <Route path="/redeem/:customerId" component={RedeemPoints} />
        <Route path="/scan" component={Scan} />
        <Route path="/transactions" component={TransactionHistory} />
        <Route path="/fuel-level" component={FuelLevel} />
        <Route path="/performance" component={StationPerformance} />
        <Route path="/settings" component={Settings} />
        <Route path="/" component={Login} />
        <Route component={NotFound} />
      </Switch>
    </Layout>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
          <QueryLoadingTimeoutNotice />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
