import { useEffect } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/lib/auth";
import { 
  useGetAdminDashboard, 
  getGetAdminDashboardQueryKey,
  useGetStationsSummary,
  getGetStationsSummaryQueryKey
} from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Users, Store, Activity, Droplets, AlertTriangle } from "lucide-react";

export default function Dashboard() {
  const [, setLocation] = useLocation();
  const { isAuthenticated } = useAuth();

  useEffect(() => {
    if (!isAuthenticated) {
      setLocation("/login");
    }
  }, [isAuthenticated, setLocation]);

  const { data: dashboard, isLoading: loadingDashboard } = useGetAdminDashboard({
    query: {
      queryKey: getGetAdminDashboardQueryKey(),
      enabled: isAuthenticated
    }
  });

  const { data: stationsSummary, isLoading: loadingStations } = useGetStationsSummary({
    query: {
      queryKey: getGetStationsSummaryQueryKey(),
      enabled: isAuthenticated
    }
  });

  if (!isAuthenticated) return null;

  return (
    <Layout>
      <div className="flex flex-col gap-8">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Command Center</h1>
          <p className="text-muted-foreground mt-1">Network performance overview</p>
        </div>

        {/* Top KPIs */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
          {loadingDashboard ? (
            Array(4).fill(0).map((_, i) => <Skeleton key={i} className="h-32 neumorphic rounded-3xl" />)
          ) : dashboard ? (
            <>
              <KpiCard title="Total Stations" value={dashboard.totalStations} icon={Store} color="text-blue-500" />
              <KpiCard title="Active Customers" value={dashboard.totalCustomers} icon={Users} color="text-green-500" />
              <KpiCard title="Transactions Today" value={dashboard.totalTransactionsToday} icon={Activity} color="text-primary" />
              <KpiCard title="Points Issued" value={dashboard.totalPointsIssued} icon={Droplets} color="text-orange-500" />
            </>
          ) : null}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Station Performance */}
          <div className="lg:col-span-2 flex flex-col gap-6">
            <h2 className="text-2xl font-bold text-foreground">Station Performance</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {loadingStations ? (
                Array(4).fill(0).map((_, i) => <Skeleton key={i} className="h-48 neumorphic rounded-3xl" />)
              ) : stationsSummary?.map(station => (
                <div key={station.stationId} className="neumorphic p-6 flex flex-col cursor-pointer hover:-translate-y-1 transition-transform" onClick={() => setLocation(`/stations/${station.stationId}`)}>
                  <div className="flex justify-between items-center mb-4">
                    <h3 className="text-lg font-bold text-foreground">{station.stationName}</h3>
                    <div className="w-10 h-10 rounded-full neumorphic-inset flex items-center justify-center text-primary font-bold">
                      {station.stationName.charAt(0)}
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4 mt-auto">
                    <div>
                      <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Customers</p>
                      <p className="text-xl font-bold">{station.totalCustomers}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Tx Today</p>
                      <p className="text-xl font-bold text-primary">{station.transactionsToday}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recent Alerts / Activity */}
          <div className="flex flex-col gap-6">
            <h2 className="text-2xl font-bold text-foreground">Live Feed</h2>
            <div className="neumorphic p-6 flex flex-col gap-4">
              {loadingDashboard ? (
                Array(5).fill(0).map((_, i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)
              ) : dashboard?.recentTransactions && dashboard.recentTransactions.length > 0 ? (
                dashboard.recentTransactions.map(tx => (
                  <div key={tx.id} className="flex items-center gap-4 p-3 rounded-2xl hover:bg-background/50 transition-colors">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${tx.type === 'earn' ? 'bg-green-100 text-green-600' : 'bg-orange-100 text-orange-600'}`}>
                      {tx.type === 'earn' ? <Activity size={18} /> : <Droplets size={18} />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">
                        {tx.type === 'earn' ? 'Earned' : 'Redeemed'} <span className="font-bold">{tx.type === 'earn' ? tx.pointsEarned : tx.amount}</span> pts
                      </p>
                      <p className="text-xs text-muted-foreground truncate">{tx.customerName || 'Customer'} @ Station {tx.stationId}</p>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {new Date(tx.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                ))
              ) : (
                <div className="py-8 text-center text-muted-foreground flex flex-col items-center">
                  <AlertTriangle className="w-8 h-8 mb-2 opacity-50" />
                  <p>No recent activity</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}

function KpiCard({ title, value, icon: Icon, color }: { title: string; value: number | string; icon: any; color: string }) {
  return (
    <div className="neumorphic p-6 flex flex-col justify-between h-32 relative overflow-hidden">
      <div className="flex justify-between items-start relative z-10">
        <p className="text-sm font-medium text-muted-foreground uppercase tracking-wider">{title}</p>
        <Icon className={`w-5 h-5 ${color}`} />
      </div>
      <p className="text-3xl font-bold text-foreground relative z-10">{value}</p>
      
      {/* Decorative large icon */}
      <Icon className={`absolute -right-4 -bottom-4 w-24 h-24 opacity-5 ${color}`} />
    </div>
  );
}
