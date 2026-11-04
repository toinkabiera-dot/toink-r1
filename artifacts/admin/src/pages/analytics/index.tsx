//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useMemo, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Layout } from "@/components/layout";
import { TradingPerformanceChart } from "@/components/TradingPerformanceChart";
import { useGetAdminAnalytics } from "@workspace/api-client-react";
import { scopeStations, isStationScoped } from "@/lib/station-scope";
import { getAdminToken } from "@/lib/auth";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import * as XLSX from "xlsx";
import { Droplets, Coins, ArrowDownCircle, UserPlus, ChevronDown, Check, ChevronLeft, ChevronRight, CalendarDays, FileDown } from "lucide-react";
import { formatDate, philippinesToday, resolvePeriod, shiftDate, type PeriodFilter } from "./periods";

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
function phDateLabel(date: string): string {
  return new Date(`${date}T12:00:00+08:00`).toLocaleDateString("en-PH", {
    timeZone: "Asia/Manila", weekday: "short", month: "short", day: "numeric", year: "numeric",
  });
}
interface MonthlyPointsDay {
  date: string;
  premium: number;
  unleaded: number;
  diesel: number;
  total: number;
}
interface MonthlyPointsResponse {
  month: string;
  stationList: { id: number; name: string }[];
  days: MonthlyPointsDay[];
}
interface MonthlyDayTransaction {
  id: number;
  type: "earn" | "redeem";
  fuelType: string | null;
  amount: number | null;
  pointsEarned: number;
  createdAt: string;
  voidedAt: string | null;
  stationId: number;
  stationName: string | null;
  customerName: string | null;
  customerPhone: string | null;
  staffName: string | null;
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
  const today = philippinesToday();
  const [calendarMonth, setCalendarMonth] = useState(today.slice(0, 7));
  const [calendarStationId, setCalendarStationId] = useState<number | undefined>(undefined);
  const [historyDate, setHistoryDate] = useState<string | null>(null);
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("today");
  const [periodOffset, setPeriodOffset] = useState(0);
  const [customMonth, setCustomMonth] = useState(today.slice(0, 7));
  const [customFrom, setCustomFrom] = useState(today);
  const [customTo, setCustomTo] = useState(today);
  const [hiddenSeries, setHiddenSeries] = useState<Record<string, boolean>>({ newCustomers: true });

  const { from, to, granularity } = useMemo(() => resolvePeriod({
    periodFilter,
    periodOffset,
    customMonth,
    customFrom,
    customTo,
  }), [periodFilter, periodOffset, customMonth, customFrom, customTo]);

  const queryParams = useMemo(() => ({
    ...(selectedStationId !== undefined ? { stationId: selectedStationId } : {}),
    from, to, granularity,
  }), [selectedStationId, from, to, granularity]);

  const { data, isLoading } = useGetAdminAnalytics(queryParams, {
    query: {
      queryKey: ["admin-analytics", queryParams],
      refetchInterval: 2_000,
      refetchOnWindowFocus: true,
      staleTime: 0,
    },
  });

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
  const calendarStationFilter = calendarStationId ?? (isStationScoped() ? selectedStationId : undefined);
  const calendarQuery = useQuery<MonthlyPointsResponse>({
    queryKey: ["admin-monthly-points", calendarMonth, calendarStationFilter],
    queryFn: async () => {
      const params = new URLSearchParams({ month: calendarMonth });
      if (calendarStationFilter !== undefined) params.set("stationId", String(calendarStationFilter));
      const token = getAdminToken();
      const response = await fetch(`/api/admin/analytics/monthly-points?${params}`, {
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`Could not load monthly points (${response.status})`);
      return response.json();
    },
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  });
  const historyQuery = useQuery<{ rows: MonthlyDayTransaction[] }>({
    queryKey: ["admin-monthly-points-day", historyDate, calendarStationFilter],
    enabled: historyDate !== null,
    queryFn: async () => {
      const params = new URLSearchParams({ date: historyDate! });
      if (calendarStationFilter !== undefined) params.set("stationId", String(calendarStationFilter));
      const token = getAdminToken();
      const response = await fetch(`/api/admin/analytics/monthly-points/day?${params}`, {
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`Could not load daily history (${response.status})`);
      return response.json();
    },
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
  const calendarRows = useMemo(() => {
    const [year, month] = calendarMonth.split("-").map(Number);
    const byDate = new Map((calendarQuery.data?.days ?? []).map(day => [day.date, day]));
    const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return Array.from({ length: count }, (_, index) => {
      const date = `${calendarMonth}-${String(index + 1).padStart(2, "0")}`;
      return byDate.get(date) ?? { date, premium: 0, unleaded: 0, diesel: 0, total: 0 };
    });
  }, [calendarMonth, calendarQuery.data]);
  const activeEarnedTotal = (historyQuery.data?.rows ?? []).reduce(
    (sum, row) => sum + (!row.voidedAt && row.type === "earn" ? Math.max(0, Number(row.pointsEarned) || 0) : 0),
    0,
  );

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
      label: "Net Points Issued",
      value: fmtPts(summary?.totalPointsIssued ?? 0),
      sub: "Earned − all redeemed ± admin adjustments",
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
      sub: "All-time total · period filter not applied",
      icon: UserPlus,
      color: "#3B82F6",
    },
  ];

  const PRESETS: { key: PeriodFilter; label: string }[] = [
    { key: "today", label: "Today" },
    { key: "yesterday", label: "Yesterday" },
    { key: "weekly", label: "Weekly" },
    { key: "monthly", label: "Monthly" },
    { key: "customMonth", label: "Custom Month" },
    { key: "customRange", label: "Custom Date Range" },
  ];

  const periodLabel = from === to ? formatDate(to) : `${formatDate(from)} – ${formatDate(to)}`;
  const cutoffLabel = `${formatDate(shiftDate(from, -1))}, 1:00 PM – ${formatDate(to)}, 1:00 PM`;

  const selectPeriodFilter = (next: PeriodFilter) => {
    setPeriodFilter(next);
    setPeriodOffset(0);
  };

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
                  onClick={() => selectPeriodFilter(p.key)}
                  className={`px-1.5 py-1 sm:px-3 sm:py-2 rounded-lg sm:rounded-xl text-[10px] sm:text-xs font-bold transition-all ${
                    periodFilter === p.key
                      ? "bg-primary text-white shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >{p.label}</button>
              ))}
            </div>
          </div>

          {periodFilter === "customMonth" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Month</label>
              <input
                type="month"
                value={customMonth}
                onChange={event => { setCustomMonth(event.target.value); setPeriodOffset(0); }}
                className="h-11 px-3 rounded-2xl neumorphic-inset border-none bg-background text-sm font-semibold text-foreground"
              />
            </div>
          )}

          {/* Custom date range */}
          {periodFilter === "customRange" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Date Range</label>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={customFrom}
                  onChange={e => { setCustomFrom(e.target.value); setPeriodOffset(0); }}
                  className="h-11 px-3 rounded-2xl neumorphic-inset border-none bg-background text-sm font-semibold text-foreground"
                />
                <span className="text-muted-foreground text-sm font-bold">→</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={e => { setCustomTo(e.target.value); setPeriodOffset(0); }}
                  className="h-11 px-3 rounded-2xl neumorphic-inset border-none bg-background text-sm font-semibold text-foreground"
                />
              </div>
            </div>
          )}

          <div className="ml-auto flex flex-col gap-1.5">
            <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Browse Periods</label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPeriodOffset(offset => offset - 1)}
                className="h-11 w-11 neumorphic rounded-2xl flex items-center justify-center text-foreground hover:text-primary"
                aria-label="Previous period"
                title="Previous period"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <div className="min-w-[190px] text-center">
                <p className="text-sm font-black text-foreground">{periodLabel}</p>
                <p className="text-[10px] font-semibold text-muted-foreground">1 PM business-day cutoff</p>
              </div>
              <button
                type="button"
                onClick={() => setPeriodOffset(offset => Math.min(0, offset + 1))}
                disabled={periodOffset >= 0}
                className="h-11 w-11 neumorphic rounded-2xl flex items-center justify-center text-foreground hover:text-primary disabled:cursor-not-allowed disabled:opacity-35"
                aria-label="Next period"
                title="Next period"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </div>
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
                {periodLabel} · {cutoffLabel}
              </p>
            </div>
            {/* Legend toggles */}
            <div className="flex flex-wrap gap-2 justify-end">
              {[
                { key: "totalSales", label: "Liters Sold", color: "#06B6D4" },
                { key: "totalPointsIssued", label: "Net Points", color: "#10B981" },
                { key: "totalPointsRedeemed", label: "Pts Redeemed", color: "#F59E0B" },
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
          ) : (
            <>
              <TradingPerformanceChart
                key={Object.entries(hiddenSeries).filter(([, isHidden]) => isHidden).map(([key]) => key).sort().join("|")}
                data={chartData}
                hiddenSeries={hiddenSeries}
                stationNames={Object.fromEntries(
                  (data?.stationSeries ?? []).map(st => [String(st.stationId), st.stationName]),
                )}
                stationColors={Object.fromEntries(
                  (data?.stationSeries ?? []).map((st, index) => [String(st.stationId), STATION_COLORS[index % STATION_COLORS.length]]),
                )}
              />
            </>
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
                      <p className="text-xs text-muted-foreground">{periodLabel}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="neumorphic-inset rounded-xl p-3">
                      <p className="text-xs text-muted-foreground font-semibold">Liters Sold</p>
                      <p className="text-base font-black" style={{ color }}>{fmtLiters(stSummary.totalSales)}</p>
                    </div>
                    <div className="neumorphic-inset rounded-xl p-3">
                      <p className="text-xs text-muted-foreground font-semibold">Net Points</p>
                      <p className="text-base font-black text-emerald-600">{fmtPts(stSummary.totalPointsIssued)}</p>
                    </div>
                    <div className="neumorphic-inset rounded-xl p-3">
                      <p className="text-xs text-muted-foreground font-semibold">Pts Redeemed</p>
                      <p className="text-base font-black text-amber-600">{fmtPts(stSummary.totalPointsRedeemed)}</p>
                    </div>
                    <div className="neumorphic-inset rounded-xl p-3">
                      <p className="text-xs text-muted-foreground font-semibold">New Customers (All Time)</p>
                      <p className="text-base font-black text-blue-600">{fmtCount(stSummary.newCustomers)}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── Monthly points calendar ───────────────────────────────────── */}
        <section className="neumorphic p-5 rounded-3xl">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <CalendarDays className="h-5 w-5 text-primary" />
                <h2 className="font-bold text-lg text-foreground">Monthly Points Calendar</h2>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Earned points grouped by Philippine calendar date. Voided transactions are excluded.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Station
                <select
                  value={calendarStationFilter ?? ""}
                  onChange={event => setCalendarStationId(event.target.value ? Number(event.target.value) : undefined)}
                  className="h-10 min-w-40 rounded-xl neumorphic-inset border-none bg-background px-3 text-sm font-semibold text-foreground"
                >
                  {!scoped && <option value="">All Stations</option>}
                  {stationList.map(station => <option key={station.id} value={station.id}>{station.name}</option>)}
                </select>
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="neumorphic flex h-10 w-10 items-center justify-center rounded-xl text-foreground hover:text-primary"
                  aria-label="Previous month"
                  onClick={() => {
                    const [year, month] = calendarMonth.split("-").map(Number);
                    const previous = new Date(Date.UTC(year, month - 2, 1));
                    setCalendarMonth(`${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, "0")}`);
                  }}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <label className="sr-only" htmlFor="monthly-points-month">Month and year</label>
                <input
                  id="monthly-points-month"
                  type="month"
                  value={calendarMonth}
                  onChange={event => event.target.value && setCalendarMonth(event.target.value)}
                  className="h-10 rounded-xl neumorphic-inset border-none bg-background px-3 text-sm font-semibold text-foreground"
                />
                <button
                  type="button"
                  disabled={calendarMonth >= today.slice(0, 7)}
                  className="neumorphic flex h-10 w-10 items-center justify-center rounded-xl text-foreground hover:text-primary disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label="Next month"
                  onClick={() => {
                    const [year, month] = calendarMonth.split("-").map(Number);
                    const next = new Date(Date.UTC(year, month, 1));
                    const nextMonth = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
                    if (nextMonth <= today.slice(0, 7)) setCalendarMonth(nextMonth);
                  }}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  const rows = calendarRows.map(day => ({
                    Date: phDateLabel(day.date),
                    "Premium Points Earned": day.premium,
                    "Unleaded Points Earned": day.unleaded,
                    "Diesel Points Earned": day.diesel,
                    "Daily Total Points": day.total,
                  }));
                  const worksheet = XLSX.utils.json_to_sheet(rows);
                  const workbook = XLSX.utils.book_new();
                  XLSX.utils.book_append_sheet(workbook, worksheet, "Monthly Points");
                  XLSX.writeFile(workbook, `r1-monthly-points-${calendarMonth}.xlsx`);
                }}
                className="neumorphic inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-foreground hover:text-primary"
              >
                <FileDown className="h-4 w-4" /> Export to Excel
              </button>
            </div>
          </div>

          <div className="mt-4 overflow-auto rounded-2xl border border-border/50">
            {calendarQuery.isLoading ? (
              <div className="p-8 text-center text-sm text-muted-foreground">Loading monthly totals…</div>
            ) : calendarQuery.isError ? (
              <div className="p-8 text-center text-sm text-destructive">Could not load monthly points. Please refresh and try again.</div>
            ) : (
              <table className="w-full min-w-[660px] text-left">
                <thead className="sticky top-0 z-10 bg-background">
                  <tr className="border-b border-border/60">
                    {["Date", "Premium Points Earned", "Unleaded Points Earned", "Diesel Points Earned", "Daily Total Points"].map(label => (
                      <th key={label} className="px-3 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {calendarRows.map(day => (
                    <tr key={day.date} className="border-b border-border/30 last:border-0 hover:bg-background/50">
                      <td className="whitespace-nowrap px-3 py-2.5 text-sm font-semibold text-foreground">{phDateLabel(day.date)}</td>
                      <td className="px-3 py-2.5 text-sm text-foreground">{fmtPts(day.premium)}</td>
                      <td className="px-3 py-2.5 text-sm text-foreground">{fmtPts(day.unleaded)}</td>
                      <td className="px-3 py-2.5 text-sm text-foreground">{fmtPts(day.diesel)}</td>
                      <td className="px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => setHistoryDate(day.date)}
                          className="rounded-lg px-2 py-1 font-mono text-sm font-black text-primary underline decoration-dotted underline-offset-4 hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          aria-label={`View transactions for ${phDateLabel(day.date)}, ${fmtPts(day.total)} points`}
                        >
                          {fmtPts(day.total)}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>

        <Dialog open={historyDate !== null} onOpenChange={open => { if (!open) setHistoryDate(null); }}>
          <DialogContent className="neumorphic max-h-[90vh] max-w-5xl overflow-hidden border-none p-0">
            <DialogHeader className="px-5 pt-5">
              <DialogTitle>Transactions — {historyDate ? phDateLabel(historyDate) : ""}</DialogTitle>
              <p className="text-sm text-muted-foreground">
                Voided transactions remain visible in grey and are excluded from the active earned-points total.
              </p>
            </DialogHeader>
            <div className="max-h-[65vh] overflow-auto px-5 pb-5">
              {historyQuery.isLoading ? (
                <p className="py-8 text-center text-sm text-muted-foreground">Loading transactions…</p>
              ) : historyQuery.isError ? (
                <p className="py-8 text-center text-sm text-destructive">Could not load this day’s transactions.</p>
              ) : !historyQuery.data?.rows.length ? (
                <p className="py-8 text-center text-sm text-muted-foreground">No transactions for this date.</p>
              ) : (
                <>
                  <div className="mb-3 rounded-xl neumorphic-inset p-3 text-sm font-bold text-foreground">
                    Active earned points: <span className="font-mono text-emerald-700">{fmtPts(activeEarnedTotal)}</span>
                  </div>
                  <table className="w-full min-w-[760px] text-left">
                    <thead className="sticky top-0 bg-background">
                      <tr className="border-b border-border/60">
                        {["Activity", "Customer", "Fuel", "Station", "Points", "Staff", "Time"].map(label => (
                          <th key={label} className="px-3 py-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">{label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {historyQuery.data.rows.map(transaction => {
                        const voided = Boolean(transaction.voidedAt);
                        const earned = transaction.type === "earn";
                        return (
                          <tr key={transaction.id} className={voided ? "border-b border-border/30 bg-muted/60 text-muted-foreground" : "border-b border-border/30"}>
                            <td className="whitespace-nowrap px-3 py-2.5 text-sm">
                              {voided ? "Voided" : earned ? "Earned" : "Redeemed"}
                            </td>
                            <td className="px-3 py-2.5 text-sm">
                              <div className="font-semibold">{transaction.customerName || "Customer"}</div>
                              {transaction.customerPhone && <div className="text-xs opacity-75">{transaction.customerPhone}</div>}
                            </td>
                            <td className="px-3 py-2.5 text-sm capitalize">{transaction.fuelType ?? "—"}</td>
                            <td className="px-3 py-2.5 text-sm">{transaction.stationName ?? `Station #${transaction.stationId}`}</td>
                            <td className={`whitespace-nowrap px-3 py-2.5 font-mono text-sm font-bold ${voided ? "text-muted-foreground line-through" : earned ? "text-emerald-700" : "text-amber-700"}`}>
                              {earned ? "+" : "−"}{Math.abs(Number(transaction.pointsEarned) || 0).toFixed(3)}
                            </td>
                            <td className="px-3 py-2.5 text-sm">{transaction.staffName ?? "—"}</td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-sm">
                              {new Date(transaction.createdAt).toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" })}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </>
              )}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
}
