import { Switch, Route, Router as WouterRouter, Redirect } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import { NotificationCenter } from "@/components/NotificationCenter";
import Login from "@/pages/login";
import Dashboard from "@/pages/dashboard";
import Stations from "@/pages/stations/index";
import StationDetail from "@/pages/stations/detail";
import Customers from "@/pages/customers/index";
import Analytics from "@/pages/analytics/index";
import Settings from "@/pages/settings/index";
import PointRates from "@/pages/point-rates/index";
import Rewards from "@/pages/rewards/index";
import Devices from "@/pages/devices/index";
import Subaccounts from "@/pages/subaccounts/index";
import FuelLevelDashboard from "@/pages/fuel-level/index";
import { getAdminToken } from "@/lib/auth";
import { setAuthTokenGetter } from "@workspace/api-client-react";

setAuthTokenGetter(() => getAdminToken());

const queryClient = new QueryClient({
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
    <Switch>
      <Route path="/" component={() => <Redirect to="/dashboard" />} />
      <Route path="/login" component={Login} />
      <Route path="/dashboard" component={Dashboard} />
      <Route path="/stations" component={Stations} />
      <Route path="/stations/:id" component={StationDetail} />
      <Route path="/customers" component={Customers} />
      <Route path="/analytics" component={Analytics} />
      <Route path="/point-rates" component={PointRates} />
      <Route path="/rewards" component={Rewards} />
      <Route path="/devices" component={Devices} />
      <Route path="/subaccounts" component={Subaccounts} />
      <Route path="/fuel-level" component={FuelLevelDashboard} />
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
