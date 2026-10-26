//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useEffect, useState, useMemo, useRef } from "react";
import { useLocation } from "wouter";
import { getAdminAccessToken, useAuth } from "@/lib/auth";
import { scopeStations, isStationScoped, allowedStationIds } from "@/lib/station-scope";
import { 
  useGetAdminDashboard, 
  getGetAdminDashboardQueryKey,
  getGetAdminAnalyticsQueryKey,
  getGetAdminCustomerTransactionsQueryKey,
  getListAdminCustomersQueryKey,
  useGetStationsSummary,
  getGetStationsSummaryQueryKey,
  useListStations,
  useCorrectAdminTransaction,
} from "@workspace/api-client-react";
import type { AdminTransactionCorrection } from "@workspace/api-client-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Layout } from "@/components/layout";
import { TradingSalesChart } from "@/components/TradingSalesChart";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import {
  Users, Store, Activity, Droplets, AlertTriangle,
  TrendingUp, TrendingDown, User, Fuel, MapPin, Clock,
  Calendar, ChevronDown, Filter, Flame, Zap, Gauge, Trash2, Pencil, Menu, Check,
} from "lucide-react";

// ─── Animated integer span (for inline use) ───────────────────────────────────
function AnimatedInt({ value, className }: { value: number; className?: string }) {
  const animated = useCountUp(value);
  return <p className={className}>{Math.round(animated).toLocaleString()}</p>;
}

// ─── Animated counter hook ────────────────────────────────────────────────────
function useCountUp(target: number, duration = 1100): number {
  const [current, setCurrent] = useState(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    if (target === 0) { setCurrent(0); return; }
    const startTime = performance.now();
    const tick = (now: number) => {
      const t = Math.min((now - startTime) / duration, 1);
      // ease-out cubic
      const eased = 1 - Math.pow(1 - t, 3);
      setCurrent(target * eased);
      if (t < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => { if (rafRef.current !== null) cancelAnimationFrame(rafRef.current); };
  }, [target, duration]);

  return current;
}

// ─── date helpers ────────────────────────────────────────────────────────────
function toYMD(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type DatePreset = "today" | "yesterday" | "7d" | "30d" | "all" | "custom";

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
  return {};
}

const DATE_PRESETS: { key: DatePreset; label: string }[] = [
  { key: "today",     label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d",        label: "7 Days" },
  { key: "30d",       label: "30 Days" },
  { key: "all",       label: "All Time" },
  { key: "custom",    label: "Custom" },
];

const correctionFormSchema = z.object({
  stationId: z.string().min(1, "Choose a station").refine(
    value => Number.isInteger(Number(value)) && Number(value) > 0,
    "Choose a valid station",
  ),
  transactionDate: z.string().refine(value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "Enter a valid date"),
  fuelType: z.enum(["", "unleaded", "diesel", "premium"]),
  amount: z.string().refine(
    value => value.trim() === "" || (Number.isFinite(Number(value)) && Number(value) >= 0),
    "Amount cannot be negative",
  ),
  points: z.string().refine(
    value => /^\d+(\.\d{1,3})?$/.test(value) && Number.isFinite(Number(value)),
    "Enter a non-negative point amount with up to 3 decimals",
  ),
});

type CorrectionFormValues = z.infer<typeof correctionFormSchema>;

function philippinesDateInputValue(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  return new Date(date.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function pointInputValue(value: number): string {
  return String(Math.trunc(Math.abs(value) * 1000) / 1000);
}

// ─── API fetch helpers ────────────────────────────────────────────────────────
async function fetchFeed(params: Record<string, string>) {
  const qs = new URLSearchParams(params).toString();
  const url = `/api/admin/transactions${qs ? `?${qs}` : ""}`;
  const token = (await getAdminAccessToken()) ?? "";
  const res = await fetch(url, {
    headers: { Authorization: token ? `Bearer ${token}` : "" },
  });
  if (!res.ok) throw new Error("Failed to load feed");
  return res.json();
}

async function fetchFuelStats(params: Record<string, string>) {
  const qs = new URLSearchParams(params).toString();
  const url = `/api/admin/fuel-stats${qs ? `?${qs}` : ""}`;
  const token = (await getAdminAccessToken()) ?? "";
  const res = await fetch(url, {
    headers: { Authorization: token ? `Bearer ${token}` : "" },
  });
  if (!res.ok) throw new Error("Failed to load fuel stats");
  return res.json() as Promise<{
    unleaded: number; diesel: number; premium: number;
    unleadedPoints: number; dieselPoints: number; premiumPoints: number;
  }>;
}

function fmtL(v: number) {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M L`;
  if (v >= 1_000)     return `${(v / 1_000).toFixed(2)}K L`;
  return `${v.toFixed(2)} L`;
}

// ─── Fuel KPI card — animated, shows real earned points ──────────────────────
// premiumX1View: when true the card is in "×1 View" — divide stored DB points
// by 2 for display only. Liters always show raw. Unleaded/Diesel never use this.
function FuelCard({
  title, liters, points, icon: Icon, color, accentBg,
  premiumX1View, onToggleView,
}: {
  title: string; liters: number; points: number;
  icon: any; color: string; accentBg: string;
  premiumX1View?: boolean; onToggleView?: () => void;
}) {
  // Liters display: ALWAYS raw — never divide by multiplier
  const animatedLiters = useCountUp(liters);
  // Points display:
  //   - Unleaded / Diesel (premiumX1View undefined): show real DB points as-is
  //   - Premium Actual View (premiumX1View === false): show real DB points as-is
  //   - Premium ×1 View    (premiumX1View === true):  divide DB points by 2 (display only)
  const displayPoints  = premiumX1View === true ? points / 2 : points;
  const animatedPoints = useCountUp(displayPoints);

  return (
    <div className="neumorphic p-2 md:p-6 flex flex-col justify-between h-32 relative overflow-hidden">
      <div className="flex justify-between items-start gap-1 md:gap-0 relative z-10">
        <p className="min-w-0 text-[9px] sm:text-[10px] md:text-sm font-medium text-muted-foreground uppercase tracking-normal md:tracking-wider leading-tight pr-0 md:pr-2">
          {title}
        </p>
        <div className="flex items-center gap-0.5 md:gap-1.5 shrink-0">
          {premiumX1View !== undefined && onToggleView && (
            <button
              onClick={onToggleView}
              className={`text-[8px] md:text-[10px] font-bold px-1 md:px-2 py-0 md:py-0.5 rounded-lg border transition-all ${
                premiumX1View
                  ? "bg-muted text-muted-foreground border-border hover:border-primary hover:text-primary"
                  : "bg-primary text-white border-primary"
              }`}
              title={premiumX1View ? "Showing ×1 View — click for Actual stored pts" : "Showing Actual stored pts — click for ×1 View"}
            >
              {premiumX1View ? "×1 View" : "Actual"}
            </button>
          )}
          <Icon className={`w-3 h-3 md:w-5 md:h-5 ${color}`} />
        </div>
      </div>
      <p className="text-base sm:text-lg md:text-2xl font-black text-foreground relative z-10 leading-tight truncate">
        {fmtL(animatedLiters)}
      </p>
      <p className="text-[8px] sm:text-[9px] md:text-[10px] text-muted-foreground relative z-10 truncate">
        {premiumX1View !== undefined
          ? `${premiumX1View ? "×1 View" : "Actual"} · ${Math.round(animatedPoints).toLocaleString()} pts`
          : `${Math.round(animatedPoints).toLocaleString()} pts total`}
      </p>
      <div className={`absolute -right-2 -bottom-2 md:-right-4 md:-bottom-4 w-12 h-12 md:w-24 md:h-24 rounded-full opacity-[0.06] ${accentBg}`} />
      <Icon className={`absolute -right-2 -bottom-2 md:-right-4 md:-bottom-4 w-12 h-12 md:w-24 md:h-24 opacity-5 ${color}`} />
    </div>
  );
}

// ─── Live Feed ────────────────────────────────────────────────────────────────
function LiveFeed() {
  const [stationDropOpen, setStationDropOpen] = useState(false);
  const [feedStationId, setFeedStationId]     = useState<number | undefined>(undefined);
  const [datePreset, setDatePreset]           = useState<DatePreset>("today");
  const [periodMenuOpen, setPeriodMenuOpen]   = useState(false);
  const periodMenuRef = useRef<HTMLDivElement>(null);
  const periodMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const [customDateFrom, setCustomDateFrom]   = useState("");
  const [customDateTo, setCustomDateTo]       = useState("");
  const [deleteTarget, setDeleteTarget]       = useState<any | null>(null);
  const [correctionTarget, setCorrectionTarget] = useState<any | null>(null);
  const [isDeleting, setIsDeleting]           = useState(false);
  const { token } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  useEffect(() => {
    if (!periodMenuOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!periodMenuRef.current?.contains(event.target as Node)) {
        setPeriodMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPeriodMenuOpen(false);
        periodMenuTriggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [periodMenuOpen]);

  const correctionMutation = useCorrectAdminTransaction({
    request: { headers: token ? { Authorization: `Bearer ${token}` } : {} },
  });
  const correctionForm = useForm<CorrectionFormValues>({
    resolver: zodResolver(correctionFormSchema),
    defaultValues: {
      stationId: "",
      transactionDate: "",
      fuelType: "",
      amount: "",
      points: "",
    },
  });

  const { data: allStationsFeed = [] } = useListStations();
  const stations = scopeStations(allStationsFeed);
  const selectedStation = stations.find(s => s.id === feedStationId);

  const queryParams = useMemo(() => {
    const p: Record<string, string> = { limit: datePreset === "custom" ? "200" : "50" };
    if (feedStationId !== undefined) p.stationId = String(feedStationId);
    const range = datePreset === "custom"
      ? { dateFrom: customDateFrom || undefined, dateTo: customDateTo || undefined }
      : presetRange(datePreset);
    if (range.dateFrom) p.dateFrom = range.dateFrom;
    if (range.dateTo)   p.dateTo   = range.dateTo;
    return p;
  }, [feedStationId, datePreset, customDateFrom, customDateTo]);

  const { data: rawFeed = [], isLoading } = useQuery<any[]>({
    queryKey: ["admin-feed", queryParams],
    queryFn:  () => fetchFeed(queryParams),
    refetchInterval: 30_000,
  });
  // Scoped sub-admin: only show transactions from allowed stations
  const feed = useMemo(() => {
    if (!isStationScoped()) return rawFeed;
    const allowed = new Set(allowedStationIds());
    return rawFeed.filter(tx => allowed.has(tx.stationId));
  }, [rawFeed]);

  async function handleDeleteTransaction() {
    if (!deleteTarget || !token) return;
    setIsDeleting(true);
    try {
      const response = await fetch(`/api/admin/transactions/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Transaction could not be deleted");

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-feed"] }),
        queryClient.invalidateQueries({ queryKey: getGetAdminDashboardQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetStationsSummaryQueryKey() }),
        queryClient.invalidateQueries({ queryKey: ["admin-fuel-stats"] }),
        queryClient.invalidateQueries({ queryKey: getGetAdminAnalyticsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: ["admin-fuel-points-calendar"] }),
        queryClient.invalidateQueries({ queryKey: getListAdminCustomersQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetAdminCustomerTransactionsQueryKey(body.customerId) }),
      ]);

      toast({
        title: "Transaction deleted",
        description: `${deleteTarget.customerName || "Customer"}'s balance was adjusted by ${body.pointsAdjustment > 0 ? "+" : ""}${body.pointsAdjustment} points.`,
      });
      setDeleteTarget(null);
    } catch (error) {
      toast({
        title: "Delete failed",
        description: error instanceof Error ? error.message : "Transaction could not be deleted",
        variant: "destructive",
      });
    } finally {
      setIsDeleting(false);
    }
  }

  function openCorrection(tx: any) {
    correctionForm.reset({
      stationId: String(tx.stationId),
      transactionDate: philippinesDateInputValue(tx.createdAt),
      fuelType: tx.fuelType === "unleaded" || tx.fuelType === "diesel" || tx.fuelType === "premium" ? tx.fuelType : "",
      amount: tx.amount === null || tx.amount === undefined ? "" : String(tx.amount),
      points: pointInputValue(Number(tx.pointsEarned ?? 0)),
    });
    setCorrectionTarget(tx);
  }

  async function handleCorrectTransaction(values: CorrectionFormValues) {
    if (!correctionTarget) return;
    const isEarn = correctionTarget.type === "earn";
    const data: AdminTransactionCorrection = {
      stationId: Number(values.stationId),
      transactionDate: values.transactionDate,
      fuelType: isEarn ? values.fuelType || null : null,
      amount: isEarn && values.amount.trim() !== "" ? Number(values.amount) : null,
      pointsEarned: (isEarn ? 1 : -1) * Number(values.points),
    };

    try {
      const result = await correctionMutation.mutateAsync({
        id: correctionTarget.id,
        data,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-feed"] }),
        queryClient.invalidateQueries({ queryKey: getGetAdminDashboardQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetStationsSummaryQueryKey() }),
        queryClient.invalidateQueries({ queryKey: ["admin-fuel-stats"] }),
        queryClient.invalidateQueries({ queryKey: getGetAdminAnalyticsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: ["admin-fuel-points-calendar"] }),
        queryClient.invalidateQueries({ queryKey: getListAdminCustomersQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetAdminCustomerTransactionsQueryKey(result.customerId) }),
      ]);
      toast({
        title: "Transaction corrected",
        description: `Customer balance adjusted by ${result.pointsAdjustment > 0 ? "+" : ""}${result.pointsAdjustment} points.`,
      });
      setCorrectionTarget(null);
    } catch (error) {
      toast({
        title: "Correction failed",
        description: error instanceof Error ? error.message : "Transaction could not be corrected",
        variant: "destructive",
      });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2 text-[14px]">
        <h2 className="text-2xl font-bold text-foreground">Live Feed</h2>
        <span className="flex items-center gap-1 text-[11px] text-muted-foreground bg-green-100 border border-green-200 rounded-full px-2 py-0.5">
          <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse inline-block" />
          auto-refresh
        </span>
      </div>

      <div className={`neumorphic p-3 flex flex-wrap gap-3 items-end ${periodMenuOpen ? "live-feed-period-filter--open" : ""}`} style={{ transform: "none" }}>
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

        <div className="flex flex-col gap-1">
          <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
            <Calendar size={9} /> Period
          </label>
          <div className="relative" ref={periodMenuRef}>
            <button
              ref={periodMenuTriggerRef}
              type="button"
              aria-label={`Filter live feed by period: ${DATE_PRESETS.find(p => p.key === datePreset)?.label ?? "Date range"}`}
              aria-expanded={periodMenuOpen}
              aria-controls="live-feed-period-options"
              onClick={() => setPeriodMenuOpen(open => !open)}
              className="inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl neumorphic px-3 text-xs font-semibold text-foreground transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              data-testid="feed-period-menu-trigger"
            >
              <Menu className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="shrink-0 whitespace-nowrap">{DATE_PRESETS.find(p => p.key === datePreset)?.label ?? "Date range"}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
            {periodMenuOpen && (
              <div
                id="live-feed-period-options"
                role="group"
                aria-label="Live feed period options"
                className="neumorphic live-feed-period-menu border-none p-1.5"
              >
                <p className="px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Transaction period
                </p>
                {DATE_PRESETS.map(p => (
                  <button
                    key={p.key}
                    type="button"
                    aria-pressed={datePreset === p.key}
                    onClick={() => {
                      setDatePreset(p.key);
                      setPeriodMenuOpen(false);
                      periodMenuTriggerRef.current?.focus();
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      datePreset === p.key
                        ? "bg-primary/10 text-primary"
                        : "text-foreground hover:bg-muted"
                    }`}
                  >
                    {p.label}
                    {datePreset === p.key && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {datePreset === "custom" && (
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="feed-date-from" className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">From</label>
              <Input
                id="feed-date-from"
                type="date"
                value={customDateFrom}
                max={customDateTo || undefined}
                onChange={event => setCustomDateFrom(event.target.value)}
                data-testid="input-feed-date-from"
                className="h-9 w-[150px]"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="feed-date-to" className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">To</label>
              <Input
                id="feed-date-to"
                type="date"
                value={customDateTo}
                min={customDateFrom || undefined}
                onChange={event => setCustomDateTo(event.target.value)}
                data-testid="input-feed-date-to"
                className="h-9 w-[150px]"
              />
            </div>
          </div>
        )}

        {!isLoading && (
          <div className="ml-auto self-end pb-0.5">
            <span className="text-[10px] text-muted-foreground font-medium">
              {feed.length} transaction{feed.length !== 1 ? "s" : ""}
            </span>
            {datePreset === "custom" && feed.length === 200 && (
              <p className="text-[10px] text-muted-foreground">Showing up to 200; narrow the date range for older results.</p>
            )}
          </div>
        )}
      </div>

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
                    ? "bg-green-50/60 border-green-200/60"
                    : "bg-red-50/60 border-red-200/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${isEarn ? "bg-green-500 text-white" : "bg-red-500 text-white"}`}>
                      {isEarn ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                    </div>
                    <span className={`text-xs font-bold shrink-0 ${isEarn ? "text-green-700" : "text-red-600"}`}>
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
                <div className="flex items-center gap-1.5 mb-1.5">
                  <User size={11} className="text-muted-foreground shrink-0" />
                  <span className="text-xs font-semibold text-foreground truncate">{tx.customerName || "—"}</span>
                  {tx.customerPhone && (
                    <span className="text-[11px] text-muted-foreground shrink-0">· {tx.customerPhone}</span>
                  )}
                </div>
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
                <div className="mt-2.5 pt-2 border-t border-current/10 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => openCorrection(tx)}
                    data-testid={`button-correct-transaction-${tx.id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-bold text-primary hover:bg-primary/10 transition-colors"
                  >
                    <Pencil size={12} />
                    Correct
                  </button>
                  <button
                      type="button"
                      onClick={() => setDeleteTarget(tx)}
                      data-testid={`button-delete-transaction-${tx.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-bold text-red-600 hover:bg-red-100/80 transition-colors"
                    >
                      <Trash2 size={12} />
                      Delete
                  </button>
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

      <Dialog
        open={!!correctionTarget}
        onOpenChange={open => {
          if (!open && !correctionMutation.isPending) setCorrectionTarget(null);
        }}
      >
        <DialogContent className="neumorphic border-none sm:max-w-[520px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Correct transaction</DialogTitle>
            <DialogDescription>
              Update its Philippines calendar date, station, and ledger values. The current customer balance is adjusted by the point difference; the original balance snapshot is retained.
            </DialogDescription>
          </DialogHeader>
          <Form {...correctionForm}>
            <form
              onSubmit={correctionForm.handleSubmit(handleCorrectTransaction)}
              className="space-y-4"
            >
              <FormField
                control={correctionForm.control}
                name="stationId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Station</FormLabel>
                    <FormControl>
                      <select
                        {...field}
                        data-testid="select-correction-station"
                        className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                      >
                        <option value="">Select a station</option>
                        {stations.map(station => (
                          <option key={station.id} value={String(station.id)}>{station.name}</option>
                        ))}
                      </select>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={correctionForm.control}
                name="transactionDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Transaction date (Philippines)</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        type="date"
                        data-testid="input-correction-date"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {correctionTarget?.type === "earn" && (
                <>
                  <FormField
                    control={correctionForm.control}
                    name="fuelType"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Fuel type</FormLabel>
                        <FormControl>
                          <select
                            {...field}
                            data-testid="select-correction-fuel-type"
                            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                          >
                            <option value="">Not set</option>
                            <option value="unleaded">Unleaded</option>
                            <option value="diesel">Diesel</option>
                            <option value="premium">Premium</option>
                          </select>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={correctionForm.control}
                    name="amount"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Amount (liters)</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            type="number"
                            min="0"
                            step="0.01"
                            data-testid="input-correction-amount"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </>
              )}
              <FormField
                control={correctionForm.control}
                name="points"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Points (max 3 decimals)</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        type="number"
                        min="0"
                        step="0.001"
                        data-testid="input-correction-points"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter>
                <button
                  type="button"
                  onClick={() => setCorrectionTarget(null)}
                  disabled={correctionMutation.isPending}
                  data-testid="button-cancel-transaction-correction"
                  className="h-9 px-4 rounded-md border border-border text-sm font-medium disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={correctionMutation.isPending || stations.length === 0}
                  data-testid="button-submit-transaction-correction"
                  className="h-9 px-4 rounded-md bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50"
                >
                  {correctionMutation.isPending ? "Saving…" : "Save correction"}
                </button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this transaction?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the {deleteTarget?.type === "earn" ? "earn" : "redemption"} transaction for{" "}
              <span className="font-semibold text-foreground">{deleteTarget?.customerName || "this customer"}</span>.
              Their current point balance will be adjusted by the exact inverse amount. Historical transaction balances will not be changed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeleting}
              onClick={(event) => {
                event.preventDefault();
                void handleDeleteTransaction();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeleting ? "Deleting…" : "Delete transaction"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function Dashboard() {
  const [, setLocation] = useLocation();
  const { isAuthenticated } = useAuth();

  // Premium view: false = Actual (real DB points), true = ×1 View (points ÷ 2 display only)
  const [premiumX1View, setPremiumX1View] = useState(false);

  // Station multi-select: empty set = All Stations
  const [selectedStationIds, setSelectedStationIds] = useState<Set<number>>(new Set());
  const { data: allStationsPrem = [] } = useListStations();
  const stations = scopeStations(allStationsPrem);

  function toggleStation(id: number) {
    setSelectedStationIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function selectAll() { setSelectedStationIds(new Set()); }

  const allSelected = selectedStationIds.size === 0;

  // ── Fuel-cards date + station filter ─────────────────────────────────
  const [fuelPreset, setFuelPreset] = useState<DatePreset>("all");
  const selectedFuelStationLabel = allSelected
    ? "All Stations"
    : selectedStationIds.size === 1
      ? stations.find(station => selectedStationIds.has(station.id))?.name ?? "1 Station"
      : `${selectedStationIds.size} Stations`;
  const selectedFuelPresetLabel = DATE_PRESETS.find(preset => preset.key === fuelPreset)?.label ?? "Date range";
  const [fuelPresetMenuOpen, setFuelPresetMenuOpen] = useState(false);
  const fuelPresetMenuRef = useRef<HTMLDivElement>(null);
  const fuelPresetTriggerRef = useRef<HTMLButtonElement>(null);
  const fuelPresetMobileMenuRef = useRef<HTMLDivElement>(null);
  const fuelPresetMobileTriggerRef = useRef<HTMLButtonElement>(null);

  const focusVisibleFuelPresetTrigger = () => {
    const visibleTrigger = [
      fuelPresetMobileTriggerRef.current,
      fuelPresetTriggerRef.current,
    ].find(trigger => trigger && trigger.getClientRects().length > 0);
    visibleTrigger?.focus();
  };

  const selectFuelPreset = (preset: DatePreset) => {
    setFuelPreset(preset);
  };

  const renderFuelPresetMenu = (menuId: string) => (
    fuelPresetMenuOpen ? (
      <div
        id={menuId}
        role="group"
        aria-label="Fuel sales date and station options"
        className="neumorphic fuel-sales-period-menu border-none p-1.5"
      >
        <p className="px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
          Date range
        </p>
        {DATE_PRESETS.map(p => (
          <button
            key={p.key}
            type="button"
            aria-pressed={fuelPreset === p.key}
            onClick={() => selectFuelPreset(p.key)}
            className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              fuelPreset === p.key
                ? "bg-primary/10 text-primary"
                : "text-foreground hover:bg-muted"
            }`}
          >
            {p.label}
            {fuelPreset === p.key && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
          </button>
        ))}
        <div className="mx-2 my-1 border-t border-border/60" />
        <p className="px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
          Stations
        </p>
        <button
          type="button"
          aria-pressed={allSelected}
          onClick={selectAll}
          className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            allSelected ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted"
          }`}
        >
          <span className="truncate">All Stations</span>
          {allSelected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
        </button>
        {stations.map(station => {
          const selected = selectedStationIds.has(station.id);
          return (
            <button
              key={station.id}
              type="button"
              aria-pressed={selected}
              onClick={() => toggleStation(station.id)}
              className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                selected ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted"
              }`}
            >
              <span className="truncate">{station.name}</span>
              {selected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    ) : null
  );

  useEffect(() => {
    if (!fuelPresetMenuOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Node
        && !fuelPresetMenuRef.current?.contains(target)
        && !fuelPresetMobileMenuRef.current?.contains(target)
      ) {
        setFuelPresetMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setFuelPresetMenuOpen(false);
        focusVisibleFuelPresetTrigger();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [fuelPresetMenuOpen]);

  const fuelQueryParams = useMemo(() => {
    const range = presetRange(fuelPreset);
    const p: Record<string, string> = {};
    if (range.dateFrom) p.from = range.dateFrom;
    if (range.dateTo)   p.to   = range.dateTo;
    if (selectedStationIds.size > 0) {
      p.stationIds = Array.from(selectedStationIds).join(",");
    } else if (isStationScoped()) {
      // Scoped sub-admin: "All Stations" means all *allowed* stations only
      p.stationIds = allowedStationIds().join(",");
    }
    return p;
  }, [fuelPreset, selectedStationIds]);
  const { data: fuelStats, isLoading: loadingFuelStats } = useQuery({
    queryKey:  ["admin-fuel-stats", fuelQueryParams],
    queryFn:   () => fetchFuelStats(fuelQueryParams),
    enabled:   isAuthenticated,
    staleTime: 30_000,
  });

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
        <div className="flex flex-col gap-[18px] md:gap-8">
          <div>
            <h1 className="font-bold text-foreground text-[24px]">Command Center</h1>
            <p className="text-muted-foreground mt-1 text-[12px]">Network performance overview</p>
          </div>

          {/* ── Dashboard KPI cards ──────────────────────────────────── */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-6">
            {loadingDashboard ? (
              Array(6).fill(0).map((_, i) => (
                <Skeleton
                  key={i}
                  className="neumorphic rounded-3xl h-[100px] w-full max-w-[315px] mx-auto md:h-32 md:max-w-none md:mx-0"
                />
              ))
            ) : dashboard ? (
              <>
                <KpiCard title="Total Stations"       value={dashboard.totalStations}           icon={Store}    color="text-blue-500" compactOnMobile onClick={() => setLocation("/stations")} />
                <KpiCard title="Active Customers"      value={dashboard.totalCustomers}           icon={Users}    color="text-green-500" compactOnMobile onClick={() => setLocation("/customers")} />
                <KpiCard title="Transactions Today"    value={dashboard.totalTransactionsToday}   icon={Activity} color="text-primary" compactOnMobile onClick={() => setLocation("/transactions")} />
                <KpiCard title="Points Issued"         value={dashboard.totalPointsIssued}        icon={Droplets} color="text-orange-500" compactOnMobile />
                <KpiCard title="Redeem"                value={dashboard.totalPointsRedeemed}   icon={TrendingDown} color="text-red-500" compactOnMobile onClick={() => setLocation("/transactions?type=redeem")} />
                <KpiCard title={"Duplicate points\nApprove"} titleClassName="md:text-sm font-medium text-muted-foreground uppercase tracking-wider text-[10px]" value={dashboard.pendingEarnApprovals ?? 0} icon={Check} color="text-green-500" compactOnMobile onClick={() => setLocation("/approvals")} />
              </>
            ) : null}
          </div>
        </div>

        {/* ── Fuel Sales KPI cards with date + station filter ──────── */}
        <div className={`flex flex-col gap-3 ${fuelPresetMenuOpen ? "fuel-sales-period-section--menu-open" : ""}`}>
          {/* Row 1: section header */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-xl font-bold text-foreground">Fuel Sales</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Liters sold by fuel type</p>
            </div>
            <div className="relative md:hidden fuel-sales-period-mobile-menu" ref={fuelPresetMobileMenuRef}>
              <button
                ref={fuelPresetMobileTriggerRef}
                type="button"
                aria-label={`Fuel sales filters: ${selectedFuelPresetLabel}, ${selectedFuelStationLabel}`}
                aria-expanded={fuelPresetMenuOpen}
                aria-controls="fuel-sales-period-options-mobile"
                title={`${selectedFuelPresetLabel} · ${selectedFuelStationLabel}`}
                onClick={() => setFuelPresetMenuOpen(open => !open)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl neumorphic text-foreground transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                data-testid="fuel-sales-period-menu-trigger-mobile"
              >
                <Menu className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </button>
              {renderFuelPresetMenu("fuel-sales-period-options-mobile")}
            </div>
          </div>

          {/* Row 2: combined date and station filters */}
          <div className={`hidden md:flex items-center gap-2 flex-wrap ${fuelPresetMenuOpen ? "fuel-sales-period-row--menu-open" : ""}`}>
              <div className="relative hidden md:block" ref={fuelPresetMenuRef}>
                <button
                  ref={fuelPresetTriggerRef}
                  type="button"
                  aria-label={`Fuel sales filters: ${selectedFuelPresetLabel}, ${selectedFuelStationLabel}`}
                  aria-expanded={fuelPresetMenuOpen}
                  aria-controls="fuel-sales-period-options-desktop"
                  onClick={() => setFuelPresetMenuOpen(open => !open)}
                  className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl neumorphic px-3 text-xs font-bold text-foreground transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  data-testid="fuel-sales-period-menu-trigger"
                >
                  <Menu className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="shrink-0 whitespace-nowrap">{selectedFuelPresetLabel}</span>
                  <span className="text-muted-foreground/70" aria-hidden="true">·</span>
                  <span className="max-w-[140px] truncate text-muted-foreground">{selectedFuelStationLabel}</span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
                {renderFuelPresetMenu("fuel-sales-period-options-desktop")}
              </div>
          </div>

          {/* 3 cards */}
          <div className="grid grid-cols-3 gap-2 md:gap-6">
            {loadingFuelStats ? (
              Array(3).fill(0).map((_, i) => <Skeleton key={i} className="h-32 neumorphic rounded-3xl" />)
            ) : (
              <>
                <FuelCard
                  title="Premium Sales"
                  liters={fuelStats?.premium ?? 0}
                  points={fuelStats?.premiumPoints ?? 0}
                  icon={Flame}
                  color="text-red-500"
                  accentBg="bg-red-500"
                  premiumX1View={premiumX1View}
                  onToggleView={() => setPremiumX1View(v => !v)}
                />
                <FuelCard
                  title="Unleaded Sales"
                  liters={fuelStats?.unleaded ?? 0}
                  points={fuelStats?.unleadedPoints ?? 0}
                  icon={Zap}
                  color="text-green-500"
                  accentBg="bg-green-500"
                />
                <FuelCard
                  title="Diesel Sales"
                  liters={fuelStats?.diesel ?? 0}
                  points={fuelStats?.dieselPoints ?? 0}
                  icon={Gauge}
                  color="text-amber-500"
                  accentBg="bg-amber-500"
                />
              </>
            )}
          </div>
        </div>

        {/* ── Sales Trend chart (full-width, Chart.js trading style) ── */}
        <div className="neumorphic p-6 flex flex-col gap-4">
          <div>
            <h2 className="text-lg font-bold text-foreground">Sales Trend Over Time</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Monthly network fuel sales · hover for fuel and station details</p>
          </div>

          {loadingDashboard ? (
            <Skeleton className="h-[470px] w-full rounded-2xl" />
          ) : (
            <TradingSalesChart
              data={dashboard?.monthlySalesHistory ?? []}
              currentMonth={dashboard?.currentMonth ?? toYMD(new Date()).slice(0, 7)}
            />
          )}
        </div>

        {/* ── Station Performance ───────────────────────────────────── */}
        <div className="flex flex-col gap-8">
          <div className="flex flex-col gap-6">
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
                      <AnimatedInt value={station.totalCustomers} className="text-xl font-bold" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">Tx Today</p>
                      <AnimatedInt value={station.transactionsToday} className="text-xl font-bold text-primary" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>
      </div>
    </Layout>
  );
}

// ─── Original KPI card — animated ────────────────────────────────────────────
function KpiCard({ title, titleClassName: customTitleClassName, value, icon: Icon, color, compactOnMobile = false, onClick }: { title: string; titleClassName?: string; value: number | string; icon: any; color: string; compactOnMobile?: boolean; onClick?: () => void }) {
  const num = typeof value === "number" ? value : 0;
  const animated = useCountUp(num);
  const display = typeof value === "number" ? Math.round(animated).toLocaleString() : value;
  const hasSixDigitValue = display.replace(/\D/g, "").length >= 6;
  const valueClassName = hasSixDigitValue
    ? "text-xl md:text-2xl"
    : compactOnMobile
      ? "text-2xl md:text-3xl"
      : "text-3xl";
  const valueStyle = hasSixDigitValue
    ? { fontSize: "clamp(0.875rem, 10cqi, 1.875rem)" }
    : undefined;
  const containerStyle = compactOnMobile
    ? { containerType: "inline-size" as const }
    : undefined;
  const className = `neumorphic flex flex-col justify-between relative overflow-hidden ${compactOnMobile ? "h-[100px] w-full max-w-[315px] mx-auto p-4 md:h-32 md:w-full md:max-w-none md:mx-0 md:p-6" : "h-32 p-6"}`;
  const titleClassName = customTitleClassName ?? `${compactOnMobile ? "text-xs md:text-sm" : "text-sm"} font-medium text-muted-foreground uppercase tracking-wider`;
  const content = (
    <>
      <div className="flex justify-between items-start relative z-10">
        <p className={`${titleClassName} ${title.includes("\n") ? "whitespace-pre-line" : ""}`}>{title}</p>
        <Icon className={`w-5 h-5 ${color}`} />
      </div>
      <p
        className={`${valueClassName} relative z-10 min-w-0 max-w-full whitespace-nowrap font-bold text-foreground ${hasSixDigitValue ? "overflow-hidden text-ellipsis tabular-nums" : ""}`}
        style={valueStyle}
      >
        {display}
      </p>
      <Icon className={`absolute -right-4 -bottom-4 w-24 h-24 opacity-5 ${color}`} />
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={`${title}: ${display}. View ${title.toLowerCase()}`}
        data-testid={`card-dashboard-${title.toLowerCase().replace(/\s+/g, "-")}`}
        className={`${className} cursor-pointer text-left text-inherit transition-shadow hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2`}
        style={containerStyle}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={className} style={containerStyle}>
      {content}
    </div>
  );
}
