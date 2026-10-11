//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useEffect, useMemo, useRef, useState } from "react";
import Chart from "chart.js/auto";
import type { ChartConfiguration, TooltipItem } from "chart.js";
import { Menu } from "lucide-react";

export type MonthlyStationSales = {
  stationId: number;
  stationName: string;
  total: number;
};

export type MonthlySalesPoint = {
  month: string;
  total: number;
  unleaded: number;
  premium: number;
  diesel: number;
  stations: MonthlyStationSales[];
};

const FUELS = {
  total: { label: "Total Sales", color: "#e31837" },
  unleaded: { label: "Unleaded", color: "#22c55e" },
  premium: { label: "Premium", color: "#ef4444" },
  diesel: { label: "Diesel", color: "#f59e0b" },
} as const;

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function dateFromMonth(key: string) {
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month - 1, 1);
}

function shiftMonth(key: string, amount: number) {
  const date = dateFromMonth(key);
  date.setMonth(date.getMonth() + amount);
  return monthKey(date);
}

function formatMonth(key: string, short = false) {
  return dateFromMonth(key).toLocaleDateString("en-US", {
    month: short ? "short" : "long",
    year: short ? "2-digit" : "numeric",
  });
}

function formatLiters(value: number) {
  return `${Math.max(0, value).toLocaleString(undefined, { maximumFractionDigits: 2 })} L`;
}

function createSampleData(): MonthlySalesPoint[] {
  const current = monthKey(new Date());
  return Array.from({ length: 24 }, (_, index) => {
    const month = shiftMonth(current, index - 23);
    const unleaded = 7200 + ((index * 977) % 3300);
    const premium = 3100 + ((index * 613) % 1800);
    const diesel = 4800 + ((index * 751) % 2600);
    return {
      month,
      total: unleaded + premium + diesel,
      unleaded,
      premium,
      diesel,
      stations: [
        { stationId: 1, stationName: "Sample North", total: unleaded + premium },
        { stationId: 2, stationName: "Sample South", total: diesel },
      ],
    };
  });
}

function normalizeHistory(data: MonthlySalesPoint[]) {
  return data
    .map(point => ({
      ...point,
      total: Math.max(0, Number(point.total) || 0),
      unleaded: Math.max(0, Number(point.unleaded) || 0),
      premium: Math.max(0, Number(point.premium) || 0),
      diesel: Math.max(0, Number(point.diesel) || 0),
      stations: (point.stations ?? []).map(station => ({
        ...station,
        total: Math.max(0, Number(station.total) || 0),
      })),
    }))
    .sort((a, b) => a.month.localeCompare(b.month));
}

export function TradingSalesChart({
  data,
  currentMonth,
}: {
  data: MonthlySalesPoint[];
  currentMonth: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const navigationMenuRef = useRef<HTMLDivElement>(null);
  const [windowEnd, setWindowEnd] = useState(currentMonth);
  const [navigationMenuOpen, setNavigationMenuOpen] = useState(false);
  const isSample = data.length === 0;

  useEffect(() => {
    if (!navigationMenuOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !navigationMenuRef.current?.contains(event.target)) {
        setNavigationMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNavigationMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [navigationMenuOpen]);

  const history = useMemo(
    () => normalizeHistory(isSample ? createSampleData() : data),
    [data, isSample],
  );

  const historyByMonth = useMemo(
    () => new Map(history.map(point => [point.month, point])),
    [history],
  );

  const visibleData = useMemo(() => {
    const first = shiftMonth(windowEnd, -11);
    return Array.from({ length: 12 }, (_, index) => {
      const month = shiftMonth(first, index);
      return historyByMonth.get(month) ?? {
        month,
        total: 0,
        unleaded: 0,
        premium: 0,
        diesel: 0,
        stations: [],
      };
    });
  }, [historyByMonth, windowEnd]);

  const currentMonthTotal = historyByMonth.get(currentMonth)?.total ?? 0;

  const topStation = useMemo(() => {
    const totals = new Map<number, { stationName: string; total: number }>();
    for (const point of visibleData) {
      for (const station of point.stations) {
        const previous = totals.get(station.stationId)?.total ?? 0;
        totals.set(station.stationId, {
          stationName: station.stationName,
          total: previous + station.total,
        });
      }
    }
    return [...totals.values()].sort((a, b) => b.total - a.total)[0] ?? null;
  }, [visibleData]);

  const allTimeHigh = useMemo(
    () => history.reduce<MonthlySalesPoint | null>(
      (best, point) => (!best || point.total > best.total ? point : best),
      null,
    ),
    [history],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    chartRef.current?.destroy();
    const context = canvas.getContext("2d");
    if (!context) return;

    const gradient = context.createLinearGradient(0, 0, 0, 320);
    gradient.addColorStop(0, "rgba(227, 24, 55, 0.22)");
    gradient.addColorStop(1, "rgba(227, 24, 55, 0)");

    const config: ChartConfiguration<"line"> = {
      type: "line",
      data: {
        labels: visibleData.map(point => formatMonth(point.month, true)),
        datasets: [
          {
            label: FUELS.total.label,
            data: visibleData.map(point => point.total),
            borderColor: FUELS.total.color,
            backgroundColor: gradient,
            borderWidth: 3,
            fill: true,
            tension: 0.32,
            pointRadius: 0,
            pointHoverRadius: 5,
            pointHoverBorderWidth: 2,
          },
          ...(["unleaded", "premium", "diesel"] as const).map(fuel => ({
            label: FUELS[fuel].label,
            data: visibleData.map(point => point[fuel]),
            borderColor: FUELS[fuel].color,
            backgroundColor: "transparent",
            borderWidth: 1.5,
            fill: false,
            tension: 0.32,
            pointRadius: 0,
            pointHoverRadius: 4,
          })),
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        animation: { duration: 260 },
        scales: {
          x: {
            grid: { color: "rgba(148, 163, 184, 0.10)" },
            ticks: { color: "#64748b", maxRotation: 0 },
            border: { color: "rgba(148, 163, 184, 0.22)" },
          },
          y: {
            beginAtZero: true,
            min: 0,
            grid: { color: "rgba(148, 163, 184, 0.14)" },
            ticks: {
              color: "#64748b",
              callback: value => Number(value).toLocaleString(),
            },
            border: { display: false },
          },
        },
        plugins: {
          legend: {
            position: "top",
            align: "end",
            labels: { usePointStyle: true, pointStyle: "line", boxWidth: 22, color: "#475569" },
          },
          tooltip: {
            backgroundColor: "rgba(15, 23, 42, 0.96)",
            padding: 12,
            titleFont: { weight: "bold" },
            callbacks: {
              title: items => {
                const point = visibleData[items[0]?.dataIndex ?? 0];
                return point ? formatMonth(point.month) : "";
              },
              label: (item: TooltipItem<"line">) =>
                ` ${item.dataset.label}: ${formatLiters(Number(item.raw) || 0)}`,
              footer: items => {
                const point = visibleData[items[0]?.dataIndex ?? 0];
                if (!point?.stations.length) return [];
                return [
                  "Stations",
                  ...[...point.stations]
                    .sort((a, b) => b.total - a.total)
                    .map(station => `${station.stationName}: ${formatLiters(station.total)}`),
                ];
              },
            },
          },
        },
      },
    };

    chartRef.current = new Chart(context, config);
    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [visibleData]);

  const moveWindow = (months: number) => {
    setWindowEnd(previous => {
      const next = shiftMonth(previous, months);
      return next > currentMonth ? currentMonth : next;
    });
  };

  const canMoveNext = windowEnd < currentMonth;
  const navigate = (months: number | "current") => {
    if (months === "current") setWindowEnd(currentMonth);
    else moveWindow(months);
    setNavigationMenuOpen(false);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="min-w-0 rounded-2xl border border-border/60 bg-background/60 p-2.5 sm:p-4">
          <p className="text-[9px] font-bold uppercase leading-tight tracking-[.06em] text-muted-foreground sm:text-[10px] sm:tracking-wider">Current Month</p>
          <p className="mt-1 truncate font-black text-primary text-[12px] sm:text-[16px]">{formatLiters(currentMonthTotal)}</p>
          <p className="truncate text-[10px] leading-tight text-muted-foreground sm:text-xs">{formatMonth(currentMonth)}</p>
        </div>
        <div className="min-w-0 rounded-2xl border border-border/60 bg-background/60 p-2.5 sm:p-4">
          <p className="text-[9px] font-bold uppercase leading-tight tracking-[.06em] text-muted-foreground sm:text-[10px] sm:tracking-wider">
            <span className="sm:hidden">Top Station</span>
            <span className="hidden sm:inline">Top Station · Visible Period</span>
          </p>
          <p className="mt-1 truncate font-black text-foreground text-[12px] sm:text-[16px]">{topStation?.stationName ?? "No sales yet"}</p>
          <p className="truncate text-[10px] font-semibold leading-tight text-muted-foreground sm:text-xs">{topStation ? formatLiters(topStation.total) : "0 L"}</p>
        </div>
        <div className="min-w-0 rounded-2xl border border-border/60 bg-background/60 p-2.5 sm:p-4">
          <p className="text-[9px] font-bold uppercase leading-tight tracking-[.06em] text-muted-foreground sm:text-[10px] sm:tracking-wider">All-Time High</p>
          <p className="mt-1 truncate font-black text-foreground text-[12px] sm:text-[16px]">{allTimeHigh ? formatMonth(allTimeHigh.month) : "No sales yet"}</p>
          <p className="truncate text-[10px] font-semibold leading-tight text-muted-foreground sm:text-xs">{allTimeHigh ? formatLiters(allTimeHigh.total) : "0 L"}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-foreground">
            {formatMonth(shiftMonth(windowEnd, -11))} – {formatMonth(windowEnd)}
          </p>
          <p className="text-[10px] text-muted-foreground">
            Combined monthly liters from all stations
            {isSample && <span className="ml-1 font-bold text-amber-600">· Sample data shown</span>}
          </p>
        </div>
        <div ref={navigationMenuRef} className="relative" aria-label="Sales chart period navigation">
          <button
            type="button"
            onClick={() => setNavigationMenuOpen(open => !open)}
            aria-label="Open chart period menu"
            aria-expanded={navigationMenuOpen}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-background/70 text-foreground transition-colors hover:border-primary hover:text-primary"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          {navigationMenuOpen && (
            <div className="absolute right-0 top-full z-20 mt-2 flex min-w-44 flex-col rounded-xl border border-border bg-background p-1.5 shadow-xl">
              <button type="button" onClick={() => navigate(-12)} className="rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-muted">← Previous year</button>
              <button type="button" onClick={() => navigate(-1)} className="rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-muted">← Previous month</button>
              <button type="button" onClick={() => navigate("current")} disabled={!canMoveNext} className="rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40">Current month</button>
              <button type="button" onClick={() => navigate(1)} disabled={!canMoveNext} className="rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40">Next month →</button>
              <button type="button" onClick={() => navigate(12)} disabled={!canMoveNext} className="rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40">Next year →</button>
            </div>
          )}
        </div>
      </div>
      <div ref={scrollRef} className="w-full overflow-x-auto pb-1">
        <div className="h-[240px] min-w-[570px] sm:h-[320px] sm:min-w-[760px]">
          <canvas ref={canvasRef} aria-label="Monthly all-station fuel sales line chart" />
        </div>
      </div>
      <p className="text-[10px] text-muted-foreground">
        Scroll left or right on smaller screens · Hover a month for fuel and station details
      </p>
    </div>
  );
}