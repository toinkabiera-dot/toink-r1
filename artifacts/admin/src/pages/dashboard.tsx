import { useEffect, useState, useMemo } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/lib/auth";
import { 
  useGetAdminDashboard, 
  getGetAdminDashboardQueryKey,
  useGetStationsSummary,
  getGetStationsSummaryQueryKey,
  useListStations,
} from "@workspace/api-client-react";
import { useQuery } from "@tanstack/react-query";
import { Layout } from "@/components/layout";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Users, Store, Activity, Droplets, AlertTriangle,
  TrendingUp, TrendingDown, User, Fuel, MapPin, Clock,
  Calendar, ChevronDown, Filter,
} from "lucide-react";

// ─── date helpers ────────────────────────────────────────────────────────────
function toYMD(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type DatePreset = "today" | "yesterday" | "7d" | "30d" | "all";

function presetRange(p: DatePreset): { dateFrom?: string; dateTo?: string } {
  const now = new Date();
  const today = toYMD(now);
  if (p === "today") return { dateFrom: today, dateTo: today };
  if (p === "yesterday") {
    const y = new Date(now); y.setDate(y.getDate() - 1);
    const ymd = toYMD(y);
    return { dateFrom: ymd, dateTo: ymd };
  }
  if (p === "7d") {
    const from = new Date(now); from.setDate(from.getDate() - 6);
    return { dateFrom: toYMD(from), dateTo: today };
  }
  if (p === "30d") {
    const from = new Date(now); from.setDate(from.getDate() - 29);
    return { dateFrom: toYMD(from), dateTo: today };
  }
  return {}; // "all" — no date filter
}

const DATE_PRESETS: { key: DatePreset; label: string }[] = [
  { key: "today",     label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d",        label: "7 Days" },
  { key: "30d",       label: "30 Days" },
  { key: "all",       label: "All Time" },
];

// ─── API base (same pattern as custom-fetch) ─────────────────────────────────
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

async function fetchFeed(params: Record<string, string>) {
  const qs = new URLSearchParams(params).toString();
  const url = `${BASE}/api/admin/transactions${qs ? `?${qs}` : ""}`;
  const token = localStorage.getItem("adminToken") ?? sessionStorage.getItem("adminToken") ?? "";
  const res = await fetch(url, {
    headers: { Authorization: token ? `Bearer ${token}` : "" },
  });
  if (!res.ok) throw new Error("Failed to load feed");
  return res.json();
}

// ─── Live Feed sub-component ─────────────────────────────────────────────────
function LiveFeed() {
  const [stationDropOpen, setStationDropOpen] = useState(false);
  const [feedStationId, setFeedStationId]     = useState<number | undefined>(undefined);
  const [datePreset, setDatePreset]           = useState<DatePreset>("today");

  const { data: stations = [] } = useListStations();
  const selectedStation = stations.find(s => s.id === feedStationId);

  const queryParams = useMemo(() => {
    const p: Record<string, string> = { limit: "50" };
    if (feedStationId !== undefined) p.stationId = String(feedStationId);
    const range = presetRange(datePreset);
    if (range.dateFrom) p.dateFrom = range.dateFrom;
    if (range.dateTo)   p.dateTo   = range.dateTo;
    return p;
  }, [feedStationId, datePreset]);

  const { data: feed = [], isLoading } = useQuery<any[]>({
    queryKey: ["admin-feed", queryParams],
    queryFn:  () => fetchFeed(queryParams),
    refetchInterval: 30_000, // live-ish: auto-refresh every 30 s
  });

  return (
    <div className="flex flex-col gap-4">
      {/* ── Header row ──────────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-2xl font-bold text-foreground">Live Feed</h2>
        <span className="flex items-center gap-1 text-[11px] text-muted-foreground bg-green-100 border border-green-200 rounded-full px-2 py-0.5">
          <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse inline-block" />
          auto-refresh
        </span>
      </div>

      {/* ── Filters ─────────────────────────────────────────────── */}
      <div className="neumorphic p-3 flex flex-wrap gap-3 items-end" style={{ transform: "none" }}>
        {/* Station picker */}
        <div className="flex flex-col gap-1">
          <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
            <Filter size={9} /> Station
          </label>
          <div className="relative">
            <button
              onClick={() => setStationDropOpen(o => !o)}
              className="flex items-center gap-1.5 h-9 px-3 rounded-xl neumorphic text-xs font-semibold text-foreground min-w-[150px] justify-between"
              style={{ transform: "none" }}
            >
              <span className="truncate">{selectedStation ? selectedStation.name : "All Stations"}</span>
              <ChevronDown className={`w-3.5 h-3.5 text-muted-foreground shrink-0 transition-transform ${stationDropOpen ? "rotate-180" : ""}`} />
            </button>
            {stationDropOpen && (
              <div className="absolute top-10 left-0 z-50 rounded-2xl overflow-hidden min-w-[180px] py-1.5 bg-card border border-border/50 shadow-2xl">
                <button
                  onClick={() => { setFeedStationId(undefined); setStationDropOpen(false); }}
                  className={`w-full text-left px-3 py-2 text-xs font-semibold hover:bg-primary/10 transition-colors ${feedStationId === undefined ? "text-primary" : "text-foreground"}`}
                >All Stations</button>
                {stations.map(st => (
                  <button
                    key={st.id}
                    onClick={() => { setFeedStationId(st.id); setStationDropOpen(false); }}
                    className={`w-full text-left px-3 py-2 text-xs font-semibold hover:bg-primary/10 transition-colors ${feedStationId === st.id ? "text-primary" : "text-foreground"}`}
                  >{st.name}</button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Date presets */}
        <div className="flex flex-col gap-1">
          <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
            <Calendar size={9} /> Period
          </label>
          <div className="flex gap-0.5 neumorphic-inset rounded-xl p-0.5">
            {DATE_PRESETS.map(p => (
              <button
                key={p.key}
                onClick={() => setDatePreset(p.key)}
                className={`px-2 py-1.5 rounded-lg text-[10px] font-bold transition-all ${
                  datePreset === p.key
                    ? "bg-primary text-white shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >{p.label}</button>
            ))}
          </div>
        </div>

        {/* Result count badge */}
        {!isLoading && (
          <div className="ml-auto self-end pb-0.5">
            <span className="text-[10px] text-muted-foreground font-medium">
              {feed.length} transaction{feed.length !== 1 ? "s" : ""}
            </span>
          </div>
        )}
      </div>

      {/* ── Transaction list ─────────────────────────────────────── */}
      <div className="neumorphic p-4 flex flex-col gap-3 max-h-[640px] overflow-y-auto">
        {isLoading ? (
          Array(5).fill(0).map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-2xl" />)
        ) : feed.length > 0 ? (
          feed.map((tx: any) => {
            const isEarn = tx.type === "earn";
            const pts    = isEarn ? tx.pointsEarned : Math.abs(tx.pointsEarned ?? 0);
            const dt     = new Date(tx.createdAt);
            const timeStr = dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
            const dateStr = dt.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
            return (
              <div
                key={tx.id}
                className={`rounded-2xl p-3 border transition-colors ${
                  isEarn
                    ? "bg-green-50/60 border-green-200/60 dark:bg-green-950/20 dark:border-green-800/40"
                    : "bg-orange-50/60 border-orange-200/60 dark:bg-orange-950/20 dark:border-orange-800/40"
                }`}
              >
                {/* Row 1: badge + pts + time/date */}
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${isEarn ? "bg-green-500 text-white" : "bg-orange-500 text-white"}`}>
                      {isEarn ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                    </div>
                    <span className={`text-xs font-bold shrink-0 ${isEarn ? "text-green-700 dark:text-green-400" : "text-orange-700 dark:text-orange-400"}`}>
                      {isEarn ? "+" : "−"}{pts} pts
                    </span>
                    {isEarn && tx.fuelType && (
                      <span className="inline-flex items-center gap-1 text-[11px] bg-background/70 border border-border/50 rounded-full px-2 py-px text-muted-foreground shrink-0">
                        <Fuel size={9} />{tx.fuelType}
                      </span>
                    )}
                    {!isEarn && (
                      <span className="inline-flex items-center gap-1 text-[11px] bg-background/70 border border-border/50 rounded-full px-2 py-px text-muted-foreground shrink-0">
                        Redeemed
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col items-end shrink-0">
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                      <Clock size={9} />{timeStr}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                      <Calendar size={9} />{dateStr}
                    </span>
                  </div>
                </div>
                {/* Row 2: customer name + phone */}
                <div className="flex items-center gap-1.5 mb-1.5">
                  <User size={11} className="text-muted-foreground shrink-0" />
                  <span className="text-xs font-semibold text-foreground truncate">{tx.customerName || "—"}</span>
                  {tx.customerPhone && (
                    <span className="text-[11px] text-muted-foreground shrink-0">· {tx.customerPhone}</span>
                  )}
                </div>
                {/* Row 3: staff + station + balance */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {tx.staffName && (
                    <span className="text-[11px] text-muted-foreground">
                      Staff: <span className="font-medium text-foreground">{tx.staffName}</span>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                    <MapPin size={9} />
                    <span className="font-medium text-foreground">{tx.stationName || `Station ${tx.stationId}`}</span>
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Bal: <span className="font-medium text-foreground">{tx.balanceAfter} pts</span>
                  </span>
                </div>
              </div>
            );
          })
        ) : (
          <div className="py-8 text-center text-muted-foreground flex flex-col items-center">
            <AlertTriangle className="w-8 h-8 mb-2 opacity-50" />
            <p className="text-sm font-medium">No transactions found</p>
            <p className="text-xs mt-1 opacity-70">Try a different station or date range</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function Dashboard() {
  const [, setLocation] = useLocation();
  const { isAuthenticated } = useAuth();

  useEffect(() => {
    if (!isAuthenticated) setLocation("/login");
  }, [isAuthenticated, setLocation]);

  const { data: dashboard, isLoading: loadingDashboard } = useGetAdminDashboard({
    query: { queryKey: getGetAdminDashboardQueryKey(), enabled: isAuthenticated }
  });

  const { data: stationsSummary, isLoading: loadingStations } = useGetStationsSummary({
    query: { queryKey: getGetStationsSummaryQueryKey(), enabled: isAuthenticated }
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
              <KpiCard title="Total Stations"       value={dashboard.totalStations}           icon={Store}    color="text-blue-500" />
              <KpiCard title="Active Customers"      value={dashboard.totalCustomers}           icon={Users}    color="text-green-500" />
              <KpiCard title="Transactions Today"    value={dashboard.totalTransactionsToday}   icon={Activity} color="text-primary" />
              <KpiCard title="Points Issued"         value={dashboard.totalPointsIssued}        icon={Droplets} color="text-orange-500" />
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
                <div
                  key={station.stationId}
                  className="neumorphic p-6 flex flex-col cursor-pointer hover:-translate-y-1 transition-transform"
                  onClick={() => setLocation(`/stations/${station.stationId}`)}
                >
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
          <div>
            <LiveFeed />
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
      <Icon className={`absolute -right-4 -bottom-4 w-24 h-24 opacity-5 ${color}`} />
    </div>
  );
}
