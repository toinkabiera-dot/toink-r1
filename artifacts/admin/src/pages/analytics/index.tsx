// Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Layout } from "@/components/layout";
import { useGetAdminAnalytics, useRestoreAdminTransaction, useVoidAdminTransaction } from "@workspace/api-client-react";
import { scopeStations, isStationScoped } from "@/lib/station-scope";
import { getAdminToken, useAuth } from "@/lib/auth";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import * as XLSX from "xlsx";
import {
  ArrowDownCircle,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Droplets,
  FileDown,
  Fuel,
  Coins,
  UserPlus,
  Loader2,
  Trash2,
  Undo2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { formatDate, philippinesToday, resolvePeriod, shiftDate, type PeriodFilter } from "./periods";

const STATION_COLORS = ["#d84e4c", "#3283c8", "#249b7a", "#d38a36", "#7868aa", "#b95b83", "#449cad", "#8e9b3d"];
const FUEL_COLORS = { premium: "#c8504e", unleaded: "#3d87c6", diesel: "#398e7a" };

function fmtMoney(v: number) {
  return `₱${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function fmtLiters(v: number) {
  return v.toLocaleString(undefined, { maximumFractionDigits: 2 });
}
function fmtPts(v: number) {
  return (Number(v) || 0).toLocaleString(undefined, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
}
function fmtCount(v: number) {
  return Math.round(v).toLocaleString();
}
function phDateLabel(date: string) {
  return new Date(`${date}T12:00:00+08:00`).toLocaleDateString("en-PH", {
    timeZone: "Asia/Manila", weekday: "short", month: "short", day: "numeric", year: "numeric",
  });
}
function phMonthLabel(month: string) {
  return new Date(`${month}-01T12:00:00+08:00`).toLocaleDateString("en-PH", {
    timeZone: "Asia/Manila", month: "long", year: "numeric",
  });
}
function fmtPeriod(isoStr: string, gran: string) {
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return isoStr;
  if (gran === "year") return String(d.getUTCFullYear());
  if (gran === "month") return d.toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });
  if (gran === "week") return `W${Math.ceil(d.getUTCDate() / 7)} ${d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })}`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

interface MonthlyPointsDay {
  date: string;
  premium: number;
  unleaded: number;
  diesel: number;
  pointsRedeemed: number;
  dailyTotalPoints: number;
  total: number;
}
interface MonthlyPointsResponse {
  month: string;
  stationList: { id: number; name: string }[];
  days: MonthlyPointsDay[];
  monthlyTotals: {
    premium: number;
    unleaded: number;
    diesel: number;
    pointsRedeemed: number;
    monthlyTotalPoints: number;
  };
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

function Metric({ label, value, detail, icon: Icon, tone, onClick }: {
  label: string;
  value: string;
  detail: string;
  icon: LucideIcon;
  tone: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={`analytics-metric ${onClick ? "analytics-metric-action" : ""}`}
      data-testid={`metric-${label.toLowerCase().replaceAll(" ", "-")}`}
    >
      <span className="metric-icon" style={{ color: tone }}><Icon size={19} strokeWidth={2.1} /></span>
      <span className="metric-copy">
        <span className="metric-label">{label}</span>
        <strong className="metric-value">{value}</strong>
        <span className="metric-detail">{detail}</span>
      </span>
      {onClick && <ChevronRight className="metric-chevron" size={16} />}
    </button>
  );
}

function CumulativeTrend({ days, month }: { days: MonthlyPointsDay[]; month: string }) {
  const cumulative = useMemo(() => {
    let running = 0;
    return days.map(day => {
      running += Number(day.total) || 0;
      return { ...day, cumulative: running };
    });
  }, [days]);
  const max = Math.max(...cumulative.map(day => day.cumulative), 0);
  const chartWidth = 720;
  const chartHeight = 170;
  const left = 10;
  const right = 10;
  const top = 12;
  const bottom = 28;
  const usableWidth = chartWidth - left - right;
  const usableHeight = chartHeight - top - bottom;
  const points = cumulative.map((day, i) => ({
    x: left + (cumulative.length <= 1 ? 0 : (i / (cumulative.length - 1)) * usableWidth),
    y: top + usableHeight - (max > 0 ? day.cumulative / max : 0) * usableHeight,
  }));
  const path = points.map((point, i) => `${i === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");
  const area = points.length ? `${path} L ${points[points.length - 1].x} ${top + usableHeight} L ${points[0].x} ${top + usableHeight} Z` : "";
  const tickIndexes = [...new Set([0, Math.floor((days.length - 1) / 3), Math.floor((days.length - 1) * 2 / 3), days.length - 1])].filter(index => index >= 0);
  return (
    <div className="trend-frame">
      {max <= 0 ? (
        <div className="trend-empty">
          <span className="trend-empty-mark"><Coins size={20} /></span>
          <span>No earned points recorded for {phMonthLabel(month)}.</span>
        </div>
      ) : (
        <>
          <div className="trend-topline">
            <span className="trend-legend"><i />Cumulative points given</span>
            <span className="trend-total">{fmtPts(max)} <small>pts</small></span>
          </div>
          <svg className="trend-svg" viewBox={`0 0 ${chartWidth} ${chartHeight}`} role="img" aria-label={`Cumulative earned points for ${phMonthLabel(month)}`}>
            <defs>
              <linearGradient id="trend-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#e31837" stopOpacity=".22" />
                <stop offset="100%" stopColor="#e31837" stopOpacity=".02" />
              </linearGradient>
            </defs>
            {[0, 1, 2, 3].map(line => {
              const y = top + (usableHeight / 3) * line;
              return <line key={line} x1={left} x2={chartWidth - right} y1={y} y2={y} stroke="#d9e2e6" strokeDasharray="2 5" />;
            })}
            <path d={area} fill="url(#trend-fill)" />
            <path d={path} fill="none" stroke="#e31837" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            {points.length > 0 && <circle cx={points[points.length - 1].x} cy={points[points.length - 1].y} r="4" fill="#e31837" stroke="#f8fbfa" strokeWidth="2" />}
            {tickIndexes.map(index => {
              const point = points[index];
              return <text key={index} x={point?.x ?? 0} y={chartHeight - 5} textAnchor={index === 0 ? "start" : index === days.length - 1 ? "end" : "middle"} className="trend-axis-label">{Number(days[index]?.date.slice(-2))}</text>;
            })}
          </svg>
        </>
      )}
    </div>
  );
}

export default function Analytics() {
  const queryClient = useQueryClient();
  const { isMaster } = useAuth();
  const [, setLocation] = useLocation();
  const [selectedStationId, setSelectedStationId] = useState<number | undefined>();
  const [stationDropOpen, setStationDropOpen] = useState(false);
  const stationTriggerRef = useRef<HTMLButtonElement>(null);
  const stationMenuRef = useRef<HTMLDivElement>(null);
  const [dropdownPos, setDropdownPos] = useState({ top: 0, left: 0, width: 220 });
  const today = philippinesToday();
  const [calendarMonth, setCalendarMonth] = useState(today.slice(0, 7));
  const [calendarStationId, setCalendarStationId] = useState<number | undefined>();
  const [historyDate, setHistoryDate] = useState<string | null>(null);
  const [pendingVoidTransaction, setPendingVoidTransaction] = useState<MonthlyDayTransaction | null>(null);
  const [pendingRestoreTransaction, setPendingRestoreTransaction] = useState<MonthlyDayTransaction | null>(null);
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("today");
  const [periodOffset, setPeriodOffset] = useState(0);
  const [customMonth, setCustomMonth] = useState(today.slice(0, 7));
  const [customFrom, setCustomFrom] = useState(today);
  const [customTo, setCustomTo] = useState(today);

  const openStationDropdown = () => {
    if (stationTriggerRef.current) {
      const rect = stationTriggerRef.current.getBoundingClientRect();
      setDropdownPos({ top: rect.bottom + window.scrollY + 6, left: rect.left + window.scrollX, width: Math.max(rect.width, 220) });
    }
    setStationDropOpen(open => !open);
  };
  useEffect(() => {
    if (!stationDropOpen) return;
    const handler = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!stationTriggerRef.current?.contains(target) && !stationMenuRef.current?.contains(target)) setStationDropOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [stationDropOpen]);

  const { from, to, granularity } = useMemo(() => resolvePeriod({
    periodFilter, periodOffset, customMonth, customFrom, customTo,
  }), [periodFilter, periodOffset, customMonth, customFrom, customTo]);
  const queryParams = useMemo(() => ({
    ...(selectedStationId !== undefined ? { stationId: selectedStationId } : {}),
    from, to, granularity,
  }), [selectedStationId, from, to, granularity]);
  const { data, isLoading, isError, refetch } = useGetAdminAnalytics(queryParams, {
    query: { queryKey: ["admin-analytics", queryParams], refetchInterval: 2_000, refetchOnWindowFocus: true, staleTime: 0 },
  });
  const stationList = scopeStations(data?.stationList ?? []);
  const selectedStation = stationList.find(station => station.id === selectedStationId);
  const scoped = isStationScoped();
  useEffect(() => {
    if (scoped && stationList.length && (selectedStationId === undefined || !stationList.some(station => station.id === selectedStationId))) {
      setSelectedStationId(stationList[0].id);
    }
  }, [scoped, stationList, selectedStationId]);
  const calendarStationFilter = calendarStationId ?? (scoped ? selectedStationId : undefined);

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
  const voidTransactionMutation = useVoidAdminTransaction({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["admin-monthly-points"] });
        queryClient.invalidateQueries({ queryKey: ["admin-monthly-points-day"] });
        queryClient.invalidateQueries({ queryKey: ["admin-analytics"] });
        setPendingVoidTransaction(null);
      },
      onError: () => {
        window.alert("The transaction could not be deleted. No changes were made.");
      },
    },
  });
  const restoreTransactionMutation = useRestoreAdminTransaction({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ["admin-monthly-points"] });
        queryClient.invalidateQueries({ queryKey: ["admin-monthly-points-day"] });
        queryClient.invalidateQueries({ queryKey: ["admin-analytics"] });
        setPendingRestoreTransaction(null);
      },
      onError: () => {
        window.alert("The transaction could not be restored. No changes were made. A redeemed transaction may require enough points in the customer's balance.");
      },
    },
  });
  const calendarRows = useMemo(() => {
    const [year, month] = calendarMonth.split("-").map(Number);
    const byDate = new Map((calendarQuery.data?.days ?? []).map(day => [day.date, day]));
    const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return Array.from({ length: count }, (_, index) => {
      const date = `${calendarMonth}-${String(index + 1).padStart(2, "0")}`;
      return byDate.get(date) ?? {
        date,
        premium: 0,
        unleaded: 0,
        diesel: 0,
        pointsRedeemed: 0,
        dailyTotalPoints: 0,
        total: 0,
      };
    });
  }, [calendarMonth, calendarQuery.data]);
  const activeEarnedTotal = (historyQuery.data?.rows ?? []).reduce(
    (sum, row) => sum + (!row.voidedAt && row.type === "earn" ? Math.max(0, Number(row.pointsEarned) || 0) : 0), 0,
  );
  const historyRowsSorted = useMemo(() => {
    const priority = (row: MonthlyDayTransaction) =>
      row.type === "earn" ? (row.voidedAt ? 1 : 0) : 2;
    return [...(historyQuery.data?.rows ?? [])].sort((a, b) => {
      const priorityDiff = priority(a) - priority(b);
      if (priorityDiff !== 0) return priorityDiff;
      const pointsDiff = Math.abs(Number(b.pointsEarned) || 0) - Math.abs(Number(a.pointsEarned) || 0);
      if (pointsDiff !== 0) return pointsDiff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [historyQuery.data?.rows]);
  const summary = data?.summary;
  const periodLabel = from === to ? formatDate(to) : `${formatDate(from)} – ${formatDate(to)}`;
  const cutoffLabel = `${formatDate(shiftDate(from, -1))}, 1:00 PM – ${formatDate(to)}, 1:00 PM`;
  const presets: { key: PeriodFilter; label: string }[] = [
    { key: "today", label: "Today" },
    { key: "yesterday", label: "Yesterday" },
    { key: "weekly", label: "Weekly" },
    { key: "monthly", label: "Monthly" },
    { key: "customMonth", label: "Month" },
    { key: "customRange", label: "Range" },
  ];
  const stationSummaries = (data?.stationSeries ?? []).map((station, index) => ({
    station,
    color: STATION_COLORS[index % STATION_COLORS.length],
    totals: station.data.reduce((acc, point) => ({
      totalSales: acc.totalSales + point.totalSales,
      totalPointsIssued: acc.totalPointsIssued + point.totalPointsIssued,
      totalPointsRedeemed: acc.totalPointsRedeemed + point.totalPointsRedeemed,
      newCustomers: acc.newCustomers + point.newCustomers,
    }), { totalSales: 0, totalPointsIssued: 0, totalPointsRedeemed: 0, newCustomers: 0 }),
  }));

  const changeCalendarMonth = (amount: number) => {
    const [year, month] = calendarMonth.split("-").map(Number);
    const next = new Date(Date.UTC(year, month - 1 + amount, 1));
    const value = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
    if (value <= today.slice(0, 7)) setCalendarMonth(value);
  };
  const exportExcel = () => {
    const monthlyTotals = calendarQuery.data?.monthlyTotals;
    const rows = [
      ...calendarRows.map(day => ({
        Date: phDateLabel(day.date),
        "Premium Points Earned": day.premium,
        "Unleaded Points Earned": day.unleaded,
        "Diesel Points Earned": day.diesel,
        "Points Redeemed": day.pointsRedeemed,
        "Daily Total Points": day.total,
      })),
      {
        Date: "Monthly Total",
        "Premium Points Earned": monthlyTotals?.premium ?? 0,
        "Unleaded Points Earned": monthlyTotals?.unleaded ?? 0,
        "Diesel Points Earned": monthlyTotals?.diesel ?? 0,
        "Points Redeemed": monthlyTotals?.pointsRedeemed ?? 0,
        "Daily Total Points": monthlyTotals?.monthlyTotalPoints ?? 0,
      },
    ];
    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Monthly Points");
    XLSX.writeFile(workbook, `r1-monthly-points-${calendarMonth}.xlsx`);
  };
  const metrics = [
    { label: "Total liters sold", value: fmtLiters(summary?.totalSales ?? 0), detail: "Unleaded · Diesel · Premium", icon: Droplets, tone: "#3088a2" },
    { label: "Points earned", value: fmtPts(summary?.totalPointsEarned ?? 0), detail: "Total earned · redemptions not deducted", icon: Coins, tone: "#e31837" },
    { label: "Points redeemed", value: fmtPts(summary?.totalPointsRedeemed ?? 0), detail: "Mobile-web redemptions · view details", icon: ArrowDownCircle, tone: "#c18a3e", onClick: () => setLocation("/analytics/redemptions") },
    { label: "New customers", value: fmtCount(summary?.newCustomers ?? 0), detail: "All-time total · period filter not applied", icon: UserPlus, tone: "#5b78a8" },
  ];

  return (
    <Layout>
      <div className="analytics-page">
        <style>{`
          .analytics-page{--ink:#243743;--sub:#6d7e87;--line:#dce5e9;--panel:#f8fbfc;--wash:#edf3f5;--accent:#e31837;color:var(--ink);display:flex;flex-direction:column;gap:14px;padding-bottom:22px}
          .analytics-page *{box-sizing:border-box}
          .analytics-heading{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;padding:1px 2px 4px}
          .analytics-heading h1{font-size:22px;line-height:1.1;letter-spacing:-.035em;font-weight:760;color:#263945}
          .analytics-heading p{font-size:11px;color:var(--sub);margin-top:4px}
          .live-indicator{font-size:9px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:#318675;display:flex;align-items:center;gap:6px;white-space:nowrap}
          .live-indicator i{width:6px;height:6px;border-radius:50%;background:#48aa8c}
          .analytics-panel{background:linear-gradient(150deg,#fbfdfe,#f2f7f8);border:1px solid #dfe8eb;border-radius:17px;box-shadow:0 5px 14px rgba(46,70,80,.075),0 1px 3px rgba(46,70,80,.055)}
          .analytics-filters{padding:12px;display:grid;grid-template-columns:1fr 1fr;gap:10px}
          .filter-field{display:flex;flex-direction:column;gap:5px;min-width:0}
          .filter-label,.metric-label,.station-eyebrow{font-size:8px;line-height:1.25;font-weight:800;text-transform:uppercase;letter-spacing:.1em;color:#73838b}
          .filter-control{height:35px;width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;border:1px solid #dce6e9;background:#f9fcfd;border-radius:11px;padding:0 10px;color:#344a55;font-size:11px;font-weight:650;box-shadow:0 2px 5px rgba(52,75,85,.06)}
          .filter-control:hover{border-color:#bacdd1}
          .filter-control:focus-visible,.analytics-page button:focus-visible,.analytics-page input:focus-visible,.analytics-page select:focus-visible{outline:2px solid #e31837;outline-offset:2px}
          .period-switch{height:35px;display:flex;align-items:center;gap:2px;padding:3px;background:#e8eff1;border-radius:11px;overflow:auto}
          .period-switch button{height:29px;flex:1;white-space:nowrap;padding:0 8px;border-radius:8px;font-size:9px;font-weight:700;color:#718087}
          .period-switch button.is-active{color:#c5122e;background:#fbfdfd;box-shadow:0 1px 4px #607b851b}
          .filter-extra{grid-column:1/-1}
          .filter-extra input{height:35px;border:1px solid #dce6e9;background:#f9fcfd;border-radius:10px;padding:0 9px;font-size:11px;color:#334751}
          .date-browse{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;border-top:1px solid #e4ecee;padding-top:8px}
          .date-browse-label{font-size:8px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:#839098}
          .date-browse-controls{display:flex;align-items:center;gap:9px}
          .icon-control{height:29px;width:29px;border:1px solid #dce6e9;background:#f9fcfd;border-radius:9px;display:grid;place-items:center;color:#60737d}
          .icon-control:disabled{opacity:.35}
          .date-browse-text{text-align:center;min-width:130px;font-size:10px;font-weight:750;color:#344a55}
          .date-browse-text small{display:block;font-size:8px;font-weight:500;color:#829098;margin-top:2px}
          .analytics-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
          .analytics-metric{position:relative;min-width:0;display:flex;align-items:flex-start;gap:9px;text-align:left;padding:11px 9px;border-radius:15px;border:1px solid #dfe8eb;background:linear-gradient(145deg,#fbfdfe,#f2f7f8);box-shadow:0 4px 12px rgba(46,70,80,.075)}
          .analytics-metric-action{cursor:pointer}
          .analytics-metric-action:hover{border-color:#b9d0d2}
          .analytics-metric:disabled{opacity:1}
          .metric-icon{height:30px;width:30px;flex:0 0 30px;border-radius:10px;background:#e9f0f2;display:grid;place-items:center}
          .metric-copy{min-width:0;display:flex;flex-direction:column;gap:3px}
          .metric-label{font-size:7px;letter-spacing:.08em}
          .metric-value{font-size:16px;line-height:1.1;letter-spacing:-.025em;color:#263b46;overflow:hidden;text-overflow:ellipsis}
          .metric-detail{font-size:8px;line-height:1.3;color:#7a8990}
          .metric-chevron{position:absolute;right:7px;top:10px;color:#98a8ac}
          .section-panel{padding:14px 13px}
          .section-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
          .section-title{font-size:14px;font-weight:750;letter-spacing:-.02em;color:#2b404a}
          .section-subtitle{font-size:9px;line-height:1.5;color:#798991;margin-top:3px}
          .section-title-row{display:flex;align-items:center;gap:7px}
          .section-title-row svg{color:#c5122e}
          .trend-topline{display:flex;justify-content:space-between;align-items:center;margin:10px 2px 0}
          .trend-legend{font-size:9px;font-weight:650;color:#c5122e;display:flex;align-items:center;gap:6px}
          .trend-legend i{width:7px;height:7px;background:#e31837;border-radius:50%}
          .trend-total{font:700 10px ui-monospace,SFMono-Regular,Menlo,monospace;color:#c5122e}
          .trend-total small{font:500 8px ui-sans-serif,system-ui;color:#7b8a8f}
          .trend-frame{min-height:135px;margin-top:4px}
          .trend-svg{display:block;width:100%;height:135px;overflow:visible}
          .trend-axis-label{font:8px ui-sans-serif,system-ui;fill:#75858c}
          .trend-empty{height:140px;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:8px;color:#788990;font-size:10px}
          .trend-empty-mark{width:35px;height:35px;border-radius:12px;background:#fbe9ed;color:#c5122e;display:grid;place-items:center}
          .trend-note{font-size:8px;color:#829198;padding-top:1px}
          .station-summary-grid{display:grid;grid-template-columns:1fr;gap:9px}
          .station-card{min-width:0;padding:11px 12px;border:1px solid #dfe8eb;border-radius:15px;background:linear-gradient(145deg,#fbfdfe,#f3f7f8);box-shadow:0 3px 10px rgba(46,70,80,.055)}
          .station-head{display:flex;align-items:center;gap:8px;margin-bottom:9px}
          .station-mark{width:4px;height:25px;border-radius:5px;flex:none}
          .station-name{font-size:10px;font-weight:750;color:#344a55;line-height:1.2}
          .station-period{font-size:8px;color:#8b989d;margin-top:2px}
          .station-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
          .station-stat{padding:7px 8px;background:#edf3f5;border:1px solid #e2eaec;border-radius:10px;min-width:0}
          .station-stat span{display:block;font-size:7px;color:#7c8c92;font-weight:650}
          .station-stat strong{display:block;font-size:10px;color:#344b55;margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
          .calendar-panel{padding:14px 12px}
          .calendar-tools{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}
          .calendar-tools .filter-field:first-child{grid-column:1/-1}
          .calendar-month-control{display:flex;align-items:center;gap:4px}
          .calendar-month-control input{width:100%;min-width:0;height:34px;border:1px solid #dce6e9;background:#f9fcfd;border-radius:10px;padding:0 7px;font-size:10px;font-weight:650;color:#344a55}
          .calendar-tools .icon-control{width:30px;height:34px}
          .export-button{height:34px;width:100%;display:flex;align-items:center;justify-content:center;gap:6px;border:1px solid #f2cbd2;background:#fff2f4;color:#c5122e;border-radius:10px;font-size:9px;font-weight:750}
          .export-button:hover{background:#fbe5e9}
          .export-button:disabled{cursor:not-allowed;opacity:.5}
          .calendar-status{padding:18px 12px;color:#74858c;font-size:10px;text-align:center}
          .calendar-error{color:#ad4b4b}
          .calendar-mobile-list{display:flex;flex-direction:column;gap:7px}
          .calendar-day-card{border:1px solid #e0e8eb;background:#f8fbfc;border-radius:12px;overflow:hidden}
          .calendar-day-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 9px;border-bottom:1px solid #e8eef0}
          .calendar-day-date{font-size:9px;font-weight:750;color:#425660}
          .calendar-day-total{border:0;background:transparent;color:#c5122e;font:750 10px ui-monospace,SFMono-Regular,Menlo,monospace;text-decoration:underline;text-decoration-style:dotted;text-underline-offset:3px}
          .calendar-day-fuels{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px 4px;padding:7px 8px}
          .calendar-fuel{min-width:0}
          .calendar-fuel span{display:block;font-size:7px;color:#839197}
          .calendar-fuel strong{display:block;font:650 9px ui-monospace,SFMono-Regular,Menlo,monospace;color:#53656e;margin-top:2px;white-space:nowrap}
          .calendar-table-wrap{display:none;max-height:480px;overflow:auto;border:1px solid #e1e9eb;border-radius:12px}
          .calendar-table{width:100%;border-collapse:collapse;min-width:640px;text-align:left}
          .calendar-table thead{position:sticky;top:0;background:#f0f5f6;z-index:1}
          .calendar-table th{padding:8px 9px;font-size:8px;text-transform:uppercase;letter-spacing:.08em;color:#75858c;font-weight:800;border-bottom:1px solid #dce6e9;white-space:nowrap}
          .calendar-table td{padding:7px 9px;border-bottom:1px solid #e8eef0;font-size:9px;color:#53656e}
          .calendar-table tbody tr:last-child td{border-bottom:0}
          .calendar-table tfoot{position:sticky;bottom:0;background:#fff0f2}
          .calendar-table tfoot th,.calendar-table tfoot td{font-weight:800;color:#344b55;border-top:2px solid #f1c5ce}
          .calendar-table tbody tr:hover{background:#f3f8f8}
          .calendar-table td:first-child{white-space:nowrap;font-weight:650;color:#465a64}
          .daily-total-button{border:0;background:transparent;color:#c5122e;font:750 9px ui-monospace,SFMono-Regular,Menlo,monospace;text-decoration:underline;text-decoration-style:dotted;text-underline-offset:3px;padding:3px}
          .dialog-description{font-size:10px;line-height:1.5;color:#74848b}
          .history-summary{margin:10px 0;padding:9px 10px;background:#fff1f3;border:1px solid #f2d9de;border-radius:10px;font-size:10px;font-weight:700;color:#435b5d}
          .history-summary strong{font:750 11px ui-monospace,SFMono-Regular,Menlo,monospace;color:#c5122e}
          .history-table-wrap{overflow:auto;border:1px solid #e1e9eb;border-radius:11px}
          .history-table{width:100%;min-width:720px;border-collapse:collapse;text-align:left}
          .history-table th{position:sticky;top:0;background:#f0f5f6;padding:8px 9px;font-size:8px;text-transform:uppercase;letter-spacing:.07em;color:#75858c;white-space:nowrap}
          .history-table td{padding:8px 9px;border-top:1px solid #e7edef;font-size:9px;color:#53656e}
          .history-table tr.voided-row{background:#e9edef;color:#89969b}
          .history-table tr.voided-row td{color:#89969b}
          .history-table tr.voided-row td.points-cell{text-decoration:line-through}
          .history-error{display:flex;justify-content:center;align-items:center;gap:8px;padding:25px;color:#9d4e4e;font-size:10px}
          .retry-button{border:1px solid #f2cbd2;background:#fff2f4;border-radius:8px;padding:5px 8px;color:#c5122e;font-weight:700}
          @media(min-width:640px){
            .analytics-page{gap:17px}
            .analytics-heading h1{font-size:26px}
            .analytics-heading p{font-size:12px}
            .analytics-filters{grid-template-columns:minmax(180px,.85fr) minmax(320px,1.7fr) auto;align-items:end;padding:13px 15px}
            .filter-extra{grid-column:auto}
            .date-browse{grid-column:auto;border-top:0;padding-top:0;justify-content:flex-end;gap:12px}
            .date-browse-label{display:none}
            .analytics-metrics{gap:12px}
            .analytics-metric{padding:13px;gap:11px}
            .metric-icon{width:34px;height:34px;flex-basis:34px}
            .metric-value{font-size:19px}
            .metric-label{font-size:8px}
            .metric-detail{font-size:9px}
            .section-panel{padding:16px}
            .calendar-panel{padding:16px}
            .calendar-tools{display:flex;align-items:flex-end;justify-content:flex-end}
            .calendar-tools .filter-field:first-child{grid-column:auto}
            .calendar-mobile-list{display:none}
            .calendar-table-wrap{display:block}
            .station-summary-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
            .station-card{padding:13px}
          }
          @media(min-width:1024px){
            .analytics-page{gap:18px}
            .analytics-filters{grid-template-columns:minmax(190px,.75fr) minmax(410px,1.65fr) auto}
            .analytics-metrics{grid-template-columns:repeat(4,minmax(0,1fr))}
            .station-summary-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
            .calendar-tools{margin-top:-2px}
          }
        `}</style>

        <header className="analytics-heading">
          <div>
            <h1>Analytics</h1>
            <p>Sales &amp; loyalty activity across your stations</p>
          </div>
          <span className="live-indicator"><i />Live activity</span>
        </header>

        <section className="analytics-panel analytics-filters" aria-label="Analytics filters">
          <div className="filter-field">
            <span className="filter-label">Station</span>
            <button ref={stationTriggerRef} type="button" className="filter-control" onClick={openStationDropdown} data-testid="select-analytics-station">
              <span className="truncate">{selectedStation?.name ?? "All Stations"}</span>
              <ChevronDown size={14} className={stationDropOpen ? "rotate-180" : ""} />
            </button>
            {stationDropOpen && createPortal(
              <div ref={stationMenuRef} style={{ position: "absolute", top: dropdownPos.top, left: dropdownPos.left, minWidth: dropdownPos.width, zIndex: 9999 }} className="rounded-xl border border-border bg-background p-1 shadow-xl">
                {!scoped && <button type="button" onClick={() => { setSelectedStationId(undefined); setStationDropOpen(false); }} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs hover:bg-muted">All Stations{selectedStationId === undefined && <Check size={14} />}</button>}
                {stationList.map(station => (
                  <button key={station.id} type="button" onClick={() => { setSelectedStationId(station.id); setStationDropOpen(false); }} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs hover:bg-muted">
                    {station.name}{selectedStationId === station.id && <Check size={14} />}
                  </button>
                ))}
                {!stationList.length && <p className="px-3 py-2 text-xs text-muted-foreground">No stations available</p>}
              </div>,
              document.body,
            )}
          </div>
          <div className="filter-field">
            <span className="filter-label">Period</span>
            <div className="period-switch" role="group" aria-label="Choose analytics period">
              {presets.map(preset => (
                <button key={preset.key} type="button" className={periodFilter === preset.key ? "is-active" : ""} onClick={() => { setPeriodFilter(preset.key); setPeriodOffset(0); }} data-testid={`period-${preset.key}`}>{preset.label}</button>
              ))}
            </div>
          </div>
          {periodFilter === "customMonth" && (
            <label className="filter-field filter-extra">
              <span className="filter-label">Month</span>
              <input type="month" value={customMonth} onChange={event => { setCustomMonth(event.target.value); setPeriodOffset(0); }} />
            </label>
          )}
          {periodFilter === "customRange" && (
            <div className="filter-field filter-extra">
              <span className="filter-label">Date range</span>
              <div className="flex items-center gap-1.5">
                <input aria-label="Start date" type="date" value={customFrom} onChange={event => { setCustomFrom(event.target.value); setPeriodOffset(0); }} />
                <span className="text-xs text-muted-foreground">to</span>
                <input aria-label="End date" type="date" value={customTo} onChange={event => { setCustomTo(event.target.value); setPeriodOffset(0); }} />
              </div>
            </div>
          )}
          <div className="date-browse">
            <span className="date-browse-label">Browse periods</span>
            <div className="date-browse-controls">
              <button type="button" className="icon-control" aria-label="Previous period" onClick={() => setPeriodOffset(offset => offset - 1)}><ChevronLeft size={15} /></button>
              <span className="date-browse-text">{periodLabel}<small>1 PM business-day cutoff</small></span>
              <button type="button" className="icon-control" aria-label="Next period" disabled={periodOffset >= 0} onClick={() => setPeriodOffset(offset => Math.min(0, offset + 1))}><ChevronRight size={15} /></button>
            </div>
          </div>
        </section>

        <section className="analytics-metrics" aria-label="Activity summary">
          {metrics.map(metric => (
            <Metric key={metric.label} label={metric.label} value={isLoading ? "—" : metric.value} detail={metric.detail} icon={metric.icon} tone={metric.tone} onClick={metric.onClick} />
          ))}
        </section>

        {isError && (
          <div className="analytics-panel flex items-center justify-between gap-3 px-4 py-3 text-xs text-rose-700" role="alert">
            <span>Could not refresh analytics data. Your filters are unchanged.</span>
            <button type="button" onClick={() => refetch()} className="retry-button">Retry</button>
          </div>
        )}

        <section className="analytics-panel section-panel">
          <div className="section-head">
            <div>
              <div className="section-title-row"><h2 className="section-title">All-station points given</h2></div>
              <p className="section-subtitle">Gross points credited · redemptions not deducted</p>
            </div>
            <span className="hidden sm:block text-right text-[8px] leading-relaxed text-muted-foreground">{phMonthLabel(calendarMonth)}<br />Cumulative daily total</span>
          </div>
          {calendarQuery.isLoading ? (
            <div className="trend-frame animate-pulse rounded-xl bg-muted/50" aria-label="Loading monthly trend" />
          ) : calendarQuery.isError ? (
            <div className="trend-empty">
              <span>Monthly points trend is unavailable.</span>
              <button type="button" className="retry-button" onClick={() => calendarQuery.refetch()}>Retry</button>
            </div>
          ) : (
            <CumulativeTrend days={calendarRows} month={calendarMonth} />
          )}
          {calendarStationFilter !== undefined && <p className="trend-note">Trend reflects the selected station filter.</p>}
        </section>

        {!selectedStationId && stationSummaries.length > 0 && (
          <section className="station-summary-grid" aria-label="Station summaries">
            {stationSummaries.map(({ station, totals, color }) => (
              <article className="station-card" key={station.stationId} data-testid={`station-summary-${station.stationId}`}>
                <div className="station-head">
                  <span className="station-mark" style={{ background: color }} />
                  <div><h3 className="station-name">{station.stationName}</h3><p className="station-period">{periodLabel}</p></div>
                </div>
                <div className="station-metrics">
                  <div className="station-stat"><span>Liters sold</span><strong>{fmtLiters(totals.totalSales)} L</strong></div>
                  <div className="station-stat"><span>Net points</span><strong>{fmtPts(totals.totalPointsIssued)}</strong></div>
                  <div className="station-stat"><span>Points redeemed</span><strong>{fmtPts(totals.totalPointsRedeemed)}</strong></div>
                  <div className="station-stat"><span>New customers · all time</span><strong>{fmtCount(totals.newCustomers)}</strong></div>
                </div>
              </article>
            ))}
          </section>
        )}

        <section className="analytics-panel calendar-panel">
          <div className="section-head">
            <div>
              <div className="section-title-row"><CalendarDays size={16} /><h2 className="section-title">Monthly points calendar</h2></div>
              <p className="section-subtitle">Earned points by Philippine calendar date. Voided transactions are excluded.</p>
            </div>
          </div>
          <div className="calendar-tools">
            <label className="filter-field">
              <span className="filter-label">Station</span>
              <select className="filter-control" value={calendarStationFilter ?? ""} onChange={event => setCalendarStationId(event.target.value ? Number(event.target.value) : undefined)} data-testid="select-calendar-station">
                {!scoped && <option value="">All Stations</option>}
                {stationList.map(station => <option key={station.id} value={station.id}>{station.name}</option>)}
              </select>
            </label>
            <div className="filter-field">
              <span className="filter-label">Month &amp; year</span>
              <div className="calendar-month-control">
                <button type="button" className="icon-control" aria-label="Previous month" onClick={() => changeCalendarMonth(-1)}><ChevronLeft size={14} /></button>
                <input aria-label="Month and year" type="month" value={calendarMonth} max={today.slice(0, 7)} onChange={event => event.target.value && setCalendarMonth(event.target.value)} />
                <button type="button" className="icon-control" aria-label="Next month" disabled={calendarMonth >= today.slice(0, 7)} onClick={() => changeCalendarMonth(1)}><ChevronRight size={14} /></button>
              </div>
            </div>
            <button type="button" className="export-button" disabled={calendarQuery.isLoading || calendarQuery.isError} onClick={exportExcel} data-testid="button-export-monthly-points"><FileDown size={14} />Export to Excel</button>
          </div>

          {calendarQuery.isLoading ? (
            <div className="calendar-status animate-pulse">Loading monthly totals…</div>
          ) : calendarQuery.isError ? (
            <div className="calendar-status calendar-error">
              <span>Could not load monthly points.</span>
              <button type="button" className="retry-button" onClick={() => calendarQuery.refetch()}>Retry</button>
            </div>
          ) : (
            <>
              <div className="calendar-mobile-list mt-3">
                {calendarRows.map(day => (
                  <article className="calendar-day-card" key={day.date}>
                    <div className="calendar-day-head">
                      <span className="calendar-day-date">{phDateLabel(day.date)}</span>
                      <button type="button" className="calendar-day-total" onClick={() => setHistoryDate(day.date)} aria-label={`View transactions for ${phDateLabel(day.date)}, ${fmtPts(day.total)} points`} data-testid={`daily-total-${day.date}`}>{fmtPts(day.total)} pts</button>
                    </div>
                    <div className="calendar-day-fuels">
                      <div className="calendar-fuel"><span style={{ color: FUEL_COLORS.premium }}>Premium</span><strong>{fmtPts(day.premium)}</strong></div>
                      <div className="calendar-fuel"><span style={{ color: FUEL_COLORS.unleaded }}>Unleaded</span><strong>{fmtPts(day.unleaded)}</strong></div>
                      <div className="calendar-fuel"><span style={{ color: FUEL_COLORS.diesel }}>Diesel</span><strong>{fmtPts(day.diesel)}</strong></div>
                      <div className="calendar-fuel"><span>Points redeemed</span><strong>{fmtPts(day.pointsRedeemed)}</strong></div>
                    </div>
                  </article>
                ))}
              </div>
              <div className="calendar-table-wrap mt-3">
                <table className="calendar-table">
                   <thead><tr><th>Date</th><th>Premium points earned</th><th>Unleaded points earned</th><th>Diesel points earned</th><th>Points redeemed</th><th className="text-right">Daily total points</th></tr></thead>
                  <tbody>
                    {calendarRows.map(day => (
                      <tr key={day.date}>
                        <td>{phDateLabel(day.date)}</td>
                        <td>{fmtPts(day.premium)}</td>
                        <td>{fmtPts(day.unleaded)}</td>
                        <td>{fmtPts(day.diesel)}</td>
                        <td>{fmtPts(day.pointsRedeemed)}</td>
                        <td className="text-right"><button type="button" className="daily-total-button" onClick={() => setHistoryDate(day.date)} aria-label={`View transactions for ${phDateLabel(day.date)}, ${fmtPts(day.total)} points`} data-testid={`daily-total-${day.date}`}>{fmtPts(day.total)}</button></td>
                      </tr>
                    ))}
                  </tbody>
                   <tfoot>
                     <tr className="monthly-total-row">
                       <th scope="row">Monthly total</th>
                       <td>{fmtPts(calendarQuery.data?.monthlyTotals.premium ?? 0)}</td>
                       <td>{fmtPts(calendarQuery.data?.monthlyTotals.unleaded ?? 0)}</td>
                       <td>{fmtPts(calendarQuery.data?.monthlyTotals.diesel ?? 0)}</td>
                       <td>{fmtPts(calendarQuery.data?.monthlyTotals.pointsRedeemed ?? 0)}</td>
                       <td className="text-right">{fmtPts(calendarQuery.data?.monthlyTotals.monthlyTotalPoints ?? 0)}</td>
                     </tr>
                   </tfoot>
                </table>
              </div>
            </>
          )}
        </section>

        <Dialog open={historyDate !== null} onOpenChange={open => { if (!open) setHistoryDate(null); }}>
          <DialogContent className="max-h-[90dvh] max-w-5xl overflow-hidden border border-border/70 bg-card p-0">
            <DialogHeader className="px-4 pt-4 sm:px-5 sm:pt-5">
              <DialogTitle className="text-base">Transactions — {historyDate ? phDateLabel(historyDate) : ""}</DialogTitle>
              <p className="dialog-description">Active earns are sorted from highest to lowest points. Voided earns stay visible in grey, and redemptions remain listed after earns.</p>
            </DialogHeader>
            <div className="max-h-[68dvh] overflow-auto px-4 pb-4 sm:px-5 sm:pb-5">
              {historyQuery.isLoading ? (
                <div className="space-y-2 py-6" aria-label="Loading transactions">
                  {[0, 1, 2, 3].map(row => <div key={row} className="h-9 animate-pulse rounded-lg bg-muted/60" />)}
                </div>
              ) : historyQuery.isError ? (
                <div className="history-error"><span>Could not load this day’s transactions.</span><button type="button" className="retry-button" onClick={() => historyQuery.refetch()}>Retry</button></div>
              ) : !historyQuery.data?.rows.length ? (
                <div className="calendar-status">No transactions for this date.</div>
              ) : (
                <>
                  <div className="history-summary">Active earned points: <strong>{fmtPts(activeEarnedTotal)}</strong></div>
                  <div className="history-table-wrap">
                    <table className="history-table">
                      <thead><tr>{["Activity", "Customer", "Fuel", "Station", "Points", "Staff", "Time", ...(isMaster ? ["Action"] : [])].map(label => <th key={label} className={label === "Action" ? "history-action-column text-center" : ""}>{label}</th>)}</tr></thead>
                      <tbody>
                        {historyRowsSorted.map(transaction => {
                          const voided = Boolean(transaction.voidedAt);
                          const earned = transaction.type === "earn";
                          return (
                            <tr key={transaction.id} className={voided ? "voided-row" : ""} data-testid={`transaction-row-${transaction.id}`}>
                              <td className="whitespace-nowrap">{voided ? "Voided" : earned ? "Earned" : "Redeemed"}</td>
                              <td><span className="font-semibold">{transaction.customerName || "Customer"}</span>{transaction.customerPhone && <span className="block text-[8px] opacity-75">{transaction.customerPhone}</span>}</td>
                              <td className="capitalize">{transaction.fuelType ?? "—"}</td>
                              <td>{transaction.stationName ?? `Station #${transaction.stationId}`}</td>
                              <td className={`points-cell whitespace-nowrap font-mono font-bold ${voided ? "" : earned ? "text-emerald-700" : "text-amber-700"}`}>{earned ? "+" : "−"}{Math.abs(Number(transaction.pointsEarned) || 0).toFixed(3)}</td>
                              <td>{transaction.staffName ?? "—"}</td>
                              <td className="whitespace-nowrap">{new Date(transaction.createdAt).toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" })}</td>
                              {isMaster && (
                                <td className="history-action-column whitespace-nowrap text-center">
                                  {voided ? (
                                    <div className="flex flex-col items-center gap-1">
                                      <span className="text-xs font-semibold text-muted-foreground">Deleted</span>
                                      <button
                                        type="button"
                                      className="mx-auto inline-flex items-center rounded-lg px-2.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-50"
                                        disabled={restoreTransactionMutation.isPending}
                                        aria-label={`Restore transaction ${transaction.id}`}
                                        onClick={() => setPendingRestoreTransaction(transaction)}
                                      >
                                        {restoreTransactionMutation.isPending
                                          ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                                          : <Undo2 className="mr-1 h-3.5 w-3.5" />}
                                        Restore
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      className="mx-auto inline-flex items-center rounded-lg px-2.5 py-1.5 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-50"
                                      disabled={voidTransactionMutation.isPending}
                                      aria-label={`Delete transaction ${transaction.id}`}
                                      onClick={() => setPendingVoidTransaction(transaction)}
                                    >
                                      {voidTransactionMutation.isPending
                                        ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                                        : <Trash2 className="mr-1 h-3.5 w-3.5" />}
                                      Delete
                                    </button>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </DialogContent>
        </Dialog>
        <AlertDialog
          open={pendingVoidTransaction !== null}
          onOpenChange={open => {
            if (!open && !voidTransactionMutation.isPending) setPendingVoidTransaction(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this transaction?</AlertDialogTitle>
              <AlertDialogDescription>
                This affects only this transaction. It will remain visible in grey, and its points will be reversed from the customer’s balance and excluded from totals.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={voidTransactionMutation.isPending}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                disabled={voidTransactionMutation.isPending || !pendingVoidTransaction}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={event => {
                  event.preventDefault();
                  if (pendingVoidTransaction) {
                    voidTransactionMutation.mutate({ id: pendingVoidTransaction.id });
                  }
                }}
              >
                {voidTransactionMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Delete transaction
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <AlertDialog
          open={pendingRestoreTransaction !== null}
          onOpenChange={open => {
            if (!open && !restoreTransactionMutation.isPending) setPendingRestoreTransaction(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Restore this transaction?</AlertDialogTitle>
              <AlertDialogDescription>
                This will restore the transaction to the active history and totals, and reapply its original point change to the customer’s balance. Restoring a redemption requires enough points in the customer’s current balance.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={restoreTransactionMutation.isPending}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                disabled={restoreTransactionMutation.isPending || !pendingRestoreTransaction}
                onClick={event => {
                  event.preventDefault();
                  if (pendingRestoreTransaction) {
                    restoreTransactionMutation.mutate({ id: pendingRestoreTransaction.id });
                  }
                }}
              >
                {restoreTransactionMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Restore transaction
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </Layout>
  );
}
