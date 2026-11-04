import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useListAdminTransactions, getListAdminTransactionsQueryKey, useListStations } from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { scopeStations } from "@/lib/station-scope";
import { ArrowLeft, CalendarDays, ClipboardList, RotateCw } from "lucide-react";

function toDateString(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function currentBusinessDate(): string {
  const ph = new Date(Date.now() + 8 * 60 * 60 * 1000);
  return toDateString(ph.getUTCHours() >= 13 ? new Date(ph.getTime() + 24 * 60 * 60 * 1000) : ph);
}

function formatTime(value: string): string {
  return new Date(value).toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function formatPoints(value: number): string {
  return Number(value).toLocaleString("en-PH", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
}

export default function Transactions() {
  const [, setLocation] = useLocation();
  const [date, setDate] = useState(currentBusinessDate);
  const [stationId, setStationId] = useState("");
  const { data: allStations = [] } = useListStations({});
  const stations = useMemo(() => scopeStations(allStations), [allStations]);

  const params = useMemo(() => ({
    dateFrom: date,
    dateTo: date,
    stationId: stationId ? Number(stationId) : undefined,
    limit: 10_000,
  }), [date, stationId]);
  const query = useListAdminTransactions(params, {
    query: {
      queryKey: getListAdminTransactionsQueryKey(params),
      enabled: /^\d{4}-\d{2}-\d{2}$/.test(date),
    },
  });
  const rows = query.data ?? [];

  return (
    <Layout>
      <div className="flex flex-col gap-5 md:gap-7">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            onClick={() => setLocation("/dashboard")}
            className="h-10 w-10 rounded-xl neumorphic text-foreground"
            aria-label="Back to dashboard"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="text-2xl md:text-3xl font-bold text-foreground">Transactions</h1>
            <p className="mt-1 text-sm text-muted-foreground">Daily transaction ledger</p>
          </div>
        </div>

        <section className="neumorphic rounded-2xl p-4 md:p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-end">
            <label className="flex-1 space-y-1.5">
              <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Station</span>
              <select
                value={stationId}
                onChange={event => setStationId(event.target.value)}
                className="h-11 w-full rounded-xl neumorphic-inset border-0 bg-background px-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="">All stations</option>
                {stations.map(station => (
                  <option key={station.id} value={station.id}>{station.name}</option>
                ))}
              </select>
            </label>

            <label className="flex-1 space-y-1.5">
              <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Transaction date</span>
              <span className="relative block">
                <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="date"
                  value={date}
                  onChange={event => setDate(event.target.value)}
                  className="h-11 w-full rounded-xl neumorphic-inset border-0 bg-background pl-10 pr-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary"
                />
              </span>
            </label>

            <Button variant="outline" onClick={() => query.refetch()} disabled={query.isFetching} className="h-11 rounded-xl">
              <RotateCw className={`mr-2 h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </div>
          {!query.isLoading && !query.isError && (
            <p className="mt-3 text-right text-xs text-muted-foreground">
              {rows.length.toLocaleString()} transaction{rows.length === 1 ? "" : "s"}
              {rows.length === 10_000 ? " · showing the first 10,000" : ""}
            </p>
          )}
        </section>

        <section className="neumorphic overflow-hidden rounded-2xl">
          {query.isError ? (
            <div className="p-10 text-center">
              <ClipboardList className="mx-auto mb-3 h-9 w-9 text-destructive/60" />
              <p className="font-semibold text-foreground">Transactions could not be loaded</p>
              <Button variant="ghost" onClick={() => query.refetch()} className="mt-2">Try again</Button>
            </div>
          ) : (
            <div className="max-h-[70vh] overflow-auto">
              <table className="min-w-[1050px] w-full border-collapse text-left text-sm">
                <thead className="sticky top-0 z-10 bg-secondary/90 text-[11px] font-bold uppercase tracking-wider text-muted-foreground backdrop-blur">
                  <tr>
                    <th className="border-b border-r border-border/60 px-3 py-3">ID</th>
                    <th className="border-b border-r border-border/60 px-3 py-3">Date &amp; time</th>
                    <th className="border-b border-r border-border/60 px-3 py-3">Phone number</th>
                    <th className="border-b border-r border-border/60 px-3 py-3">Name</th>
                    <th className="border-b border-r border-border/60 px-3 py-3 text-right">Points added</th>
                    <th className="border-b border-r border-border/60 px-3 py-3 text-right">Current points</th>
                    <th className="border-b border-r border-border/60 px-3 py-3">Added by</th>
                    <th className="border-b border-border/60 px-3 py-3">Station</th>
                  </tr>
                </thead>
                <tbody>
                  {query.isLoading ? (
                    Array.from({ length: 8 }).map((_, index) => (
                      <tr key={index}>
                        {Array.from({ length: 8 }).map((__, cell) => (
                          <td key={cell} className="border-b border-r border-border/40 px-3 py-3">
                            <Skeleton className="h-4 w-20" />
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : rows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-14 text-center text-muted-foreground">
                        No transactions for this date and station.
                      </td>
                    </tr>
                  ) : rows.map(row => (
                    <tr key={row.id} className="odd:bg-background/40 hover:bg-primary/5">
                      <td className="border-b border-r border-border/40 px-3 py-2.5 font-mono text-xs text-muted-foreground">{row.id}</td>
                      <td className="whitespace-nowrap border-b border-r border-border/40 px-3 py-2.5 text-xs text-muted-foreground">{formatTime(row.createdAt)}</td>
                      <td className="border-b border-r border-border/40 px-3 py-2.5 font-mono text-xs">{row.customerPhone ?? "—"}</td>
                      <td className="border-b border-r border-border/40 px-3 py-2.5 font-semibold">{row.customerName ?? "—"}</td>
                      <td className={`border-b border-r border-border/40 px-3 py-2.5 text-right font-bold ${row.pointsEarned < 0 ? "text-orange-600" : "text-emerald-700"}`}>
                        {row.pointsEarned > 0 ? "+" : ""}{formatPoints(row.pointsEarned)}
                      </td>
                      <td className="border-b border-r border-border/40 px-3 py-2.5 text-right font-semibold">
                        {row.currentPoints == null ? "—" : formatPoints(row.currentPoints)}
                      </td>
                      <td className="border-b border-r border-border/40 px-3 py-2.5">{row.staffName ?? "—"}</td>
                      <td className="border-b border-border/40 px-3 py-2.5">{row.stationName ?? `Station ${row.stationId}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </Layout>
  );
}
