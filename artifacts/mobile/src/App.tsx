import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Layout } from "@/components/Layout";
import NotFound from "@/pages/not-found";

import Login from "@/pages/login";
import Dashboard from "@/pages/dashboard";
import NewCustomer from "@/pages/customers/new";
import CustomerDetail from "@/pages/customers/detail";
import EarnPoints from "@/pages/earn";
import RedeemPoints from "@/pages/redeem";
import Scan from "@/pages/scan";
import TransactionHistory from "@/pages/transactions";
import FuelLevel from "@/pages/fuel-level";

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
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
