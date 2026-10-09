//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useMemo, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "wouter";
import { Layout } from "@/components/layout";
import { useQuery } from "@tanstack/react-query";
import { getAdminToken } from "@/lib/auth";
import { ArrowLeft, ArrowDownCircle, ChevronDown, Check, Users, Menu } from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────
interface RedemptionRow {
  id: number;
  createdAt: string;
  customerId: number;
  customerName: string | null;
  customerPhone: string | null;
  pointsRedeemed: number;
  balanceAfter: number;
  stationId: number;
  stationName: string | null;
  staffName: string | null;
}
interface RedemptionsResponse {
  rows: RedemptionRow[];
  totals: { totalPointsRedeemed: number; totalCount: number; uniqueCustomers: number };
  stationList: { id: number; name: string }[];
}

// ─── Formatters ───────────────────────────────────────────────────────────────
function fmtPts(v: number): string {
  return v.toLocaleString(undefined, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
}
function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", hour12: true,
  });
}

// ─── Business-date helpers (1:00 PM PH cutoff) ────────────────────────────────
// Business day D = (D-1) 13:00 PH → D 12:59:59 PH. At/after 1 PM PH, the active
// business date rolls forward to tomorrow's calendar date. The server maps each
// business-date string to its exact UTC window, so we only compute date strings.
function phNow(): Date {
  return new Date(Date.now() + 8 * 3_600_000); // shift to UTC+8, read via getUTC*
}
function toDateStr(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}
function currentBusinessDate(): string {
  const ph = phNow();
  if (ph.getUTCHours() >= 13) {
    return toDateStr(new Date(ph.getTime() + 86_400_000));
  }
  return toDateStr(ph);
}
function shiftDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return toDateStr(new Date(Date.UTC(y, m - 1, d + days)));
}

type Preset = "today" | "yesterday" | "weekly" | "monthly" | "yearly" | "custom";
const PRESETS: { key: Preset; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "weekly", label: "Weekly" },
  { key: "monthly", label: "Monthly" },
  { key: "yearly", label: "Yearly" },
  { key: "custom", label: "Custom" },
];

function presetRange(p: Preset): { from: string; to: string } {
  const bd = currentBusinessDate();
  switch (p) {
    case "today":     return { from: bd, to: bd };
    case "yesterday": { const y = shiftDateStr(bd, -1); return { from: y, to: y }; }
    case "weekly":    return { from: shiftDateStr(bd, -6), to: bd };
    case "monthly":   return { from: shiftDateStr(bd, -29), to: bd };
    case "yearly":    return { from: shiftDateStr(bd, -364), to: bd };
    default:          return { from: bd, to: bd };
  }
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function Redemptions() {
  const [, setLocation] = useLocation();
  const [preset, setPreset] = useState<Preset>("today");
  const [periodMenuOpen, setPeriodMenuOpen] = useState(false);
  const periodMenuRef = useRef<HTMLDivElement>(null);
  const periodTriggerRef = useRef<HTMLButtonElement>(null);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");

  // Station multi-select: empty set = All Stations
  const [selectedStations, setSelectedStations] = useState<Set<number>>(new Set());
  const [dropOpen, setDropOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [dropPos, setDropPos] = useState({ top: 0, left: 0, width: 240 });

  const openDropdown = () => {
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setDropPos({
        top: rect.bottom + window.scrollY + 6,
        left: rect.left + window.scrollX,
        width: Math.max(rect.width, 240),
      });
    }
    setDropOpen(o => !o);
  };

  useEffect(() => {
    if (!dropOpen) return;
    const handler = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!triggerRef.current?.contains(t) && !menuRef.current?.contains(t)) setDropOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [dropOpen]);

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

  const { from, to } = useMemo(() => {
    if (preset === "custom" && customFrom && customTo) return { from: customFrom, to: customTo };
    return presetRange(preset);
  }, [preset, customFrom, customTo]);

  const stationIdsParam = useMemo(
    () => (selectedStations.size ? [...selectedStations].sort((a, b) => a - b).join(",") : ""),
    [selectedStations],
  );

  const { data, isLoading, isError } = useQuery<RedemptionsResponse>({
    queryKey: ["admin-redemptions", from, to, stationIdsParam],
    queryFn: async () => {
      const token = getAdminToken();
      const params = new URLSearchParams({ from, to });
      if (stationIdsParam) params.set("stationIds", stationIdsParam);
      const r = await fetch(`/api/admin/redemptions?${params.toString()}`, {
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        cache: "no-store",
      });
      if (!r.ok) throw new Error(`Failed to load redemptions (${r.status})`);
      return r.json();
    },
    refetchOnWindowFocus: false,
  });

  const stationList = data?.stationList ?? [];
  const rows = data?.rows ?? [];
  const totals = data?.totals;

  const toggleStation = (id: number) => {
    setSelectedStations(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const selectPreset = (next: Preset) => {
    setPreset(next);
    setPeriodMenuOpen(false);
    periodTriggerRef.current?.focus();
  };

  const stationLabel =
    selectedStations.size === 0
      ? "All Stations"
      : selectedStations.size === 1
      ? stationList.find(s => selectedStations.has(s.id))?.name ?? "1 station"
      : `${selectedStations.size} stations`;

  // Server-computed over the full filtered set (not just the visible page)
  const uniqueCustomers = totals?.uniqueCustomers ?? 0;

  return (
    <Layout>
      <div className="flex flex-col gap-6">
        {/* Header */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => setLocation("/analytics")}
            className="neumorphic w-11 h-11 rounded-2xl flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors shrink-0"
            aria-label="Back to Analytics"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-3xl font-bold text-foreground">Points Redeemed</h1>
            <p className="text-muted-foreground mt-1">
              Mobile-web SMS-verified redemptions · business day cutoff 1:00 PM
            </p>
          </div>
        </div>

        {/* ── Filters ──────────────────────────────────────────────────── */}
        <div className={`neumorphic p-5 flex flex-wrap gap-4 items-end ${periodMenuOpen ? "analytics-period-filter--menu-open" : ""}`} style={{ transform: "none" }}>
          {/* Station multi-select */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Stations</label>
            <div className="relative">
              <button
                ref={triggerRef}
                onClick={openDropdown}
                className={`flex items-center gap-2 h-11 px-4 rounded-2xl text-sm font-semibold min-w-[200px] justify-between transition-all ${
                  selectedStations.size > 0 ? "bg-primary text-white shadow-md" : "neumorphic text-foreground"
                }`}
              >
                <span>{stationLabel}</span>
                <ChevronDown className={`w-4 h-4 transition-transform ${dropOpen ? "rotate-180" : ""} ${selectedStations.size > 0 ? "text-white/70" : "text-muted-foreground"}`} />
              </button>

              {dropOpen && createPortal(
                <div
                  ref={menuRef}
                  style={{ position: "absolute", top: dropPos.top, left: dropPos.left, minWidth: dropPos.width, zIndex: 9999 }}
                  className="bg-background border border-border/40 rounded-2xl shadow-2xl"
                >
                  <div className="max-h-72 overflow-y-auto py-1.5 rounded-2xl">
                    <button
                      onClick={() => setSelectedStations(new Set())}
                      className={`flex items-center justify-between gap-3 px-4 py-2.5 mx-1.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                        selectedStations.size === 0 ? "bg-primary text-white" : "text-foreground hover:bg-muted"
                      }`}
                      style={{ width: "calc(100% - 12px)" }}
                    >
                      <span>All Stations</span>
                      {selectedStations.size === 0 && <Check className="w-4 h-4 shrink-0" />}
                    </button>

                    {stationList.length > 0 && <div className="my-1.5 mx-4 border-t border-border/40" />}

                    {stationList.map(st => {
                      const checked = selectedStations.has(st.id);
                      return (
                        <button
                          key={st.id}
                          onClick={() => toggleStation(st.id)}
                          className={`flex items-center gap-3 px-4 py-2.5 mx-1.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                            checked ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted"
                          }`}
                          style={{ width: "calc(100% - 12px)" }}
                        >
                          <span className={`w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 ${
                            checked ? "bg-primary border-primary" : "border-muted-foreground/40"
                          }`}>
                            {checked && <Check className="w-3 h-3 text-white" />}
                          </span>
                          <span>{st.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>,
                document.body
              )}
            </div>
          </div>

          {/* Period presets */}
          <div className="flex flex-col gap-1 sm:gap-1.5">
            <label className="text-[10px] sm:text-xs font-bold text-muted-foreground uppercase tracking-wider">Period</label>
            <div className="relative" ref={periodMenuRef}>
              <button
                ref={periodTriggerRef}
                type="button"
                aria-label={`Filter redemptions by period: ${PRESETS.find(p => p.key === preset)?.label ?? "Period"}`}
                aria-expanded={periodMenuOpen}
                aria-controls="redemptions-period-options"
                onClick={() => setPeriodMenuOpen(open => !open)}
                className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-2xl neumorphic px-3 sm:px-4 text-sm font-semibold text-foreground transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                data-testid="redemptions-period-menu-trigger"
              >
                <Menu className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="max-w-[170px] truncate">{PRESETS.find(p => p.key === preset)?.label ?? "Period"}</span>
                <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${periodMenuOpen ? "rotate-180" : ""}`} aria-hidden="true" />
              </button>
              {periodMenuOpen && (
                <div
                  id="redemptions-period-options"
                  role="group"
                  aria-label="Redemptions period options"
                  className="neumorphic analytics-period-menu border-none p-1.5"
                >
                  <p className="px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Redemptions period
                  </p>
                  {PRESETS.map(p => (
                    <button
                      key={p.key}
                      type="button"
                      aria-pressed={preset === p.key}
                      onClick={() => selectPreset(p.key)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                        preset === p.key
                          ? "bg-primary/10 text-primary"
                          : "text-foreground hover:bg-muted"
                      }`}
                    >
                      <span className="truncate">{p.label}</span>
                      {preset === p.key && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Custom range */}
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

        {/* ── Summary strip ─────────────────────────────────────────────── */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="neumorphic p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl neumorphic-inset flex items-center justify-center shrink-0 text-amber-500">
              <ArrowDownCircle className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Points Redeemed</p>
              <p className="text-2xl font-black text-foreground leading-tight truncate">{fmtPts(totals?.totalPointsRedeemed ?? 0)}</p>
            </div>
          </div>
          <div className="neumorphic p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl neumorphic-inset flex items-center justify-center shrink-0 text-primary">
              <ArrowDownCircle className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Redemptions</p>
              <p className="text-2xl font-black text-foreground leading-tight truncate">{(totals?.totalCount ?? 0).toLocaleString()}</p>
            </div>
          </div>
          <div className="neumorphic p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl neumorphic-inset flex items-center justify-center shrink-0 text-blue-500">
              <Users className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Unique Customers</p>
              <p className="text-2xl font-black text-foreground leading-tight truncate">{uniqueCustomers.toLocaleString()}</p>
            </div>
          </div>
        </div>

        {/* ── Table ─────────────────────────────────────────────────────── */}
        <div className="neumorphic rounded-3xl overflow-hidden">
          {isLoading ? (
            <div className="h-64 flex items-center justify-center">
              <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : isError ? (
            <div className="h-64 flex flex-col items-center justify-center text-muted-foreground">
              <p className="font-semibold">Failed to load redemptions</p>
              <p className="text-xs mt-1">Please try again</p>
            </div>
          ) : rows.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-muted-foreground">
              <ArrowDownCircle className="w-12 h-12 mb-3 opacity-20" />
              <p className="font-semibold">No redemptions in this period</p>
              <p className="text-xs mt-1">Try adjusting the filters</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left border-b border-border/40">
                    <th className="px-5 py-4 text-xs font-bold uppercase tracking-wider text-muted-foreground whitespace-nowrap">Date & Time</th>
                    <th className="px-5 py-4 text-xs font-bold uppercase tracking-wider text-muted-foreground whitespace-nowrap">Customer</th>
                    <th className="px-5 py-4 text-xs font-bold uppercase tracking-wider text-muted-foreground whitespace-nowrap">Number</th>
                    <th className="px-5 py-4 text-xs font-bold uppercase tracking-wider text-muted-foreground whitespace-nowrap text-right">Points Redeemed</th>
                    <th className="px-5 py-4 text-xs font-bold uppercase tracking-wider text-muted-foreground whitespace-nowrap text-right">Balance Points</th>
                    <th className="px-5 py-4 text-xs font-bold uppercase tracking-wider text-muted-foreground whitespace-nowrap">Station</th>
                    <th className="px-5 py-4 text-xs font-bold uppercase tracking-wider text-muted-foreground whitespace-nowrap">Staff</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.id} className="border-b border-border/20 last:border-b-0 hover:bg-muted/30 transition-colors">
                      <td className="px-5 py-3.5 whitespace-nowrap font-medium text-foreground">{fmtDateTime(r.createdAt)}</td>
                      <td className="px-5 py-3.5 whitespace-nowrap font-semibold text-foreground">{r.customerName ?? "—"}</td>
                      <td className="px-5 py-3.5 whitespace-nowrap text-muted-foreground font-medium">{r.customerPhone ?? "—"}</td>
                      <td className="px-5 py-3.5 whitespace-nowrap text-right font-black text-amber-600">{fmtPts(r.pointsRedeemed)}</td>
                      <td className="px-5 py-3.5 whitespace-nowrap text-right font-bold text-foreground">{fmtPts(r.balanceAfter)}</td>
                      <td className="px-5 py-3.5 whitespace-nowrap font-medium text-foreground">{r.stationName ?? "—"}</td>
                      <td className="px-5 py-3.5 whitespace-nowrap text-muted-foreground font-medium">{r.staffName ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
                {rows.length > 1 && (
                  <tfoot>
                    <tr className="border-t-2 border-border/40 bg-muted/20">
                      <td className="px-5 py-4 font-bold text-foreground" colSpan={3}>
                        Total ({(totals?.totalCount ?? rows.length).toLocaleString()} redemptions)
                      </td>
                      <td className="px-5 py-4 text-right font-black text-amber-600">{fmtPts(totals?.totalPointsRedeemed ?? 0)}</td>
                      <td colSpan={3} />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </div>

        {rows.length >= 1000 && (
          <p className="text-xs text-muted-foreground text-center">
            Showing the most recent 1,000 redemptions. Narrow the date range to see older records.
          </p>
        )}
      </div>
    </Layout>
  );
}
