//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useEffect, useMemo, useRef } from "react";
import {
  AreaSeries,
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
  type AreaData,
  type Time,
} from "lightweight-charts";
import { formatPoints, truncatePoints } from "@/lib/points";

type PerformancePoint = Record<string, number | string> & {
  period: string;
  label: string;
  totalPointsGiven?: number;
};

type CumulativePoint = {
  time: Time;
  period: string;
  change: number;
  value: number;
};

function toChartDate(value: string) {
  const dateOnly = value.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  if (dateOnly) return dateOnly;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString().slice(0, 10);
}

function dateLabel(value: string) {
  return new Date(`${toChartDate(value)}T00:00:00Z`).toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function chartTimeToDate(value: Time): string | null {
  if (typeof value === "string") return toChartDate(value);
  if (typeof value === "number") return new Date(value * 1000).toISOString().slice(0, 10);
  if ("year" in value && "month" in value && "day" in value) {
    return `${value.year}-${String(value.month).padStart(2, "0")}-${String(value.day).padStart(2, "0")}`;
  }
  return null;
}

function pointsLabel(value: number) {
  return formatPoints(value);
}

function daysInMonth(month: string): string[] {
  const match = month.match(/^(\d{4})-(\d{2})$/);
  if (!match) return [];
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const count = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return Array.from({ length: count }, (_, index) =>
    `${match[1]}-${match[2]}-${String(index + 1).padStart(2, "0")}`,
  );
}

export function TradingPerformanceChart({ data, month }: { data: PerformancePoint[]; month: string }) {
  const chartElementRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  const cumulativeData = useMemo<CumulativePoint[]>(() => {
    // Keep a daily point for the whole month so the cumulative line stays flat
    // on days without point awards.
    const changesByDate = new Map<string, number>();
    data.forEach(point => {
      const period = toChartDate(point.period);
      const change = truncatePoints(Number(point.totalPointsGiven) || 0);
      const changeInThousandths = Math.round(change * 1000);
      changesByDate.set(
        period,
        (changesByDate.get(period) ?? 0) + changeInThousandths,
      );
    });

    let runningTotal = 0;
    return daysInMonth(month).map(period => {
        const changeInThousandths = changesByDate.get(period) ?? 0;
        const change = changeInThousandths / 1000;
        runningTotal = truncatePoints(runningTotal + change);
        return {
          time: period as Time,
          period,
          change,
          value: runningTotal,
        };
      });
  }, [data, month]);

  useEffect(() => {
    const element = chartElementRef.current;
    const tooltip = tooltipRef.current;
    if (!element || !tooltip || cumulativeData.length === 0) return;

    const chart = createChart(element, {
      width: element.clientWidth,
      height: 220,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "hsl(215 14% 34%)",
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "rgba(0, 0, 0, 0.045)" },
        horzLines: { color: "rgba(0, 0, 0, 0.055)" },
      },
      leftPriceScale: {
        visible: false,
        scaleMargins: { top: 0.12, bottom: 0.12 },
      },
      rightPriceScale: { visible: false },
      timeScale: {
        borderColor: "rgba(0, 0, 0, 0.12)",
        timeVisible: false,
        rightOffset: 1,
        barSpacing: 18,
        minBarSpacing: 4,
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: "rgba(16, 185, 129, 0.35)",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: "#10B981",
          labelVisible: false,
        },
        horzLine: {
          color: "rgba(16, 185, 129, 0.25)",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: "#10B981",
          labelVisible: false,
        },
      },
      handleScroll: false,
      handleScale: false,
    });

    const line = chart.addSeries(AreaSeries, {
      lineColor: "#10B981",
      topColor: "rgba(16, 185, 129, 0.28)",
      bottomColor: "rgba(16, 185, 129, 0.015)",
      lineWidth: 2,
      crosshairMarkerVisible: true,
      crosshairMarkerRadius: 5,
      priceLineVisible: false,
      lastValueVisible: false,
      // Empty ID puts the series on an overlay scale with no visible Y-axis.
      priceScaleId: "",
      title: "",
      priceFormat: {
        type: "custom",
        formatter: (value: number) => pointsLabel(value),
      },
      autoscaleInfoProvider: () => {
        const values = cumulativeData.map(point => point.value);
        const actualMin = Math.min(...values);
        const actualMax = Math.max(...values);
        let minValue = Math.min(0, actualMin);
        let maxValue = Math.max(0, actualMax);
        if (minValue === maxValue) maxValue = minValue + 1;
        const padding = (maxValue - minValue) * 0.08;
        if (minValue < 0) minValue -= padding;
        if (maxValue > 0) maxValue += padding;
        return { priceRange: { minValue, maxValue } };
      },
    });

    line.setData(cumulativeData.map(point => ({
      time: point.time,
      value: point.value,
    })) as AreaData<Time>[]);

    chart.timeScale().fitContent();

    let tooltipPinned = false;
    const renderTooltip = (point: CumulativePoint, x: number, y: number) => {
      const left = Math.min(element.clientWidth - 202, Math.max(8, x + 14));
      const top = Math.max(8, y - 68);
      tooltip.innerHTML = `
        <p style="margin:0 0 6px;font-weight:700;color:#111827">${dateLabel(point.period)}</p>
        <p style="margin:2px 0;color:#374151">Points given: <strong style="color:#059669">+${pointsLabel(point.change)} pts</strong></p>
        <p style="margin:2px 0;color:#374151">Month to date: <strong>${pointsLabel(point.value)} pts</strong></p>
      `;
      tooltip.style.display = "block";
      tooltip.style.transform = `translate(${left}px, ${top}px)`;
    };
    chart.subscribeCrosshairMove(param => {
      if (tooltipPinned) return;
      if (!param.point || param.time === undefined) {
        tooltip.style.display = "none";
        return;
      }

      const hoveredDate = chartTimeToDate(param.time);
      const hovered = cumulativeData.find(point => point.period === hoveredDate);
      if (!hovered) {
        tooltip.style.display = "none";
        return;
      }
      renderTooltip(hovered, param.point.x, param.point.y);
    });
    chart.subscribeClick(param => {
      if (!param.point || param.time === undefined) {
        tooltipPinned = false;
        tooltip.style.display = "none";
        return;
      }
      const selectedDate = chartTimeToDate(param.time);
      const selected = cumulativeData.find(point => point.period === selectedDate);
      if (!selected) return;
      tooltipPinned = true;
      renderTooltip(selected, param.point.x, param.point.y);
    });

    const resizeObserver = new ResizeObserver(entries => {
      const entry = entries[0];
      if (entry) chart.applyOptions({ width: entry.contentRect.width });
    });
    resizeObserver.observe(element);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
    };
  }, [cumulativeData]);

  if (cumulativeData.length === 0) {
    return (
      <div className="flex h-[220px] items-center justify-center text-sm font-medium text-muted-foreground">
        No points were given across all stations in this month.
      </div>
    );
  }

  return (
    <div className="relative h-[220px] w-full overflow-hidden">
      <div
        ref={chartElementRef}
        className="h-full w-full"
        aria-label="Monthly cumulative points given across all stations"
      />
      <div
        ref={tooltipRef}
        className="pointer-events-none absolute left-0 top-0 z-10 hidden min-w-[190px] rounded-xl border border-border/60 bg-card/95 p-3 text-[11px] shadow-xl backdrop-blur-sm"
      />
      <div className="pointer-events-none absolute left-2 top-2 rounded-lg border border-emerald-200 bg-emerald-50/90 px-2.5 py-1.5 text-[10px] font-bold text-emerald-700">
        Points given · cumulative
      </div>
    </div>
  );
}