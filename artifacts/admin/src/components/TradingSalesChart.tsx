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

export type SalesTrendPoint = {
  date: string;
  unleaded: number;
  premium: number;
  diesel: number;
};

const BASE_MARGINS = { top: 0.14, bottom: 0.14 };

function toChartPoint(point: SalesTrendPoint, key: "unleaded" | "premium" | "diesel"): LineData<Time> {
  return {
    time: point.date as Time,
    value: Number(point[key]) || 0,
  };
}

function formatDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function createSampleData(): SalesTrendPoint[] {
  const today = new Date();

  return Array.from({ length: 60 }, (_, index) => {
    const day = new Date(today);
    day.setDate(today.getDate() - (59 - index));
    const wave = Math.sin(index / 4) * 18 + Math.cos(index / 9) * 11;

    return {
      date: day.toISOString().slice(0, 10),
      unleaded: Math.max(20, Math.round(118 + wave + (index % 6) * 5)),
      premium: Math.max(10, Math.round(54 + wave * 0.45 + (index % 4) * 4)),
      diesel: Math.max(15, Math.round(76 + wave * 0.65 + (index % 5) * 3)),
    };
  });
}

export function TradingSalesChart({ data }: { data: SalesTrendPoint[] }) {
  const chartElementRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const verticalShiftRef = useRef(0);
  const [isVerticallyAdjusted, setIsVerticallyAdjusted] = useState(false);

  const chartData = useMemo(
    () => (data.length > 0 ? data : createSampleData()),
    [data],
  );

  useEffect(() => {
    const chartElement = chartElementRef.current;
    const tooltip = tooltipRef.current;
    if (!chartElement || !tooltip) return;

    const chart = createChart(chartElement, {
      width: chartElement.clientWidth,
      height: 240,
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
      rightPriceScale: {
        autoScale: true,
        borderColor: "rgba(0, 0, 0, 0.12)",
        scaleMargins: BASE_MARGINS,
      },
      timeScale: {
        borderColor: "rgba(0, 0, 0, 0.12)",
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 1,
        barSpacing: 12,
        minBarSpacing: 3,
        fixLeftEdge: false,
        fixRightEdge: false,
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: "rgba(227, 24, 55, 0.38)",
          width: 1,
          style: 2,
          labelBackgroundColor: "#e31837",
        },
        horzLine: {
          color: "rgba(227, 24, 55, 0.28)",
          width: 1,
          style: 2,
          labelBackgroundColor: "#e31837",
        },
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
    const unleadedSeries = chart.addSeries(LineSeries, {
      color: "#22c55e",
      lineWidth: 2,
      crosshairMarkerVisible: true,
      crosshairMarkerRadius: 4,
      priceLineVisible: false,
      lastValueVisible: false,
      title: "Unleaded",
    });
    const premiumSeries = chart.addSeries(LineSeries, {
      color: "#ef4444",
      lineWidth: 2,
      crosshairMarkerVisible: true,
      crosshairMarkerRadius: 4,
      priceLineVisible: false,
      lastValueVisible: false,
      title: "Premium",
    });
    const dieselSeries = chart.addSeries(LineSeries, {
      color: "#fbbf24",
      lineWidth: 2,
      crosshairMarkerVisible: true,
      crosshairMarkerRadius: 4,
      priceLineVisible: false,
      lastValueVisible: false,
      title: "Diesel",
    });

    unleadedSeries.setData(chartData.map(point => toChartPoint(point, "unleaded")));
    premiumSeries.setData(chartData.map(point => toChartPoint(point, "premium")));
    dieselSeries.setData(chartData.map(point => toChartPoint(point, "diesel")));

    const visiblePoints = Math.min(30, chartData.length);
    chart.timeScale().setVisibleLogicalRange({
      from: Math.max(0, chartData.length - visiblePoints),
      to: chartData.length - 1,
    });

    chart.subscribeCrosshairMove(param => {
      const point = param.point;
      if (!point || param.time === undefined) {
        tooltip.style.display = "none";
        return;
      }

      const valueFor = (series: ISeriesApi<"Line">) => {
        const item = param.seriesData.get(series) as LineData<Time> | undefined;
        return item?.value === undefined ? "—" : `${Number(item.value).toLocaleString()} L`;
      };
      const date = typeof param.time === "string" ? param.time : "";

      tooltip.innerHTML = `
        <p style="margin:0 0 6px;font-weight:700;color:#111827">${formatDate(date)}</p>
        <p style="margin:2px 0;color:#16a34a">● <span style="color:#374151">Unleaded:</span> <strong>${valueFor(unleadedSeries)}</strong></p>
        <p style="margin:2px 0;color:#dc2626">● <span style="color:#374151">Premium:</span> <strong>${valueFor(premiumSeries)}</strong></p>
        <p style="margin:2px 0;color:#d97706">● <span style="color:#374151">Diesel:</span> <strong>${valueFor(dieselSeries)}</strong></p>
      `;
      tooltip.style.display = "block";
      const left = Math.min(chartElement.clientWidth - 154, Math.max(8, point.x + 14));
      const top = Math.max(8, point.y - 72);
      tooltip.style.transform = `translate(${left}px, ${top}px)`;
    });

    const resizeObserver = new ResizeObserver(entries => {
      const entry = entries[0];
      if (entry) chart.applyOptions({ width: entry.contentRect.width });
    });
    resizeObserver.observe(chartElement);

    // A vertical-dominant drag freezes the current auto-scale range and shifts it.
    // Horizontal drags remain handled natively by Lightweight Charts.
    let dragStart: { x: number; y: number; lastY: number; isVertical: boolean } | null = null;
    const onPointerDown = (event: PointerEvent) => {
      dragStart = { x: event.clientX, y: event.clientY, lastY: event.clientY, isVertical: false };
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!dragStart) return;
      const dx = event.clientX - dragStart.x;
      const dy = event.clientY - dragStart.y;

      if (!dragStart.isVertical && Math.abs(dy) > Math.abs(dx) + 6) {
        dragStart.isVertical = true;
        chart.priceScale("right").applyOptions({ autoScale: false });
        setIsVerticallyAdjusted(true);
      }
      if (!dragStart.isVertical) return;

      event.preventDefault();
      const movement = (event.clientY - dragStart.lastY) / Math.max(chartElement.clientHeight, 1);
      dragStart.lastY = event.clientY;
      verticalShiftRef.current = Math.max(-0.55, Math.min(0.55, verticalShiftRef.current + movement));
      chart.priceScale("right").applyOptions({
        autoScale: false,
        scaleMargins: {
          top: Math.max(0.02, BASE_MARGINS.top + verticalShiftRef.current),
          bottom: Math.max(0.02, BASE_MARGINS.bottom - verticalShiftRef.current),
        },
      });
    };
    const onPointerUp = () => { dragStart = null; };
    chartElement.addEventListener("pointerdown", onPointerDown);
    chartElement.addEventListener("pointermove", onPointerMove, { passive: false });
    window.addEventListener("pointerup", onPointerUp);

    return () => {
      chartElement.removeEventListener("pointerdown", onPointerDown);
      chartElement.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [chartData]);

  const resetAutoScale = () => {
    verticalShiftRef.current = 0;
    chartRef.current?.priceScale("right").applyOptions({
      autoScale: true,
      scaleMargins: BASE_MARGINS,
    });
    setIsVerticallyAdjusted(false);
  };

  return (
    <div className="relative h-[240px] w-full touch-none select-none">
      <div ref={chartElementRef} className="h-full w-full" aria-label="Interactive sales trend chart" />
      <div
        ref={tooltipRef}
        className="pointer-events-none absolute left-0 top-0 z-10 hidden min-w-[148px] rounded-xl border border-border/60 bg-card/95 p-2 text-[10px] shadow-xl backdrop-blur-sm"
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