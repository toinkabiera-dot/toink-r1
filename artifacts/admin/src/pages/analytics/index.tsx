//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useMemo, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Layout } from "@/components/layout";
import { TradingPerformanceChart } from "@/components/TradingPerformanceChart";
import { getAdminAccessToken } from "@/lib/auth";
import {
  getListAdminTransactionsQueryKey,
  useGetAdminAnalytics,
  useGetAdminFuelPointsCalendar,
  useListAdminTransactions,
} from "@workspace/api-client-react";
import type { ListAdminTransactionsParams } from "@workspace/api-client-react";
import { useLocation } from "wouter";
import { scopeStations, isStationScoped } from "@/lib/station-scope";
import { formatPoints } from "@/lib/points";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import * as XLSX from "xlsx";
import { Droplets, Coins, ArrowDownCircle, UserPlus, ChevronDown, Check, ChevronLeft, ChevronRight, CalendarDays, FileSpreadsheet, Menu } from "lucide-react";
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
  return formatPoints(v);
}
function fmtCount(v: number): string {
  return Math.round(v).toLocaleString();
}
function philippinesCalendarMonth(): string {
  const shifted = new Date(Date.now() + 8 * 3_600_000);
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
}
function formatCalendarMonth(value: string): string {
  const [year, month] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
function shiftCalendarMonth(value: string, offset: number): string {
  const [year, month] = value.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1 + offset, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
}
function calendarMonthBounds(value: string): { from: string; to: string } {
  const [year, month] = value.split("-").map(Number);
  return {
    from: new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10),
    to: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10),
  };
}
function formatCalendarDate(value: string): string {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-PH", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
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
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!onClick || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    onClick();
  };
  return (
    <div
      className={`neumorphic h-[132px] w-full p-5 flex items-center gap-4 ${onClick ? "cursor-pointer hover:shadow-lg transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" : ""}`}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onKeyDown}
    >
      <div className="w-12 h-12 rounded-2xl neumorphic-inset flex items-center justify-center shrink-0" style={{ color }}>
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
  const [chartMonth, setChartMonth] = useState(philippinesCalendarMonth);
  const [pointsPriceEdits, setPointsPriceEdits] = useState<Record<number, string>>({});
  const [savingPointsPrice, setSavingPointsPrice] = useState<number | null>(null);
  const [pointsPriceFeedback, setPointsPriceFeedback] = useState<{ stationId: number; message: string; error?: boolean } | null>(null);
  const [stationDropOpen, setStationDropOpen] = useState(false);
  const [periodMenuOpen, setPeriodMenuOpen] = useState(false);
  const stationTriggerRef = useRef<HTMLButtonElement>(null);
  const stationMenuRef = useRef<HTMLDivElement>(null);
  const periodMenuRef = useRef<HTMLDivElement>(null);
  const periodTriggerRef = useRef<HTMLButtonElement>(null);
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

  useEffect(() => {
    if (!periodMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !periodMenuRef.current?.contains(event.target)) {
        setPeriodMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPeriodMenuOpen(false);
        periodTriggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [periodMenuOpen]);
  const today = philippinesToday();
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("today");
  const [periodOffset, setPeriodOffset] = useState(0);
  const [customMonth, setCustomMonth] = useState(today.slice(0, 7));
  const [customFrom, setCustomFrom] = useState(today);
  const [customTo, setCustomTo] = useState(today);
  const [calendarStationId, setCalendarStationId] = useState("all");
  const [calendarMonth, setCalendarMonth] = useState(philippinesCalendarMonth);
  const [selectedCalendarDay, setSelectedCalendarDay] = useState<string | null>(null);
  const [historyStationId, setHistoryStationId] = useState("all");
  const [historyPage, setHistoryPage] = useState(0);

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
  const chartMonthRange = useMemo(() => calendarMonthBounds(chartMonth), [chartMonth]);
  const {
    data: allStationsMonthData,
    isLoading: isChartLoading,
    error: chartError,
  } = useGetAdminAnalytics({
    ...chartMonthRange,
    granularity: "day",
  }, {
    query: {
      queryKey: ["admin-analytics-all-stations-month-chart", chartMonth],
      refetchInterval: 20_000,
      refetchOnWindowFocus: true,
      staleTime: 0,
    },
  });

  async function savePointsPrice(stationId: number, currentPrice: number) {
    const pointsPrice = Number(pointsPriceEdits[stationId] ?? currentPrice);
    if (!Number.isFinite(pointsPrice) || pointsPrice < 0) {
      setPointsPriceFeedback({ stationId, message: "Enter a valid price of 0 or more.", error: true });
      return;
    }

    setSavingPointsPrice(stationId);
    setPointsPriceFeedback(null);
    try {
      const token = await getAdminAccessToken();
      if (!token) throw new Error("Your admin session expired. Please sign in again.");
      const response = await fetch(`/api/admin/stations/${stationId}/points-price`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ pointsPrice }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not save points price.");
      setPointsPriceEdits(previous => ({ ...previous, [stationId]: String(result.pointsPrice) }));
      setPointsPriceFeedback({ stationId, message: "Saved" });
    } catch (error) {
      setPointsPriceFeedback({
        stationId,
        message: error instanceof Error ? error.message : "Could not save points price.",
        error: true,
      });
    } finally {
      setSavingPointsPrice(null);
    }
  }

  const chartData = useMemo(() => {
    return (allStationsMonthData?.series ?? []).map(point => ({
      period: point.period,
      label: fmtPeriod(point.period, "day"),
      totalPointsGiven: point.totalPointsGiven,
    }));
  }, [allStationsMonthData]);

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

  useEffect(() => {
    if (!scoped || stationList.length === 0) return;
    if (
      calendarStationId === "all" ||
      !stationList.some(station => String(station.id) === calendarStationId)
    ) {
      setCalendarStationId(String(stationList[0].id));
    }
  }, [scoped, stationList, calendarStationId]);

  const calendarQueryParams = useMemo(() => ({
    month: calendarMonth,
    ...(calendarStationId !== "all" ? { stationId: Number(calendarStationId) } : {}),
  }), [calendarMonth, calendarStationId]);
  const {
    data: calendarData,
    isLoading: isCalendarLoading,
    isError: isCalendarError,
    refetch: refetchCalendar,
  } = useGetAdminFuelPointsCalendar(calendarQueryParams, {
    query: {
      queryKey: ["admin-fuel-points-calendar", calendarQueryParams],
      enabled: !scoped || stationList.length > 0,
      refetchInterval: 5_000,
      refetchOnWindowFocus: true,
      staleTime: 0,
    },
  });
  const dailyHistoryParams = useMemo<ListAdminTransactionsParams | undefined>(() => {
    if (!selectedCalendarDay) return undefined;
    return {
      calendarDate: selectedCalendarDay,
      ...(historyStationId !== "all" ? { stationId: Number(historyStationId) } : {}),
      limit: 25,
      offset: historyPage * 25,
    };
  }, [selectedCalendarDay, historyStationId, historyPage]);
  const {
    data: dailyHistoryData,
    isLoading: isDailyHistoryLoading,
    isError: isDailyHistoryError,
    refetch: refetchDailyHistory,
  } = useListAdminTransactions(dailyHistoryParams, {
    query: {
      queryKey: getListAdminTransactionsQueryKey(dailyHistoryParams),
      enabled: dailyHistoryParams !== undefined,
    },
  });
  const dailyPointsCalendarParams = useMemo(() => {
    return {
      month: selectedCalendarDay?.slice(0, 7) ?? calendarMonth,
      ...(selectedCalendarDay && historyStationId !== "all"
        ? { stationId: Number(historyStationId) }
        : {}),
    };
  }, [selectedCalendarDay, calendarMonth, historyStationId]);
  const {
    data: dailyPointsCalendar,
    isLoading: isDailyPointsLoading,
    isError: isDailyPointsError,
  } =
    useGetAdminFuelPointsCalendar(dailyPointsCalendarParams, {
      query: {
        queryKey: ["admin-calendar-day-points", dailyPointsCalendarParams],
        enabled: selectedCalendarDay !== null,
        refetchInterval: 5_000,
        refetchOnWindowFocus: true,
      },
    });
  const selectedDayPointsGiven = selectedCalendarDay
    ? dailyPointsCalendar?.days.find(day => day.date === selectedCalendarDay)?.dailyTotalPoints
    : undefined;

  const exportCalendarToExcel = () => {
    if (!calendarData) return;

    const stationName = calendarStationId === "all"
      ? "All Stations"
      : stationList.find(station => String(station.id) === calendarStationId)?.name
        ?? `Station ${calendarStationId}`;
    const exportTitle = `${stationName} ${formatCalendarMonth(calendarMonth)}`;
    const exportRows = [
      [exportTitle],
      [
        "Date",
        "Premium Points Earned",
        "Unleaded Points Earned",
        "Diesel Points Earned",
        "Points Redeemed",
        "Daily Total Points",
      ],
      ...calendarData.days.map(day => [
        new Date(`${day.date}T00:00:00.000Z`),
        day.premiumPointsEarned,
        day.unleadedPointsEarned,
        day.dieselPointsEarned,
        day.pointsRedeemed,
        day.dailyTotalPoints,
      ]),
      [
        "Monthly Total",
        calendarData.monthlyTotals.premiumPointsEarned,
        calendarData.monthlyTotals.unleadedPointsEarned,
        calendarData.monthlyTotals.dieselPointsEarned,
        calendarData.monthlyTotals.pointsRedeemed,
        calendarData.monthlyTotals.monthlyTotalPoints,
      ],
    ];

    const worksheet = XLSX.utils.aoa_to_sheet(exportRows);
    worksheet["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 5 } }];
    worksheet["!cols"] = [
      { wch: 25 },
      { wch: 24 },
      { wch: 25 },
      { wch: 23 },
      { wch: 19 },
      { wch: 22 },
    ];
    const totalRowIndex = calendarData.days.length + 2;
    for (let rowIndex = 2; rowIndex <= totalRowIndex; rowIndex += 1) {
      for (let columnIndex = 1; columnIndex <= 5; columnIndex += 1) {
        const cell = worksheet[XLSX.utils.encode_cell({ r: rowIndex, c: columnIndex })];
        if (cell) cell.z = "0.000";
      }
    }
    for (let rowIndex = 2; rowIndex < totalRowIndex; rowIndex += 1) {
      const dateCell = worksheet[XLSX.utils.encode_cell({ r: rowIndex, c: 0 })];
      if (dateCell) dateCell.z = "ddd, mmm d, yyyy";
    }

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Calendar");
    const safeTitle = exportTitle.replace(/[\\/:*?"<>|]/g, "-").trim();
    XLSX.writeFile(workbook, `${safeTitle}.xlsx`);
  };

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
      label: "Points Earned",
      value: fmtPts(summary?.totalPointsEarned ?? 0),
      sub: "Total earned · redemptions not deducted",
      icon: Coins,
      color: "#10B981",
    },
    {
      label: "Points Redeemed",
      value: fmtPts(summary?.totalPointsRedeemed ?? 0),
      sub: "Mobile-web redemptions · selected period",
      icon: ArrowDownCircle,
      color: "#F59E0B",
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
    setPeriodMenuOpen(false);
    periodTriggerRef.current?.focus();
  };

  return (
    <Layout>
      <div className="flex flex-col gap-6">
        {/* Header */}
        <div>
          <h1 className="font-bold text-foreground text-[24px]">Analytics</h1>
          <p className="text-muted-foreground mt-1 text-[12px]">Sales & loyalty performance across all stations</p>
        </div>

        {/* ── Filters ──────────────────────────────────────────────────── */}
        <div className={`neumorphic p-5 flex flex-wrap gap-4 items-end ${periodMenuOpen ? "analytics-period-filter--menu-open" : ""}`} style={{ transform: 'none' }}>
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
            <div className="relative" ref={periodMenuRef}>
              <button
                ref={periodTriggerRef}
                type="button"
                aria-label={`Analytics period: ${PRESETS.find(preset => preset.key === periodFilter)?.label ?? "Period"}`}
                aria-expanded={periodMenuOpen}
                aria-controls="analytics-period-options"
                onClick={() => setPeriodMenuOpen(open => !open)}
                className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-2xl neumorphic px-3 sm:px-4 text-sm font-semibold text-foreground transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                data-testid="analytics-period-menu-trigger"
              >
                <Menu className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="max-w-[170px] truncate">{PRESETS.find(preset => preset.key === periodFilter)?.label ?? "Period"}</span>
                <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${periodMenuOpen ? "rotate-180" : ""}`} aria-hidden="true" />
              </button>
              {periodMenuOpen && (
                <div
                  id="analytics-period-options"
                  role="group"
                  aria-label="Analytics period options"
                  className="neumorphic analytics-period-menu border-none p-1.5"
                >
                  <p className="px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Analytics period
                  </p>
                  {PRESETS.map(preset => (
                    <button
                      key={preset.key}
                      type="button"
                      aria-pressed={periodFilter === preset.key}
                      onClick={() => selectPeriodFilter(preset.key)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                        periodFilter === preset.key
                          ? "bg-primary/10 text-primary"
                          : "text-foreground hover:bg-muted"
                      }`}
                    >
                      <span className="truncate">{preset.label}</span>
                      {periodFilter === preset.key && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                    </button>
                  ))}
                </div>
              )}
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
            <SummaryCard
              key={card.label}
              {...card}
              onClick={card.label === "Points Redeemed" ? () => setLocation("/transactions?type=redeem") : undefined}
            />
          ))}
        </div>

        {/* ── Main Chart ────────────────────────────────────────────────── */}
        <div className="neumorphic rounded-2xl p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-lg text-foreground">All-Station Points Given</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Gross points credited · redemptions not deducted</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setChartMonth(month => shiftCalendarMonth(month, -1))}
                aria-label="Previous month"
                title="Previous month"
                className="grid h-9 w-9 place-items-center rounded-full border border-border/60 bg-background text-foreground shadow-sm transition hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[118px] text-center text-sm font-bold text-foreground">
                {formatCalendarMonth(chartMonth)}
              </span>
              <button
                type="button"
                onClick={() => setChartMonth(month => shiftCalendarMonth(month, 1))}
                disabled={chartMonth >= philippinesCalendarMonth()}
                aria-label="Next month"
                title="Next month"
                className="grid h-9 w-9 place-items-center rounded-full border border-border/60 bg-background text-foreground shadow-sm transition hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mb-2 flex items-center justify-between gap-3 text-[10px] text-muted-foreground">
            <span>Monthly cumulative total</span>
            <span>Click or tap the line for point totals</span>
          </div>

          {isChartLoading ? (
            <div className="flex h-56 items-center justify-center">
              <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : chartError ? (
            <div className="flex h-56 items-center justify-center text-sm text-destructive">
              Could not load points for this month. Try again shortly.
            </div>
          ) : (
            <TradingPerformanceChart data={chartData} month={chartMonth} />
          )}
        </div>

        {/* ── Per-station breakdown (All Stations mode) ─────────────────── */}
        {!selectedStationId && (data?.stationSeries ?? []).length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {(data?.stationSeries ?? []).map((st, idx) => {
              const color = STATION_COLORS[idx % STATION_COLORS.length];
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
                      <p className="text-xs text-muted-foreground font-semibold">Total Points Given · All Time</p>
                      <p className="font-black text-[12px]" style={{ color }}>{fmtPts(st.lifetimePointsIssued)}</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        Earlier Excel imports weren’t recorded
                      </p>
                    </div>
                    <div className="neumorphic-inset rounded-xl p-3">
                      <p className="text-xs text-muted-foreground font-semibold">Points price</p>
                      <div className="mt-1 flex items-center gap-2">
                        <input
                          aria-label={`Points price for ${st.stationName}`}
                          type="number"
                          min="0"
                          step="any"
                          value={pointsPriceEdits[st.stationId] ?? (st.pointsPrice === 0 ? "0.000" : String(st.pointsPrice))}
                          onChange={event => setPointsPriceEdits(previous => ({ ...previous, [st.stationId]: event.target.value }))}
                          onKeyDown={event => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              void savePointsPrice(st.stationId, st.pointsPrice);
                            }
                          }}
                          className="w-full min-w-0 bg-transparent text-base font-black text-emerald-600 outline-none"
                        />
                        <button
                          type="button"
                          disabled={savingPointsPrice === st.stationId}
                          onClick={() => void savePointsPrice(st.stationId, st.pointsPrice)}
                          className="shrink-0 rounded-md px-2 py-1 text-[10px] font-bold text-primary disabled:opacity-50"
                        >
                          {savingPointsPrice === st.stationId ? "Saving…" : "Save"}
                        </button>
                      </div>
                      {pointsPriceFeedback?.stationId === st.stationId && (
                        <p className={`mt-1 text-[10px] ${pointsPriceFeedback.error ? "text-red-600" : "text-muted-foreground"}`}>
                          {pointsPriceFeedback.message}
                        </p>
                      )}
                    </div>
                    <div className="neumorphic-inset rounded-xl p-3">
                      <p className="text-xs text-muted-foreground font-semibold">Pts Redeemed · All Time</p>
                      <p className="text-base font-black text-amber-600">{fmtPts(st.lifetimePointsRedeemed)}</p>
                    </div>
                    <div className="neumorphic-inset rounded-xl p-3">
                      <p className="text-xs text-muted-foreground font-semibold">Reward Pesos · All Time</p>
                      <p className="text-base font-black text-blue-600">
                        {fmtMoney((st.lifetimePointsIssued - st.lifetimePointsRedeemed) * st.pointsPrice)}
                      </p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        (Points given − redeemed) × points price
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── Monthly fuel-point calendar ───────────────────────────────── */}
        <section className="neumorphic p-5 sm:p-6 rounded-3xl" data-testid="section-monthly-points-calendar">
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl neumorphic-inset flex items-center justify-center text-primary shrink-0">
                  <CalendarDays className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-bold text-xl text-foreground">Monthly Points Calendar</h2>
                  <p className="text-xs text-muted-foreground mt-1">
                    Earned points and redemptions grouped by the transaction date in the Philippines calendar.
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="calendar-station" className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    Station
                  </label>
                  <select
                    id="calendar-station"
                    data-testid="select-calendar-station"
                    value={calendarStationId}
                    onChange={event => setCalendarStationId(event.target.value)}
                    className="h-11 min-w-[190px] px-3 rounded-2xl neumorphic-inset border-none bg-background text-sm font-semibold text-foreground"
                  >
                    {!scoped && <option value="all">All Stations</option>}
                    {stationList.map(station => (
                      <option key={station.id} value={String(station.id)}>{station.name}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="calendar-month" className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    Month &amp; Year
                  </label>
                  <input
                    id="calendar-month"
                    data-testid="input-calendar-month"
                    type="month"
                    min="1900-01"
                    max="9998-12"
                    value={calendarMonth}
                    onChange={event => {
                      if (event.target.value) setCalendarMonth(event.target.value);
                    }}
                    className="h-11 min-w-[190px] px-3 rounded-2xl neumorphic-inset border-none bg-background text-sm font-semibold text-foreground"
                  />
                </div>
                <button
                  type="button"
                  data-testid="button-export-calendar-excel"
                  onClick={exportCalendarToExcel}
                  disabled={!calendarData || isCalendarLoading}
                  className="h-11 px-4 rounded-2xl neumorphic text-sm font-bold text-foreground hover:text-primary disabled:cursor-not-allowed disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap"
                  aria-label="Export this calendar to Excel"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Export to Excel
                </button>
              </div>
            </div>

            {isCalendarLoading ? (
              <div className="h-40 flex items-center justify-center" data-testid="status-calendar-loading">
                <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
              </div>
            ) : isCalendarError ? (
              <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-center" role="alert">
                <p className="text-sm font-semibold text-destructive">Could not load the monthly transaction totals.</p>
                <button
                  type="button"
                  data-testid="button-retry-calendar"
                  onClick={() => void refetchCalendar()}
                  className="mt-3 h-10 px-4 rounded-xl neumorphic text-sm font-bold text-foreground hover:text-primary"
                >
                  Try again
                </button>
              </div>
            ) : calendarData ? (
              <div className="overflow-x-auto rounded-2xl neumorphic-inset">
                <table className="w-full min-w-[1050px] border-collapse text-sm" data-testid="table-monthly-points-calendar">
                  <thead>
                    <tr className="border-b border-border/60 text-left">
                      <th scope="col" className="px-4 py-3 font-bold text-muted-foreground">Date</th>
                      <th scope="col" className="px-4 py-3 text-right font-bold text-muted-foreground">Premium Points Earned</th>
                      <th scope="col" className="px-4 py-3 text-right font-bold text-muted-foreground">Unleaded Points Earned</th>
                      <th scope="col" className="px-4 py-3 text-right font-bold text-muted-foreground">Diesel Points Earned</th>
                      <th scope="col" className="px-4 py-3 text-right font-bold text-muted-foreground">Points Redeemed</th>
                      <th scope="col" className="px-4 py-3 text-right font-bold text-foreground">Daily Total Points</th>
                    </tr>
                  </thead>
                  <tbody>
                    {calendarData.days.map(day => (
                      <tr
                        key={day.date}
                        data-testid={`row-calendar-day-${day.date}`}
                        className="border-b border-border/40 last:border-b-0 hover:bg-background/40"
                      >
                        <th scope="row" className="whitespace-nowrap px-4 py-3 text-left font-semibold text-foreground">
                          {formatCalendarDate(day.date)}
                        </th>
                        <td className="px-4 py-3 text-right tabular-nums">{formatPoints(day.premiumPointsEarned)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{formatPoints(day.unleadedPointsEarned)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{formatPoints(day.dieselPointsEarned)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-amber-600">{formatPoints(day.pointsRedeemed)}</td>
                        <td className="px-4 py-3 text-right tabular-nums font-bold text-emerald-600">
                          <button
                            type="button"
                            data-testid={`button-calendar-day-history-${day.date}`}
                            aria-label={`View transactions for ${formatCalendarDate(day.date)}`}
                            title="View this day's transactions, highest points first"
                            onClick={() => {
                              setSelectedCalendarDay(day.date);
                              setHistoryStationId(calendarStationId);
                              setHistoryPage(0);
                            }}
                            className="rounded-lg px-2 py-1 font-bold text-emerald-600 underline decoration-dotted underline-offset-4 hover:bg-emerald-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            {formatPoints(day.dailyTotalPoints)}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr data-testid="row-calendar-monthly-total" className="border-t-2 border-primary/30 bg-primary/5">
                      <th scope="row" className="whitespace-nowrap px-4 py-4 text-left font-black text-foreground">
                        Monthly Total
                      </th>
                      <td className="px-4 py-4 text-right tabular-nums font-black">{formatPoints(calendarData.monthlyTotals.premiumPointsEarned)}</td>
                      <td className="px-4 py-4 text-right tabular-nums font-black">{formatPoints(calendarData.monthlyTotals.unleadedPointsEarned)}</td>
                      <td className="px-4 py-4 text-right tabular-nums font-black">{formatPoints(calendarData.monthlyTotals.dieselPointsEarned)}</td>
                      <td className="px-4 py-4 text-right tabular-nums font-black text-amber-600">{formatPoints(calendarData.monthlyTotals.pointsRedeemed)}</td>
                      <td className="px-4 py-4 text-right tabular-nums font-black text-emerald-600">{formatPoints(calendarData.monthlyTotals.monthlyTotalPoints)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : null}

            <p className="text-[10px] text-muted-foreground">
              Calendar totals refresh automatically. Select a daily total to view that date’s transactions, ordered from highest to lowest points.
            </p>
          </div>
        </section>
      </div>
      <Dialog
        open={selectedCalendarDay !== null}
        onOpenChange={open => {
          if (!open) setSelectedCalendarDay(null);
        }}
      >
        <DialogContent centered className="max-h-[90dvh] max-w-5xl overflow-hidden p-0">
          <DialogHeader className="border-b border-border/60 px-5 py-4 text-left">
            <DialogTitle>
              Transactions for {selectedCalendarDay ? formatCalendarDate(selectedCalendarDay) : ""}
            </DialogTitle>
            <DialogDescription>
              Philippines calendar day · Highest point movements are listed first.
            </DialogDescription>
          </DialogHeader>
          <div className="flex min-h-0 flex-col gap-4 px-5 pb-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex flex-col gap-1.5 sm:w-64">
                <label htmlFor="calendar-history-station" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Station
                </label>
                <select
                  id="calendar-history-station"
                  data-testid="select-calendar-history-station"
                  value={historyStationId}
                  onChange={event => {
                    setHistoryStationId(event.target.value);
                    setHistoryPage(0);
                  }}
                  className="h-10 rounded-xl neumorphic-inset border-none bg-background px-3 text-sm font-semibold text-foreground"
                >
                  {!scoped && <option value="all">All Stations</option>}
                  {stationList.map(station => (
                    <option key={station.id} value={String(station.id)}>{station.name}</option>
                  ))}
                </select>
              </div>
              <div className="flex min-h-10 min-w-[210px] flex-col justify-center rounded-xl neumorphic-inset px-3 py-2" data-testid="summary-daily-points-given">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Total points given
                </span>
                <strong className="text-sm font-black tabular-nums text-emerald-700">
                  {isDailyPointsLoading && selectedDayPointsGiven === undefined
                    ? "Loading…"
                    : isDailyPointsError
                      ? "Unavailable"
                      : `${formatPoints(selectedDayPointsGiven ?? 0)} pts`}
                </strong>
              </div>
            </div>
            <div className="max-h-[55dvh] overflow-auto rounded-2xl neumorphic-inset">
              {isDailyHistoryLoading ? (
                <div className="flex min-h-40 items-center justify-center text-sm text-muted-foreground" role="status">
                  Loading daily transactions…
                </div>
              ) : isDailyHistoryError ? (
                <div className="p-8 text-center text-sm text-destructive" role="alert">
                  Could not load transactions for this date.
                  <button type="button" onClick={() => void refetchDailyHistory()} className="ml-2 font-bold underline">
                    Try again
                  </button>
                </div>
              ) : !dailyHistoryData?.total ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  No transactions found for this date and station.
                </div>
              ) : (
                <table className="w-full min-w-[820px] border-collapse text-sm">
                  <thead className="sticky top-0 bg-card">
                    <tr className="border-b border-border/60 text-left">
                      <th scope="col" className="px-4 py-3 font-bold text-muted-foreground">Customer</th>
                      <th scope="col" className="px-4 py-3 font-bold text-muted-foreground">Type</th>
                      <th scope="col" className="px-4 py-3 text-right font-bold text-muted-foreground">Points</th>
                      <th scope="col" className="px-4 py-3 font-bold text-muted-foreground">Station / Staff</th>
                      <th scope="col" className="px-4 py-3 font-bold text-muted-foreground">Time (PH)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dailyHistoryData.transactions.map(transaction => {
                      const earned = transaction.type === "earn";
                      const points = Math.abs(transaction.pointsEarned);
                      return (
                        <tr key={transaction.id} className="border-b border-border/40 last:border-b-0 hover:bg-background/40">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-foreground">{transaction.customerName || "Unknown customer"}</div>
                            <div className="text-xs text-muted-foreground">{transaction.customerPhone || "No phone"}</div>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`rounded-full px-2 py-1 text-xs font-bold ${earned ? "bg-emerald-500/10 text-emerald-700" : "bg-amber-500/10 text-amber-700"}`}>
                              {earned ? "Earn" : "Redeem"}
                            </span>
                          </td>
                          <td className={`px-4 py-3 text-right font-mono font-bold tabular-nums ${earned ? "text-emerald-600" : "text-amber-700"}`}>
                            {earned ? "+" : "−"}{formatPoints(points)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-foreground">{transaction.stationName || `Station ${transaction.stationId}`}</div>
                            <div className="text-xs text-muted-foreground">Staff: {transaction.staffName || "—"}</div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                            {new Date(transaction.createdAt).toLocaleTimeString("en-PH", {
                              timeZone: "Asia/Manila",
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
            {dailyHistoryData && dailyHistoryData.total > 25 && (
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">
                  Showing {historyPage * 25 + 1}–{Math.min((historyPage + 1) * 25, dailyHistoryData.total)} of {dailyHistoryData.total}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Previous transaction page"
                    disabled={historyPage === 0}
                    onClick={() => setHistoryPage(page => Math.max(0, page - 1))}
                    className="grid h-9 w-9 place-items-center rounded-xl neumorphic text-foreground disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="text-xs text-muted-foreground">
                    Page {historyPage + 1} of {Math.ceil(dailyHistoryData.total / 25)}
                  </span>
                  <button
                    type="button"
                    aria-label="Next transaction page"
                    disabled={(historyPage + 1) * 25 >= dailyHistoryData.total}
                    onClick={() => setHistoryPage(page => page + 1)}
                    className="grid h-9 w-9 place-items-center rounded-xl neumorphic text-foreground disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </Layout>
  );
}
