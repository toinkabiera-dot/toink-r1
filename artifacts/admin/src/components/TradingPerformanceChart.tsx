//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useEffect, useMemo, useRef } from "react";
import {
  ColorType,
  CrosshairMode,
  LineSeries,
  LineStyle,
  createChart,
  type LineData,
  type Time,
} from "lightweight-charts";
import { formatPoints, truncatePoints } from "@/lib/points";

type PerformancePoint = Record<string, number | string> & {
  period: string;
  label: string;
  totalPointsIssued?: number;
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

function pointsLabel(value: number) {
  return formatPoints(value);
}

export function TradingPerformanceChart({ data }: { data: PerformancePoint[] }) {
  const chartElementRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  const cumulativeData = useMemo<CumulativePoint[]>(() => {
    // Lightweight Charts requires one strictly ordered point per calendar day.
    // Normalize first, then add same-day changes in integer thousandths so the
    // existing three-decimal truncation rule is preserved without float drift.
    const changesByDate = new Map<string, number>();
    data.forEach(point => {
      const period = toChartDate(point.period);
      const change = truncatePoints(Number(point.totalPointsIssued) || 0);
      const changeInThousandths = Math.round(change * 1000);
      changesByDate.set(
        period,
        (changesByDate.get(period) ?? 0) + changeInThousandths,
      );
    });

    let runningTotal = 0;
    return [...changesByDate.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([period, changeInThousandths]) => {
        const change = changeInThousandths / 1000;
        runningTotal = truncatePoints(runningTotal + change);
        return {
          time: period as Time,
          period,
          change,
          value: runningTotal,
        };
      });
  }, [data]);

  useEffect(() => {
    const element = chartElementRef.current;
    const tooltip = tooltipRef.current;
    if (!element || !tooltip || cumulativeData.length === 0) return;

    const chart = createChart(element, {
      width: element.clientWidth,
      height: 280,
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
        visible: true,
        borderColor: "rgba(0, 0, 0, 0.12)",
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
        },
        horzLine: {
          color: "rgba(16, 185, 129, 0.25)",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: "#10B981",
        },
      },
      handleScroll: false,
      handleScale: false,
    });

    const line = chart.addSeries(LineSeries, {
      color: "#10B981",
      lineWidth: 3,
      crosshairMarkerVisible: true,
      crosshairMarkerRadius: 5,
      pointMarkersVisible: true,
      pointMarkersRadius: 3,
      priceLineVisible: false,
      lastValueVisible: false,
      priceScaleId: "left",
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
    })) as LineData<Time>[]);

    line.createPriceLine({
      price: 0,
      color: "rgba(100, 116, 139, 0.55)",
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: false,
      title: "",
    });

    chart.timeScale().fitContent();

    chart.subscribeCrosshairMove(param => {
      if (!param.point || param.time === undefined) {
        tooltip.style.display = "none";
        return;
      }

      const hovered = cumulativeData.find(point => point.time === param.time);
      if (!hovered) {
        tooltip.style.display = "none";
        return;
      }

      const direction = hovered.change >= 0 ? "+" : "−";
      tooltip.innerHTML = `
        <p style="margin:0 0 6px;font-weight:700;color:#111827">${dateLabel(hovered.period)}</p>
        <p style="margin:2px 0;color:#374151">Net change: <strong style="color:${hovered.change >= 0 ? "#059669" : "#dc2626"}">${direction}${pointsLabel(Math.abs(hovered.change))} pts</strong></p>
        <p style="margin:2px 0;color:#374151">Running net: <strong>${pointsLabel(hovered.value)} pts</strong></p>
      `;
      tooltip.style.display = "block";
      const left = Math.min(element.clientWidth - 202, Math.max(8, param.point.x + 14));
      const top = Math.max(8, param.point.y - 68);
      tooltip.style.transform = `translate(${left}px, ${top}px)`;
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
      <div className="flex h-[280px] items-center justify-center text-sm font-medium text-muted-foreground">
        No net-point activity for this station and date range.
      </div>
    );
  }

  return (
    <div className="relative h-[280px] w-full overflow-hidden">
      <div
        ref={chartElementRef}
        className="h-full w-full"
        aria-label="Cumulative net points line graph"
      />
      <div
        ref={tooltipRef}
        className="pointer-events-none absolute left-0 top-0 z-10 hidden min-w-[190px] rounded-xl border border-border/60 bg-card/95 p-3 text-[11px] shadow-xl backdrop-blur-sm"
      />
      <div className="pointer-events-none absolute left-2 top-2 rounded-lg border border-emerald-200 bg-emerald-50/90 px-2.5 py-1.5 text-[10px] font-bold text-emerald-700">
        Cumulative Net Points
      </div>
    </div>
  );
}