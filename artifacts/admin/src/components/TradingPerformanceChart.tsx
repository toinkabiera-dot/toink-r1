//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ColorType,
  CrosshairMode,
  LineSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type LineData,
  type Time,
} from "lightweight-charts";

type PerformancePoint = Record<string, number | string> & {
  period: string;
  label: string;
  totalSales?: number;
  totalPointsIssued?: number;
  totalPointsRedeemed?: number;
  newCustomers?: number;
};

type PerformanceSeries = {
  key: string;
  name: string;
  color: string;
  priceScaleId: string;
  dashed?: boolean;
  hidden?: boolean;
};

const BASE_MARGINS = { top: 0.14, bottom: 0.14 };

function sampleData(): PerformancePoint[] {
  const today = new Date();
  return Array.from({ length: 60 }, (_, index) => {
    const day = new Date(today);
    day.setDate(today.getDate() - (59 - index));
    const wave = Math.sin(index / 4) * 16 + Math.cos(index / 9) * 10;
    return {
      period: day.toISOString().slice(0, 10),
      label: day.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
      totalSales: Math.max(10, Math.round(140 + wave + (index % 5) * 8)),
      totalPointsIssued: Math.max(10, Math.round(310 + wave * 2 + (index % 6) * 18)),
      totalPointsRedeemed: Math.max(0, Math.round(90 + wave * 0.8 + (index % 4) * 10)),
      newCustomers: Math.max(0, Math.round(12 + wave / 8 + (index % 3) * 2)),
    };
  });
}

function dateLabel(value: string) {
  return new Date(`${toChartDate(value)}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function toChartDate(value: string) {
  const dateOnly = value.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  if (dateOnly) return dateOnly;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString().slice(0, 10);
}

function valueLabel(value: number, key: string) {
  if (key === "newCustomers") return `${Math.round(value).toLocaleString()} customers`;
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${key === "totalSales" ? "L" : "pts"}`;
}

export function TradingPerformanceChart({
  data,
  hiddenSeries,
  stationNames,
  stationColors = {},
}: {
  data: PerformancePoint[];
  hiddenSeries: Record<string, boolean>;
  stationNames: Record<string, string>;
  stationColors: Record<string, string>;
}) {
  const chartElementRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const verticalShiftRef = useRef(0);
  const activePriceScalesRef = useRef<Set<string>>(new Set());
  const [isVerticallyAdjusted, setIsVerticallyAdjusted] = useState(false);

  const chartData = useMemo(() => (data.length > 0 ? data : sampleData()), [data]);
  const series = useMemo<PerformanceSeries[]>(() => {
    const base: PerformanceSeries[] = [
      { key: "totalSales", name: "Liters Sold", color: "#06B6D4", priceScaleId: "sales", hidden: hiddenSeries.totalSales },
      { key: "totalPointsIssued", name: "Net Points", color: "#10B981", priceScaleId: "points", hidden: hiddenSeries.totalPointsIssued },
      { key: "totalPointsRedeemed", name: "Pts Redeemed", color: "#F59E0B", priceScaleId: "points", hidden: hiddenSeries.totalPointsRedeemed },
      { key: "newCustomers", name: "New Customers", color: "#3B82F6", priceScaleId: "customers", dashed: true, hidden: hiddenSeries.newCustomers },
    ];
    const stationSeries = Object.keys(chartData[0] ?? {})
      .filter(key => key.startsWith("st_") && key.endsWith("_sales"))
      .map(key => {
        const stationId = key.slice(3, -6);
        return {
          key,
          name: stationNames[stationId] ?? `Station ${stationId}`,
          color: stationColors[stationId] ?? "#8B5CF6",
          priceScaleId: "sales",
          hidden: hiddenSeries[key],
        };
      });
    return [...base, ...stationSeries];
  }, [chartData, hiddenSeries, stationNames]);

  useEffect(() => {
    const element = chartElementRef.current;
    const tooltip = tooltipRef.current;
    if (!element || !tooltip) return;

    const chart = createChart(element, {
      width: element.clientWidth,
      height: 240,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "hsl(215 14% 34%)",
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: 10,
      },
      grid: {
        vertLines: { color: "rgba(0, 0, 0, 0.045)" },
        horzLines: { color: "rgba(0, 0, 0, 0.055)" },
      },
      leftPriceScale: {
        visible: true,
        borderColor: "rgba(0, 0, 0, 0.12)",
        scaleMargins: BASE_MARGINS,
      },
      rightPriceScale: {
        visible: true,
        borderColor: "rgba(0, 0, 0, 0.12)",
        scaleMargins: BASE_MARGINS,
      },
      timeScale: {
        borderColor: "rgba(0, 0, 0, 0.12)",
        timeVisible: false,
        rightOffset: 1,
        barSpacing: 12,
        minBarSpacing: 3,
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "rgba(227, 24, 55, 0.38)", width: 1, style: 2, labelBackgroundColor: "#e31837" },
        horzLine: { color: "rgba(227, 24, 55, 0.28)", width: 1, style: 2, labelBackgroundColor: "#e31837" },
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
    });
    chartRef.current = chart;

    const created = series
      .filter(item => !item.hidden)
      .map(item => {
        const line = chart.addSeries(LineSeries, {
          color: item.color,
          lineWidth: item.key.startsWith("st_") ? 1 : 2,
          lineStyle: item.dashed ? 2 : 0,
          crosshairMarkerVisible: true,
          crosshairMarkerRadius: item.key.startsWith("st_") ? 2 : 3,
          priceLineVisible: false,
          lastValueVisible: false,
          priceScaleId: item.priceScaleId,
          title: item.name,
        });
        line.setData(chartData.map(point => ({
          time: toChartDate(point.period) as Time,
          value: Number(point[item.key]) || 0,
        })) as LineData<Time>[]);
        return { definition: item, line };
      });
    activePriceScalesRef.current = new Set(created.map(item => item.definition.priceScaleId));

    if (activePriceScalesRef.current.has("sales")) {
      chart.priceScale("sales").applyOptions({ visible: true, autoScale: true, scaleMargins: BASE_MARGINS });
    }
    if (activePriceScalesRef.current.has("points")) {
      chart.priceScale("points").applyOptions({ visible: true, autoScale: true, scaleMargins: BASE_MARGINS });
    }
    if (activePriceScalesRef.current.has("customers")) {
      chart.priceScale("customers").applyOptions({ visible: false, autoScale: true, scaleMargins: BASE_MARGINS });
    }

    chart.timeScale().setVisibleLogicalRange({
      from: Math.max(0, chartData.length - Math.min(30, chartData.length)),
      to: chartData.length - 1,
    });

    chart.subscribeCrosshairMove(param => {
      if (!param.point || param.time === undefined) {
        tooltip.style.display = "none";
        return;
      }
      const date = typeof param.time === "string" ? param.time : "";
      const rows = created.slice(0, 4).map(({ definition, line }) => {
        const item = param.seriesData.get(line) as LineData<Time> | undefined;
        const value = item?.value === undefined ? "—" : valueLabel(Number(item.value), definition.key);
        return `<p style="margin:2px 0;color:${definition.color}">● <span style="color:#374151">${definition.name}:</span> <strong>${value}</strong></p>`;
      }).join("");
      tooltip.innerHTML = `<p style="margin:0 0 6px;font-weight:700;color:#111827">${dateLabel(date)}</p>${rows}`;
      tooltip.style.display = "block";
      const left = Math.min(element.clientWidth - 174, Math.max(8, param.point.x + 14));
      const top = Math.max(8, param.point.y - 72);
      tooltip.style.transform = `translate(${left}px, ${top}px)`;
    });

    const resizeObserver = new ResizeObserver(entries => {
      const entry = entries[0];
      if (entry) chart.applyOptions({ width: entry.contentRect.width });
    });
    resizeObserver.observe(element);

    let dragStart: { x: number; lastY: number; vertical: boolean } | null = null;
    const onPointerDown = (event: PointerEvent) => {
      dragStart = { x: event.clientX, lastY: event.clientY, vertical: false };
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!dragStart) return;
      const dx = event.clientX - dragStart.x;
      const dy = event.clientY - dragStart.lastY;
      if (!dragStart.vertical && Math.abs(event.clientY - dragStart.lastY) > Math.abs(dx) + 6) {
        dragStart.vertical = true;
        if (activePriceScalesRef.current.has("sales")) chart.priceScale("sales").applyOptions({ autoScale: false });
        if (activePriceScalesRef.current.has("points")) chart.priceScale("points").applyOptions({ autoScale: false });
        setIsVerticallyAdjusted(true);
      }
      if (!dragStart.vertical) return;
      event.preventDefault();
      dragStart.lastY = event.clientY;
      verticalShiftRef.current = Math.max(-0.55, Math.min(0.55, verticalShiftRef.current + dy / Math.max(element.clientHeight, 1)));
      const shift = verticalShiftRef.current;
      const margins = {
        top: Math.max(0.02, BASE_MARGINS.top + shift),
        bottom: Math.max(0.02, BASE_MARGINS.bottom - shift),
      };
      if (activePriceScalesRef.current.has("sales")) chart.priceScale("sales").applyOptions({ autoScale: false, scaleMargins: margins });
      if (activePriceScalesRef.current.has("points")) chart.priceScale("points").applyOptions({ autoScale: false, scaleMargins: margins });
    };
    const onPointerUp = () => { dragStart = null; };
    element.addEventListener("pointerdown", onPointerDown);
    element.addEventListener("pointermove", onPointerMove, { passive: false });
    window.addEventListener("pointerup", onPointerUp);

    return () => {
      element.removeEventListener("pointerdown", onPointerDown);
      element.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
      activePriceScalesRef.current = new Set();
    };
  }, [chartData, series]);

  const resetAutoScale = () => {
    verticalShiftRef.current = 0;
    if (activePriceScalesRef.current.has("sales")) {
      chartRef.current?.priceScale("sales").applyOptions({ autoScale: true, scaleMargins: BASE_MARGINS });
    }
    if (activePriceScalesRef.current.has("points")) {
      chartRef.current?.priceScale("points").applyOptions({ autoScale: true, scaleMargins: BASE_MARGINS });
    }
    setIsVerticallyAdjusted(false);
  };

  return (
    <div className="relative h-[240px] w-full touch-none select-none">
      <div ref={chartElementRef} className="h-full w-full" aria-label="Interactive performance chart" />
      <div
        ref={tooltipRef}
        className="pointer-events-none absolute left-0 top-0 z-10 hidden min-w-[164px] rounded-xl border border-border/60 bg-card/95 p-2 text-[10px] shadow-xl backdrop-blur-sm"
      />
      <div className="pointer-events-none absolute bottom-1 left-1 rounded-md bg-background/75 px-2 py-1 text-[9px] font-medium text-muted-foreground backdrop-blur">
        Drag to pan · Scroll/pinch to zoom · Drag up/down to adjust scale
      </div>
      {isVerticallyAdjusted && (
        <button
          type="button"
          onClick={resetAutoScale}
          className="absolute bottom-1 right-1 rounded-md border border-border/70 bg-card px-2 py-1 text-[9px] font-bold text-primary shadow-sm hover:bg-primary/10"
        >
          Reset auto-scale
        </button>
      )}
    </div>
  );
}