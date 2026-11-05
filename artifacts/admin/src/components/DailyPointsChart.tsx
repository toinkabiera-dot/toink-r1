import { useEffect, useRef } from "react";
import Chart from "chart.js/auto";
import type { ChartConfiguration, TooltipItem } from "chart.js";

type DailyPointsHistoryPoint = {
  date: string;
  points: number;
};

function formatDate(date: string, short = false) {
  return new Date(`${date}T12:00:00+08:00`).toLocaleDateString("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    ...(short ? {} : { year: "numeric" }),
  });
}

export function DailyPointsChart({ data }: { data: DailyPointsHistoryPoint[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart<"line"> | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    chartRef.current?.destroy();
    const context = canvas.getContext("2d");
    if (!context) return;

    const gradient = context.createLinearGradient(0, 0, 0, 340);
    gradient.addColorStop(0, "rgba(227, 24, 55, 0.20)");
    gradient.addColorStop(1, "rgba(227, 24, 55, 0)");

    const config: ChartConfiguration<"line"> = {
      type: "line",
      data: {
        labels: data.map(point => formatDate(point.date, true)),
        datasets: [{
          label: "Points issued",
          data: data.map(point => Number(point.points) || 0),
          borderColor: "#e31837",
          backgroundColor: gradient,
          borderWidth: 2.5,
          fill: true,
          tension: 0.28,
          pointRadius: 0,
          pointHoverRadius: 5,
          pointHoverBorderWidth: 2,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        animation: { duration: 250 },
        scales: {
          x: {
            grid: { color: "rgba(148, 163, 184, 0.08)" },
            ticks: { color: "#64748b", maxRotation: 0, maxTicksLimit: 10 },
            border: { color: "rgba(148, 163, 184, 0.2)" },
          },
          y: {
            beginAtZero: true,
            min: 0,
            grid: { color: "rgba(148, 163, 184, 0.12)" },
            ticks: {
              color: "#64748b",
              callback: value => Number(value).toLocaleString(),
            },
            border: { display: false },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "rgba(15, 23, 42, 0.96)",
            padding: 11,
            titleFont: { weight: "bold" },
            callbacks: {
              title: (items: TooltipItem<"line">[]) => {
                const point = data[items[0]?.dataIndex ?? 0];
                return point ? formatDate(point.date) : "";
              },
              label: item => ` ${Number(item.raw ?? 0).toLocaleString(undefined, { minimumFractionDigits: 3, maximumFractionDigits: 3 })} points`,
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
  }, [data]);

  return (
    <div className="h-[260px] w-full sm:h-[320px] md:h-[400px]">
      <canvas ref={canvasRef} role="img" aria-label="Daily points issued over the last 30 business days" />
    </div>
  );
}
