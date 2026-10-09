//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useEffect, useCallback } from "react";
import { useLocation } from "wouter";
import { Layout } from "@/components/layout";
import { useAuth } from "@/lib/auth";
import { scopeStations } from "@/lib/station-scope";
import { getAdminToken } from "@/lib/auth";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from "recharts";
import { Edit2, X, Check, TrendingUp, Download, Loader2, AlertTriangle, RefreshCw } from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────

interface TankSettings {
  unleadedLimit: number;
  dieselLimit: number;
  premiumLimit: number;
}

interface StationOverview {
  stationId: number;
  stationName: string;
  tankSettings: TankSettings;
  currentLevels: Record<string, number | null>;
  lastUpdated: Record<string, string | null>;
}

interface ChartRow {
  shiftDate: string;
  shift: string;
  fuelType: string;
  actualEnding: number;
  sales: number;
  variance: number;
}

// ── Colors & constants ────────────────────────────────────────────────────────

const FUEL_CFG = [
  { id: "unleaded", label: "Unleaded", identityColor: "#22c55e" },
  { id: "diesel",   label: "Diesel",   identityColor: "#eab308" },
  { id: "premium",  label: "Premium",  identityColor: "#ef4444" },
] as const;
type FuelId = "unleaded" | "diesel" | "premium";

function levelStatusColor(level: number | null): string {
  if (level === null) return "#9CA3AF";
  if (level >= 4000) return "#22c55e";
  if (level >= 2000) return "#eab308";
  return "#ef4444";
}

function levelStatusLabel(level: number | null): string {
  if (level === null) return "No Data";
  if (level >= 4000) return "Good";
  if (level >= 2000) return "Low";
  return "Critical";
}

function getLimit(ts: TankSettings, ft: FuelId): number {
  if (ft === "unleaded") return ts.unleadedLimit;
  if (ft === "diesel")   return ts.dieselLimit;
  return ts.premiumLimit;
}

// ── Circular gauge ────────────────────────────────────────────────────────────

function CircularGauge({
  label, value, limit, identityColor, onClick, index = 0,
}: {
  label: string; value: number | null; limit: number;
  identityColor: string; onClick: () => void; index?: number;
}) {
  const pct = value !== null ? Math.min(Math.max(value / limit, 0), 1) : 0;
  const r = 38;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - pct);
  const sc = levelStatusColor(value);
  const sl = levelStatusLabel(value);

  return (
    <button
      onClick={onClick}
      className="flex flex-col items-center gap-1.5 p-2 sm:p-3 rounded-2xl hover:bg-background/60 hover:scale-[1.04] transition-[transform,background-color] duration-300 cursor-pointer group w-full"
      title={`View 30-day chart for ${label}`}
      style={{
        animation: 'gauge-entrance 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) both',
        animationDelay: `${index * 130}ms`,
      }}
    >
      <svg viewBox="0 0 96 96" className="w-full h-auto max-w-[110px]">
        {/* Outer identity ring */}
        <circle cx="48" cy="48" r="46" fill="none" stroke={identityColor} strokeWidth="2.5" opacity="0.35" />
        {/* Track */}
        <circle cx="48" cy="48" r={r} fill="none" stroke="rgba(0,0,0,0.08)" strokeWidth="9" />
        {/* Progress arc */}
        <circle
          cx="48" cy="48" r={r} fill="none"
          stroke={sc} strokeWidth="9"
          strokeDasharray={circ} strokeDashoffset={offset}
          strokeLinecap="round"
          transform="rotate(-90 48 48)"
          style={{ transition: "stroke-dashoffset 0.6s ease, stroke 0.4s ease" }}
        />
        {/* Centre % */}
        <text x="48" y="44" textAnchor="middle" fontSize="13" fontWeight="700" fill="currentColor" className="fill-foreground">
          {value !== null ? `${Math.round(pct * 100)}%` : "—"}
        </text>
        {/* Centre liters */}
        <text x="48" y="58" textAnchor="middle" fontSize="9" fill="#9CA3AF">
          {value !== null ? `${Math.round(value)}L` : "no data"}
        </text>
      </svg>

      <div className="text-center">
        <div className="flex items-center gap-1.5 justify-center">
          <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: identityColor }} />
          <span className="text-xs font-bold text-foreground uppercase tracking-wider">{label}</span>
        </div>
        <span className="text-xs font-semibold mt-0.5 block" style={{ color: sc }}>{sl}</span>
      </div>

      <div className="text-[10px] text-muted-foreground group-hover:text-primary transition-colors flex items-center gap-1">
        <TrendingUp className="w-3 h-3" /> 30-day chart
      </div>
    </button>
  );
}

// ── Chart tooltip ─────────────────────────────────────────────────────────────

function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="neumorphic rounded-2xl p-3 text-xs bg-background shadow-xl min-w-[140px]">
      <p className="font-bold text-foreground mb-1.5 border-b border-border/40 pb-1">{label}</p>
      {payload.map((p: any, i: number) => (
        <div key={i} className="flex items-center justify-between gap-3 py-0.5">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: p.color }} />
            <span className="text-muted-foreground">{p.name}</span>
          </span>
          <span className="font-bold text-foreground">{Number(p.value).toFixed(1)}L</span>
        </div>
      ))}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function FuelLevelDashboard() {
  const [, setLocation] = useLocation();
  const { isAuthenticated, token } = useAuth();

  const [overview, setOverview] = useState<StationOverview[]>([]);
  const [loading, setLoading] = useState(true);

  // Edit tank limits state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editLimits, setEditLimits] = useState<TankSettings>({ unleadedLimit: 6000, dieselLimit: 6000, premiumLimit: 6000 });
  const [savingLimits, setSavingLimits] = useState(false);

  // Chart modal state
  const [chartModal, setChartModal] = useState<{ stationId: number; stationName: string; fuelType: FuelId } | null>(null);
  const [chartData, setChartData] = useState<ChartRow[]>([]);
  const [chartLoading, setChartLoading] = useState(false);

  const authHeaders = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  useEffect(() => {
    if (!isAuthenticated) setLocation("/login");
  }, [isAuthenticated, setLocation]);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/admin/fuel-levels/overview", { headers: authHeaders });
      if (r.ok) setOverview(scopeStations(await r.json()));
    } catch { /* ignore */ }
    setLoading(false);
  }, [token]);

  useEffect(() => { if (isAuthenticated) fetchOverview(); }, [isAuthenticated, fetchOverview]);

  const startEdit = (s: StationOverview) => {
    setEditingId(s.stationId);
    setEditLimits({ ...s.tankSettings });
  };

  const saveEdit = async (stationId: number) => {
    setSavingLimits(true);
    try {
      const r = await fetch(`/api/admin/tank-settings/${stationId}`, {
        method: "PUT", headers: authHeaders,
        body: JSON.stringify(editLimits),
      });
      if (r.ok) {
        setOverview(prev => prev.map(s =>
          s.stationId === stationId ? { ...s, tankSettings: { ...editLimits } } : s
        ));
        setEditingId(null);
      }
    } catch { /* ignore */ }
    setSavingLimits(false);
  };

  const openChart = async (stationId: number, stationName: string, fuelType: FuelId) => {
    setChartModal({ stationId, stationName, fuelType });
    setChartLoading(true);
    setChartData([]);
    try {
      const r = await fetch(
        `/api/admin/fuel-levels/station/${stationId}/chart?fuelType=${fuelType}`,
        { headers: authHeaders }
      );
      if (r.ok) setChartData(await r.json());
    } catch { /* ignore */ }
    setChartLoading(false);
  };

  const exportCSV = (stationId?: number) => {
    const url = `/api/admin/fuel-levels/export${stationId ? `?stationId=${stationId}` : ""}`;
    window.open(url, "_blank");
  };

  // Build chart series data
  const chartSeries = (() => {
    if (!chartData.length) return [];
    const map = new Map<string, { label: string; value: number }>();
    for (const row of chartData) {
      const key = `${row.shiftDate} ${row.shift.split("-")[0]}`;
      if (!map.has(key)) map.set(key, { label: key, value: row.actualEnding });
      else map.get(key)!.value = row.actualEnding; // take last entry per key
    }
    return Array.from(map.values());
  })();

  const chartFuelColor = chartModal ? FUEL_CFG.find(f => f.id === chartModal.fuelType)?.identityColor ?? "#22c55e" : "#22c55e";

  if (!isAuthenticated) return null;

  return (
    <Layout>
      <div className="flex flex-col gap-8">

        {/* ── Header ─────────────────────────────────────────────────────── */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-bold text-foreground text-[24px]">Fuel Level Dashboard</h1>
            <p className="text-muted-foreground mt-1 text-[12px]">Real-time tank levels across all stations</p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={fetchOverview}
              className="flex items-center gap-2 px-4 py-2.5 rounded-2xl neumorphic font-semibold text-muted-foreground hover:text-foreground transition-colors text-[12px]"
            >
              <RefreshCw className="w-4 h-4" /> Refresh
            </button>
            <button
              onClick={() => exportCSV()}
              className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-primary text-primary-foreground font-bold primary-glow text-[12px]"
            >
              <Download className="w-4 h-4" /> Export All
            </button>
          </div>
        </div>

        {/* ── Color legend ────────────────────────────────────────────────── */}
        <div className="neumorphic p-4 rounded-2xl flex flex-wrap gap-6 text-xs font-semibold">
          <span className="text-muted-foreground font-bold uppercase tracking-wider mr-2">Level Status:</span>
          {[
            { label: "Good (4000–6000L)", color: "#22c55e" },
            { label: "Low (2000–3999L)", color: "#eab308" },
            { label: "Critical (≤1999L)", color: "#ef4444" },
          ].map(x => (
            <div key={x.label} className="flex items-center gap-1.5">
              <div className="w-3 h-3 rounded-full" style={{ backgroundColor: x.color }} />
              {x.label}
            </div>
          ))}
        </div>

        {/* ── Station cards ───────────────────────────────────────────────── */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-10 h-10 animate-spin text-primary" />
          </div>
        ) : overview.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-3">
            <AlertTriangle className="w-10 h-10 opacity-40" />
            <p className="font-semibold">No stations found</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {overview.map(s => (
              <div key={s.stationId} className="neumorphic rounded-3xl overflow-hidden">

                {/* Card header */}
                <div className="px-6 pt-5 pb-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full neumorphic-inset flex items-center justify-center text-primary font-bold text-lg">
                      {s.stationName.charAt(0)}
                    </div>
                    <div>
                      <h3 className="font-bold text-foreground leading-tight">{s.stationName}</h3>
                      <p className="text-xs text-muted-foreground">
                        {Object.values(s.currentLevels).every(v => v === null) ? "No readings yet" : "Click gauge for chart"}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => exportCSV(s.stationId)}
                    className="w-8 h-8 rounded-xl neumorphic flex items-center justify-center text-muted-foreground hover:text-primary transition-colors"
                    title="Export station data"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                </div>

                {/* Gauges */}
                <div className="grid grid-cols-3 gap-2 sm:gap-3 px-3 pb-4">
                  {FUEL_CFG.map((ft, i) => (
                    <CircularGauge
                      key={ft.id}
                      index={i}
                      label={ft.label}
                      value={s.currentLevels[ft.id] ?? null}
                      limit={getLimit(s.tankSettings, ft.id)}
                      identityColor={ft.identityColor}
                      onClick={() => openChart(s.stationId, s.stationName, ft.id)}
                    />
                  ))}
                </div>

                {/* Tank limits editor */}
                <div className="border-t border-border/30 px-5 py-4">
                  {editingId === s.stationId ? (
                    <div className="space-y-3">
                      <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">Edit Tank Limits (L)</p>
                      {FUEL_CFG.map(ft => (
                        <div key={ft.id} className="flex items-center gap-3">
                          <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: ft.identityColor }} />
                          <span className="text-xs font-semibold text-foreground w-20 shrink-0">{ft.label}</span>
                          <input
                            type="number"
                            value={editLimits[`${ft.id}Limit` as keyof TankSettings]}
                            onChange={e => setEditLimits(prev => ({ ...prev, [`${ft.id}Limit`]: Number(e.target.value) }))}
                            className="flex-1 h-9 px-3 rounded-xl neumorphic-inset border-none bg-background text-foreground font-bold text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                            min="100" step="100"
                          />
                        </div>
                      ))}
                      <div className="flex gap-2 pt-1">
                        <button
                          onClick={() => saveEdit(s.stationId)}
                          disabled={savingLimits}
                          className="flex-1 h-9 rounded-xl bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          {savingLimits ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Check className="w-4 h-4" /> Save</>}
                        </button>
                        <button
                          onClick={() => setEditingId(null)}
                          className="flex-1 h-9 rounded-xl neumorphic text-xs font-bold text-muted-foreground flex items-center justify-center gap-1.5"
                        >
                          <X className="w-4 h-4" /> Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between">
                      <div className="flex gap-4 text-xs text-muted-foreground">
                        {FUEL_CFG.map(ft => (
                          <span key={ft.id} className="flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: ft.identityColor }} />
                            {getLimit(s.tankSettings, ft.id).toLocaleString()}L
                          </span>
                        ))}
                      </div>
                      <button
                        onClick={() => startEdit(s)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl neumorphic text-xs font-semibold text-muted-foreground hover:text-primary transition-colors"
                      >
                        <Edit2 className="w-3.5 h-3.5" /> Limits
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {/* ── Chart modal ────────────────────────────────────────────────────── */}
      {chartModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setChartModal(null)}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
          <div
            className="relative w-full max-w-2xl neumorphic rounded-3xl p-6 bg-background z-10"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between mb-6">
              <div>
                <h2 className="text-xl font-bold text-foreground">
                  {chartModal.stationName} — {FUEL_CFG.find(f => f.id === chartModal.fuelType)?.label}
                </h2>
                <p className="text-sm text-muted-foreground mt-0.5">30-day ending level history</p>
              </div>
              <button onClick={() => setChartModal(null)}
                className="w-9 h-9 rounded-xl neumorphic flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            {chartLoading ? (
              <div className="h-64 flex items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
              </div>
            ) : chartSeries.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-muted-foreground gap-3">
                <AlertTriangle className="w-10 h-10 opacity-30" />
                <p className="font-semibold">No data for the last 30 days</p>
                <p className="text-xs">Fuel levels will appear here once shifts are logged</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={chartSeries} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.06)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fontWeight: 600, fill: "#9CA3AF" }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                  <YAxis tickFormatter={v => `${v}L`} tick={{ fontSize: 10, fill: "#9CA3AF" }} axisLine={false} tickLine={false} width={52} />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="value"
                    name={`${FUEL_CFG.find(f => f.id === chartModal.fuelType)?.label} Ending Level`}
                    stroke={chartFuelColor}
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: chartFuelColor, strokeWidth: 2, stroke: "#fff" }}
                    activeDot={{ r: 6 }}
                    animationDuration={600}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}

            {/* Reference lines for status thresholds */}
            <div className="mt-4 flex gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-green-500 inline-block" /> Good ≥4000L</span>
              <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-yellow-500 inline-block" /> Low ≥2000L</span>
              <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-red-500 inline-block" /> Critical &lt;2000L</span>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}
