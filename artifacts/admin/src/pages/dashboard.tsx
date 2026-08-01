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
import { Skeleton } from "@/components/ui/skeleton";
import { Users, Store, Activity, Droplets, AlertTriangle, TrendingUp, TrendingDown, User, Fuel, MapPin, Clock, Calendar } from "lucide-react";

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

          {/* Live Feed */}
          <div className="flex flex-col gap-6">
            <h2 className="text-2xl font-bold text-foreground">Live Feed</h2>
            <div className="neumorphic p-4 flex flex-col gap-3 max-h-[720px] overflow-y-auto">
              {loadingDashboard ? (
                Array(5).fill(0).map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-2xl" />)
              ) : dashboard?.recentTransactions && dashboard.recentTransactions.length > 0 ? (
                dashboard.recentTransactions.map(tx => {
                  const isEarn = tx.type === 'earn';
                  const pts = isEarn ? tx.pointsEarned : Math.abs(tx.pointsEarned ?? 0);
                  const dt = new Date(tx.createdAt);
                  const timeStr = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                  const dateStr = dt.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
                  return (
                    <div key={tx.id} className={`rounded-xl p-2 border transition-colors ${isEarn ? 'bg-green-50/60 border-green-200/60 dark:bg-green-950/20 dark:border-green-800/40' : 'bg-orange-50/60 border-orange-200/60 dark:bg-orange-950/20 dark:border-orange-800/40'}`}>
                      {/* Row 1: badge + pts + time/date */}
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${isEarn ? 'bg-green-500 text-white' : 'bg-orange-500 text-white'}`}>
                            {isEarn ? <TrendingUp size={10} /> : <TrendingDown size={10} />}
                          </div>
                          <span className={`text-xs font-bold shrink-0 ${isEarn ? 'text-green-700 dark:text-green-400' : 'text-orange-700 dark:text-orange-400'}`}>
                            {isEarn ? '+' : '−'}{pts} pts
                          </span>
                          {isEarn && tx.fuelType && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] bg-background/70 border border-border/50 rounded-full px-1.5 py-px text-muted-foreground shrink-0">
                              <Fuel size={8} />{tx.fuelType}
                            </span>
                          )}
                          {!isEarn && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] bg-background/70 border border-border/50 rounded-full px-1.5 py-px text-muted-foreground shrink-0">
                              Redeemed
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground">
                            <Clock size={8} />{timeStr}
                          </span>
                          <span className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground">
                            <Calendar size={8} />{dateStr}
                          </span>
                        </div>
                      </div>
                      {/* Row 2: customer name + phone */}
                      <div className="flex items-center gap-1 mb-0.5">
                        <User size={9} className="text-muted-foreground shrink-0" />
                        <span className="text-[10px] font-semibold text-foreground truncate">{tx.customerName || '—'}</span>
                        {(tx as any).customerPhone && (
                          <span className="text-[10px] text-muted-foreground shrink-0">· {(tx as any).customerPhone}</span>
                        )}
                      </div>
                      {/* Row 3: staff + station + balance */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-px">
                        {tx.staffName && (
                          <span className="text-[10px] text-muted-foreground">
                            Staff: <span className="font-medium text-foreground">{tx.staffName}</span>
                          </span>
                        )}
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground">
                          <MapPin size={8} />
                          <span className="font-medium text-foreground">{(tx as any).stationName || `Station ${tx.stationId}`}</span>
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          Bal: <span className="font-medium text-foreground">{tx.balanceAfter} pts</span>
                        </span>
                      </div>
                    </div>
                  );
                })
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
