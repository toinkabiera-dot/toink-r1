import { useState, useMemo, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "wouter";
import { Layout } from "@/components/layout";
import { useGetAdminAnalytics } from "@workspace/api-client-react";
import { scopeStations, isStationScoped } from "@/lib/station-scope";
import {
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { Droplets, Coins, ArrowDownCircle, UserPlus, ChevronDown, Check } from "lucide-react";

// ─── Color palette for stations ───────────────────────────────────────────────
const STATION_COLORS = [
  "#F53838", "#3B82F6", "#10B981", "#F59E0B",
  "#8B5CF6", "#EC4899", "#06B6D4", "#84CC16",
];

// ─── Formatters ───────────────────────────────────────────────────────────────
function fmtMoney(v: number): string {
  return `₱${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function fmtLiters(v: number): string {
  return v.toLocaleString(undefined, { maximumFractionDigits: 2 });
}
function fmtPts(v: number): string {
  return v.toLocaleString(undefined, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
}
function fmtCount(v: number): string {
  return Math.round(v).toLocaleString();
}
function fmtPeriod(isoStr: string, gran: string): string {
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return isoStr;
  if (gran === "year") return String(d.getUTCFullYear());
  if (gran === "month") return d.toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });
  if (gran === "week") return `W${Math.ceil(d.getUTCDate() / 7)} ${d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })}`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

// ─── Summary Card ─────────────────────────────────────────────────────────────
function SummaryCard({
  label, value, sub, icon: Icon, color, onClick,
}: {
  label: string; value: string; sub?: string;
  icon: React.ElementType; color: string; onClick?: () => void;
}) {
  return (
    <div
      className={`neumorphic p-5 flex items-center gap-4 ${onClick ? "cursor-pointer hover:shadow-lg transition-shadow" : ""}`}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } }) : undefined}
    >
      <div className={`w-12 h-12 rounded-2xl neumorphic-inset flex items-center justify-center shrink-0`} style={{ color }}>
        <Icon className="w-6 h-6" />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{label}</p>
        <p className="text-2xl font-black text-foreground leading-tight truncate">{value}</p>
        {sub && <p className="text-xs text-muted-foreground font-medium">{sub}</p>}
      </div>
    </div>
  );
}

// ─── Custom Tooltip ───────────────────────────────────────────────────────────
function CustomTooltip({ active, payload, label }: {
  active?: boolean; payload?: Array<{ name: string; value: number; color: string; dataKey: string }>; label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="neumorphic rounded-2xl p-3 text-xs bg-background shadow-xl min-w-[160px]">
      <p className="font-bold text-foreground mb-2 border-b border-border/40 pb-1">{label}</p>
      {payload.map((entry, i) => (
        <div key={i} className="flex items-center justify-between gap-3 py-0.5">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: entry.color }} />
            <span className="text-muted-foreground">{entry.name}</span>
          </span>
          <span className="font-bold text-foreground">
            {entry.dataKey === "totalSales" || entry.dataKey.endsWith("_sales")
              ? fmtLiters(entry.value)
              : entry.dataKey === "newCustomers" || entry.dataKey.endsWith("_customers")
              ? fmtCount(entry.value)
              : fmtPts(entry.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

// ─── Y-Axis tick formatter ────────────────────────────────────────────────────
function axisFmt(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
  return String(Math.round(v));
}

// ─── Preset helpers ───────────────────────────────────────────────────────────
function toLocalDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type Preset = "daily" | "weekly" | "monthly" | "yearly" | "custom";
function presetDates(p: Preset): { from: string; to: string; granularity: "day" | "week" | "month" | "year" } {
  const now = new Date();
  const today = toLocalDate(now);
  const sub = (days: number) => { const d = new Date(now); d.setDate(d.getDate() - days); return toLocalDate(d); };
  const subM = (months: number) => { const d = new Date(now); d.setMonth(d.getMonth() - months); return toLocalDate(d); };
  const subY = (years: number) => { const d = new Date(now); d.setFullYear(d.getFullYear() - years); return toLocalDate(d); };
  switch (p) {
    case "daily":   return { from: sub(29), to: today, granularity: "day" };
    case "weekly":  return { from: sub(83), to: today, granularity: "week" };
    case "monthly": return { from: subM(11), to: today, granularity: "month" };
    case "yearly":  return { from: subY(4), to: today, granularity: "year" };
    default:        return { from: sub(29), to: today, granularity: "day" };
  }
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function Analytics() {
  const [, setLocation] = useLocation();
  const [selectedStationId, setSelectedStationId] = useState<number | undefined>(undefined);
  const [stationDropOpen, setStationDropOpen] = useState(false);
  const stationTriggerRef = useRef<HTMLButtonElement>(null);
  const stationMenuRef = useRef<HTMLDivElement>(null);
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number; width: number }>({ top: 0, left: 0, width: 220 });

  const openStationDropdown = () => {
    if (stationTriggerRef.current) {
      const rect = stationTriggerRef.current.getBoundingClientRect();
      setDropdownPos({
        top: rect.bottom + window.scrollY + 6,
        left: rect.left + window.scrollX,
        width: Math.max(rect.width, 220),
      });
    }
    setStationDropOpen(o => !o);
  };

  useEffect(() => {
    if (!stationDropOpen) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      const insideTrigger = stationTriggerRef.current?.contains(target);
      const insideMenu = stationMenuRef.current?.contains(target);
      if (!insideTrigger && !insideMenu) setStationDropOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [stationDropOpen]);
  const [preset, setPreset] = useState<Preset>("daily");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [hiddenSeries, setHiddenSeries] = useState<Record<string, boolean>>({});

  const { from, to, granularity } = useMemo(() => {
    if (preset === "custom" && customFrom && customTo) {
      const diffDays = (new Date(customTo).getTime() - new Date(customFrom).getTime()) / 86_400_000;
      const g: "day" | "week" | "month" | "year" =
        diffDays <= 13 ? "day" : diffDays <= 90 ? "week" : diffDays <= 730 ? "month" : "year";
      return { from: customFrom, to: customTo, granularity: g };
    }
    return presetDates(preset);
  }, [preset, customFrom, customTo]);

  const queryParams = useMemo(() => ({
    ...(selectedStationId !== undefined ? { stationId: selectedStationId } : {}),
    from, to, granularity,
  }), [selectedStationId, from, to, granularity]);

  const { data, isLoading } = useGetAdminAnalytics(queryParams, {
    query: { queryKey: ["admin-analytics", queryParams], refetchOnWindowFocus: false },
  });

  const chartKey = `${selectedStationId}-${from}-${to}-${granularity}`;

  const chartData = useMemo(() => {
    if (!data?.series?.length) return [];
    const byPeriod = new Map<string, Record<string, number>>();
    data.series.forEach(pt => {
      byPeriod.set(pt.period, {
        totalSales: pt.totalSales,
        totalPointsIssued: pt.totalPointsIssued,
        totalPointsRedeemed: pt.totalPointsRedeemed,
        newCustomers: pt.newCustomers,
      });
    });
    if (!selectedStationId && data.stationSeries?.length) {
      data.stationSeries.forEach(st => {
        st.data.forEach(pt => {
          if (!byPeriod.has(pt.period)) byPeriod.set(pt.period, { totalSales: 0, totalPointsIssued: 0, totalPointsRedeemed: 0, newCustomers: 0 });
          const row = byPeriod.get(pt.period)!;
          row[`st_${st.stationId}_sales`] = pt.totalSales;
          row[`st_${st.stationId}_pts`] = pt.totalPointsIssued;
        });
      });
    }
    return [...byPeriod.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([period, vals]) => ({ period, label: fmtPeriod(period, granularity), ...vals }));
  }, [data, selectedStationId, granularity]);

  const stationList = scopeStations(data?.stationList ?? []);
  const selectedStation = stationList.find(s => s.id === selectedStationId);

  // Scoped sub-admins may not view the cross-station "All Stations" aggregate:
  // force selection onto one of their allowed stations.
  const scoped = isStationScoped();
  useEffect(() => {
    if (!scoped || stationList.length === 0) return;
    if (selectedStationId === undefined || !stationList.some(s => s.id === selectedStationId)) {
      setSelectedStationId(stationList[0].id);
    }
  }, [scoped, stationList, selectedStationId]);

  const toggleSeries = (key: string) => setHiddenSeries(h => ({ ...h, [key]: !h[key] }));

  const summary = data?.summary;
  const summaryCards = [
    {
      label: "Total Liters Sold",
      value: fmtLiters(summary?.totalSales ?? 0),
      sub: "Unleaded · Diesel · Premium equally",
      icon: Droplets,
      color: "#06B6D4",
    },
    {
      label: "Points Issued",
      value: fmtPts(summary?.totalPointsIssued ?? 0),
      sub: "Unleaded×1 · Diesel×1 · Premium×2",
      icon: Coins,
      color: "#10B981",
    },
    {
      label: "Points Redeemed",
      value: fmtPts(summary?.totalPointsRedeemed ?? 0),
      sub: "Mobile-web redemptions · click for details",
      icon: ArrowDownCircle,
      color: "#F59E0B",
      onClick: () => setLocation("/analytics/redemptions"),
    },
    {
      label: "New Customers",
      value: fmtCount(summary?.newCustomers ?? 0),
      sub: "Registered in period",
      icon: UserPlus,
      color: "#3B82F6",
    },
  ];

  const PRESETS: { key: Preset; label: string }[] = [
    { key: "daily", label: "Daily" },
    { key: "weekly", label: "Weekly" },
    { key: "monthly", label: "Monthly" },
    { key: "yearly", label: "Yearly" },
    { key: "custom", label: "Custom" },
  ];

  return (
    <Layout>
      <div className="flex flex-col gap-6">
        {/* Header */}
        <div>
          <h1 className="text-3xl font-bold text-foreground">Analytics</h1>
          <p className="text-muted-foreground mt-1">Sales & loyalty performance across all stations</p>
        </div>

        {/* ── Filters ──────────────────────────────────────────────────── */}
        <div className="neumorphic p-5 flex flex-wrap gap-4 items-end" style={{ transform: 'none' }}>
          {/* Station dropdown */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Station</label>
            <div className="relative">
              <button
                ref={stationTriggerRef}
                onClick={openStationDropdown}
                className={`flex items-center gap-2 h-11 px-4 rounded-2xl text-sm font-semibold min-w-[180px] justify-between transition-all ${
                  selectedStationId !== undefined
                    ? "bg-primary text-white shadow-md"
                    : "neumorphic text-foreground"
                }`}
              >
                <span>{selectedStation ? selectedStation.name : "All Stations"}</span>
                <ChevronDown className={`w-4 h-4 transition-transform ${stationDropOpen ? "rotate-180" : ""} ${selectedStationId !== undefined ? "text-white/70" : "text-muted-foreground"}`} />
              </button>

              {/* Portal dropdown — renders on document.body to escape all stacking contexts */}
              {stationDropOpen && createPortal(
                <div
                  ref={stationMenuRef}
                  style={{
                    position: "absolute",
                    top: dropdownPos.top,
                    left: dropdownPos.left,
                    minWidth: dropdownPos.width,
                    zIndex: 9999,
                  }}
                  className="bg-background border border-border/40 rounded-2xl shadow-2xl"
                >
                  <div className="max-h-72 overflow-y-auto py-1.5 rounded-2xl">
                    {!scoped && (
                      <button
                        onClick={() => { setSelectedStationId(undefined); setStationDropOpen(false); }}
                        className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 mx-1.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                          selectedStationId === undefined
                            ? "bg-primary text-white"
                            : "text-foreground hover:bg-muted"
                        }`}
                        style={{ width: "calc(100% - 12px)" }}
                      >
                        <span>All Stations</span>
                        {selectedStationId === undefined && <Check className="w-4 h-4 shrink-0" />}
                      </button>
                    )}

                    {!scoped && stationList.length > 0 && (
                      <div className="my-1.5 mx-4 border-t border-border/40" />
                    )}

                    {stationList.length > 0
                      ? stationList.map(st => (
                          <button
                            key={st.id}
                            onClick={() => { setSelectedStationId(st.id); setStationDropOpen(false); }}
                            className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 mx-1.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                              selectedStationId === st.id
                                ? "bg-primary text-white"
                                : "text-foreground hover:bg-muted"
                            }`}
                            style={{ width: "calc(100% - 12px)" }}
                          >
                            <span>{st.name}</span>
                            {selectedStationId === st.id && <Check className="w-4 h-4 shrink-0" />}
                          </button>
                        ))
                      : (
                          <p className="px-5 py-3 text-sm text-muted-foreground italic">No stations found</p>
                        )
                    }
                  </div>
                </div>,
                document.body
              )}
            </div>
          </div>

          {/* Time presets */}
          <div className="flex flex-col gap-1 sm:gap-1.5">
            <label className="text-[10px] sm:text-xs font-bold text-muted-foreground uppercase tracking-wider">Period</label>
            <div className="flex gap-0.5 sm:gap-1 neumorphic-inset rounded-xl sm:rounded-2xl p-0.5 sm:p-1">
              {PRESETS.map(p => (
                <button
                  key={p.key}
                  onClick={() => setPreset(p.key)}
                  className={`px-1.5 py-1 sm:px-3 sm:py-2 rounded-lg sm:rounded-xl text-[10px] sm:text-xs font-bold transition-all ${
                    preset === p.key
                      ? "bg-primary text-white shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >{p.label}</button>
              ))}
            </div>
          </div>

          {/* Custom date range */}
          {preset === "custom" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Date Range</label>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={customFrom}
                  onChange={e => setCustomFrom(e.target.value)}
                  className="h-11 px-3 rounded-2xl neumorphic-inset border-none bg-background text-sm font-semibold text-foreground"
                />
                <span className="text-muted-foreground text-sm font-bold">→</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={e => setCustomTo(e.target.value)}
                  className="h-11 px-3 rounded-2xl neumorphic-inset border-none bg-background text-sm font-semibold text-foreground"
                />
              </div>
            </div>
          )}
        </div>

        {/* ── Summary Cards ─────────────────────────────────────────────── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {summaryCards.map(card => (
            <SummaryCard key={card.label} {...card} />
          ))}
        </div>

        {/* ── Main Chart ────────────────────────────────────────────────── */}
        <div className="neumorphic p-6 rounded-3xl">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="font-bold text-xl text-foreground">Performance Over Time</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {granularity.charAt(0).toUpperCase() + granularity.slice(1)}ly granularity · {from} to {to}
              </p>
            </div>
            {/* Legend toggles */}
            <div className="flex flex-wrap gap-2 justify-end">
              {[
                { key: "totalSales", label: "Liters Sold", color: "#06B6D4" },
                { key: "totalPointsIssued", label: "Pts Issued", color: "#10B981" },
                { key: "totalPointsRedeemed", label: "Pts Redeemed", color: "#F59E0B" },
                { key: "newCustomers", label: "New Cust.", color: "#3B82F6" },
              ].map(s => (
                <button
                  key={s.key}
                  onClick={() => toggleSeries(s.key)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                    hiddenSeries[s.key] ? "opacity-40" : "opacity-100"
                  }`}
                >
                  <span className="w-3 h-3 rounded-sm" style={{ background: s.color }} />
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {isLoading ? (
            <div className="h-80 flex items-center justify-center">
              <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : chartData.length === 0 ? (
            <div className="h-80 flex flex-col items-center justify-center text-muted-foreground">
              <Droplets className="w-12 h-12 mb-3 opacity-20" />
              <p className="font-semibold">No data for this period</p>
              <p className="text-xs mt-1">Try adjusting the filters</p>
            </div>
          ) : (
            <ResponsiveContainer key={chartKey} width="100%" height={380}>
              <ComposedChart data={chartData} margin={{ top: 24, right: 32, left: 8, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.06)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fontWeight: 600, fill: "#9CA3AF" }}
                  axisLine={false}
                  tickLine={false}
                  interval="preserveStartEnd"
                />
                <YAxis
                  yAxisId="money"
                  orientation="left"
                  tickFormatter={axisFmt}
                  tick={{ fontSize: 10, fill: "#06B6D4" }}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                />
                <YAxis
                  yAxisId="pts"
                  orientation="right"
                  tickFormatter={axisFmt}
                  tick={{ fontSize: 10, fill: "#9CA3AF" }}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                />
                <YAxis
                  yAxisId="cust"
                  orientation="right"
                  tickFormatter={axisFmt}
                  tick={{ fontSize: 10, fill: "#3B82F6" }}
                  axisLine={false}
                  tickLine={false}
                  hide
                />
                <Tooltip content={<CustomTooltip />} />

                {/* Grand total lines */}
                {!hiddenSeries["totalSales"] && (
                  <Line
                    yAxisId="money"
                    type="monotone"
                    dataKey="totalSales"
                    name="Total Liters"
                    stroke="#06B6D4"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: "#06B6D4", strokeWidth: 2, stroke: "#fff" }}
                    activeDot={{ r: 6 }}
                    animationDuration={800}
                    animationEasing="ease-in-out"
                  />
                )}
                {!hiddenSeries["totalPointsIssued"] && (
                  <Line
                    yAxisId="pts"
                    type="monotone"
                    dataKey="totalPointsIssued"
                    name="Points Issued"
                    stroke="#10B981"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: "#10B981", strokeWidth: 2, stroke: "#fff" }}
                    activeDot={{ r: 6 }}
                    animationDuration={800}
                    animationEasing="ease-in-out"
                  />
                )}

                {/* Lines */}
                {!hiddenSeries["totalPointsRedeemed"] && (
                  <Line
                    yAxisId="pts"
                    type="monotone"
                    dataKey="totalPointsRedeemed"
                    name="Points Redeemed"
                    stroke="#F59E0B"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: "#F59E0B", strokeWidth: 2, stroke: "#fff" }}
                    activeDot={{ r: 6 }}
                    animationDuration={800}
                    animationEasing="ease-in-out"
                  />
                )}
                {!hiddenSeries["newCustomers"] && (
                  <Line
                    yAxisId="cust"
                    type="monotone"
                    dataKey="newCustomers"
                    name="New Customers"
                    stroke="#3B82F6"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: "#3B82F6", strokeWidth: 2, stroke: "#fff" }}
                    activeDot={{ r: 6 }}
                    animationDuration={800}
                    animationEasing="ease-in-out"
                    strokeDasharray="5 3"
                  />
                )}

                {/* Per-station overlay lines (All Stations mode only) */}
                {!selectedStationId &&
                  (data?.stationSeries ?? []).map((st, idx) => (
                    <Line
                      key={`st-${st.stationId}`}
                      yAxisId="money"
                      type="monotone"
                      dataKey={`st_${st.stationId}_sales`}
                      name={st.stationName}
                      stroke={STATION_COLORS[idx % STATION_COLORS.length]}
                      strokeWidth={1.5}
                      dot={false}
                      activeDot={{ r: 4 }}
                      animationDuration={700}
                      animationEasing="ease-in-out"
                      opacity={0.7}
                      hide={hiddenSeries[`st_${st.stationId}_sales`]}
                    />
                  ))}
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* ── Per-station breakdown (All Stations mode) ─────────────────── */}
        {!selectedStationId && (data?.stationSeries ?? []).length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {(data?.stationSeries ?? []).map((st, idx) => {
              const color = STATION_COLORS[idx % STATION_COLORS.length];
              const stSummary = st.data.reduce(
                (acc, pt) => ({
                  totalSales: acc.totalSales + pt.totalSales,
                  totalPointsIssued: acc.totalPointsIssued + pt.totalPointsIssued,
                  totalPointsRedeemed: acc.totalPointsRedeemed + pt.totalPointsRedeemed,
                  newCustomers: acc.newCustomers + pt.newCustomers,
                }),
                { totalSales: 0, totalPointsIssued: 0, totalPointsRedeemed: 0, newCustomers: 0 }
              );
              return (
                <div key={st.stationId} className="neumorphic p-5 rounded-3xl">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-3 h-10 rounded-full" style={{ background: color }} />
                    <div>
                      <p className="font-bold text-sm text-foreground leading-tight">{st.stationName}</p>
                      <p className="text-xs text-muted-foreground">{st.data.length} periods with data</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="neumorphic-inset rounded-xl p-3">
                      <p className="text-xs text-muted-foreground font-semibold">Liters Sold</p>
                      <p className="text-base font-black" style={{ color }}>{fmtLiters(stSummary.totalSales)}</p>
                    </div>
                    <div className="neumorphic-inset rounded-xl p-3">
                      <p className="text-xs text-muted-foreground font-semibold">Pts Issued</p>
                      <p className="text-base font-black text-emerald-600">{fmtPts(stSummary.totalPointsIssued)}</p>
                    </div>
                    <div className="neumorphic-inset rounded-xl p-3">
                      <p className="text-xs text-muted-foreground font-semibold">Pts Redeemed</p>
                      <p className="text-base font-black text-amber-600">{fmtPts(stSummary.totalPointsRedeemed)}</p>
                    </div>
                    <div className="neumorphic-inset rounded-xl p-3">
                      <p className="text-xs text-muted-foreground font-semibold">New Customers</p>
                      <p className="text-base font-black text-blue-600">{fmtCount(stSummary.newCustomers)}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Layout>
  );
}
