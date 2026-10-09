import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import {
  Activity,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Fuel,
  MapPin,
  RotateCw,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import {
  getListAdminTransactionsQueryKey,
  getListStationsQueryKey,
  useListAdminTransactions,
  useListStations,
} from "@workspace/api-client-react";
import type { ListAdminTransactionsParams } from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { useAuth } from "@/lib/auth";
import { scopeStations } from "@/lib/station-scope";
import { Skeleton } from "@/components/ui/skeleton";

const PAGE_SIZE = 25;
const PH_TIME_ZONE = "Asia/Manila";

function philippinesBusinessDate(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: PH_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? "";
  const date = new Date(Date.UTC(Number(part("year")), Number(part("month")) - 1, Number(part("day"))));
  if (Number(part("hour")) >= 13) date.setUTCDate(date.getUTCDate() + 1);
  return ymd(date);
}

function monthDate(year: number, month: number, day = 1): Date {
  return new Date(Date.UTC(year, month, day, 12));
}

function ymd(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function formatBusinessDate(value: string, options: Intl.DateTimeFormatOptions): string {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("en-PH", { timeZone: "UTC", ...options }).format(
    new Date(Date.UTC(year, month - 1, day, 12)),
  );
}

function formatTransactionDate(value: string): { date: string; time: string } {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return { date: "—", time: "—" };
  return {
    date: new Intl.DateTimeFormat("en-PH", {
      timeZone: PH_TIME_ZONE,
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(date),
    time: new Intl.DateTimeFormat("en-PH", {
      timeZone: PH_TIME_ZONE,
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(date),
  };
}

function firstWeekday(year: number, month: number): number {
  return monthDate(year, month, 1).getUTCDay();
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

export default function Transactions() {
  const [, setLocation] = useLocation();
  const { isAuthenticated } = useAuth();
  const initialToday = useMemo(() => philippinesBusinessDate(), []);
  const [selectedDates, setSelectedDates] = useState<Set<string>>(() => new Set([initialToday]));
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const [year, month] = initialToday.split("-").map(Number);
    return monthDate(year, month - 1);
  });
  const [stationId, setStationId] = useState<number | undefined>(undefined);
  const [page, setPage] = useState(0);

  const { data: stationsData = [], isLoading: stationsLoading, isError: stationsError, refetch: refetchStations } =
    useListStations({ query: { queryKey: getListStationsQueryKey(), enabled: isAuthenticated } });
  const stations = useMemo(() => scopeStations(stationsData), [stationsData]);
  const params = useMemo<ListAdminTransactionsParams>(() => ({
    dates: Array.from(selectedDates).sort().join(","),
    ...(stationId === undefined ? {} : { stationId }),
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  }), [selectedDates, stationId, page]);
  const {
    data,
    isLoading,
    isError,
    refetch,
    isFetching,
  } = useListAdminTransactions(params, {
    query: { queryKey: getListAdminTransactionsQueryKey(params), enabled: isAuthenticated },
  });

  const monthYear = calendarMonth.getUTCFullYear();
  const monthIndex = calendarMonth.getUTCMonth();
  const monthLabel = new Intl.DateTimeFormat("en-PH", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(calendarMonth);
  const days = daysInMonth(monthYear, monthIndex);
  const calendarCells: (string | null)[] = [
    ...Array.from({ length: firstWeekday(monthYear, monthIndex) }, () => null),
    ...Array.from({ length: days }, (_, index) => ymd(monthDate(monthYear, monthIndex, index + 1))),
  ];
  while (calendarCells.length % 7 !== 0) calendarCells.push(null);
  const monthDates = Array.from(
    { length: days },
    (_, index) => ymd(monthDate(monthYear, monthIndex, index + 1)),
  );
  const selectedInMonth = monthDates.filter(date => selectedDates.has(date)).length;
  const total = data?.total ?? 0;
  const transactions = data?.transactions ?? [];
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const firstItem = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const lastItem = Math.min((page + 1) * PAGE_SIZE, total);
  const selectedStationName = stationId === undefined
    ? "All stations"
    : stations.find(station => station.id === stationId)?.name ?? "Selected station";

  useEffect(() => {
    if (!isAuthenticated) setLocation("/login");
  }, [isAuthenticated, setLocation]);

  function toggleDate(date: string) {
    setPage(0);
    setSelectedDates(previous => {
      const next = new Set(previous);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });
  }

  function updateCalendarMonth(delta: number) {
    setCalendarMonth(current => monthDate(current.getUTCFullYear(), current.getUTCMonth() + delta));
  }

  function selectDisplayedMonth(select: boolean) {
    setPage(0);
    setSelectedDates(previous => {
      const next = new Set(previous);
      for (const date of monthDates) {
        if (select) next.add(date);
        else next.delete(date);
      }
      return next;
    });
  }

  if (!isAuthenticated) return null;

  return (
    <Layout>
      <div className="flex flex-col gap-6 md:gap-8">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
              <span className="h-2 w-2 rounded-sm bg-primary" />
              Network operations / ledger
            </div>
            <h1 className="text-3xl font-bold text-foreground">Transactions</h1>
            <p className="mt-1.5 max-w-xl text-sm text-muted-foreground">
              Search customer point movement across your station network.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start rounded-xl border border-border/70 bg-card/70 px-3 py-2 text-xs font-semibold text-muted-foreground sm:self-auto">
            <Activity className="h-4 w-4 text-primary" />
            Philippines business dates
          </div>
        </header>

        <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="neumorphic overflow-hidden p-4 sm:p-5" style={{ transform: "none", zoom: 0.25 }}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary">
                  <CalendarDays className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-foreground">Business dates</h2>
                  <p className="text-xs text-muted-foreground">Choose any combination of days</p>
                </div>
              </div>
            </div>
            <div className="rounded-2xl border border-border/60 bg-background/55 p-3 sm:p-4">
              <div className="mb-3 flex items-center justify-between">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() => updateCalendarMonth(-1)}
                  data-testid="button-calendar-previous-month"
                  className="grid h-9 w-9 place-items-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground"
                ><ChevronLeft className="h-4 w-4" /></button>
                <div className="text-center">
                  <h3 className="text-sm font-bold text-foreground" data-testid="text-calendar-month">{monthLabel}</h3>
                  <p className="text-[10px] text-muted-foreground">{selectedInMonth} selected this month</p>
                </div>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() => updateCalendarMonth(1)}
                  data-testid="button-calendar-next-month"
                  className="grid h-9 w-9 place-items-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground"
                ><ChevronRight className="h-4 w-4" /></button>
              </div>
              <div className="grid grid-cols-7 gap-1">
                {["S", "M", "T", "W", "T", "F", "S"].map((weekday, index) => (
                  <div key={`${weekday}-${index}`} className="grid h-8 place-items-center text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80">
                    {weekday}
                  </div>
                ))}
                {calendarCells.map((date, index) => {
                  if (!date) return <div key={`blank-${index}`} aria-hidden="true" className="h-10" />;
                  const dateNumber = Number(date.slice(-2));
                  const selected = selectedDates.has(date);
                  const isToday = date === initialToday;
                  return (
                    <button
                      key={date}
                      type="button"
                      aria-label={`${formatBusinessDate(date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}${selected ? ", selected" : ""}`}
                      aria-pressed={selected}
                      onClick={() => toggleDate(date)}
                      data-testid={`button-business-date-${date}`}
                      className={`relative grid h-10 place-items-center rounded-xl text-xs font-semibold transition-colors ${
                        selected
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-foreground hover:bg-primary/10"
                      } ${isToday && !selected ? "ring-1 ring-primary/45" : ""}`}
                    >
                      {dateNumber}
                      {isToday && <span className={`absolute bottom-1 h-1 w-1 rounded-full ${selected ? "bg-primary-foreground" : "bg-primary"}`} />}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex items-center justify-end gap-2 border-t border-border/50 pt-3">
                <button
                  type="button"
                  onClick={() => selectDisplayedMonth(true)}
                  aria-label={`Select all dates in ${monthLabel}`}
                  data-testid="button-select-all-dates"
                  className="rounded-lg px-2.5 py-2 text-xs font-bold text-primary hover:bg-primary/10"
                >Select all</button>
                <button
                  type="button"
                  onClick={() => selectDisplayedMonth(false)}
                  aria-label={`Unselect all dates in ${monthLabel}`}
                  data-testid="button-unselect-all-dates"
                  className="rounded-lg px-2.5 py-2 text-xs font-bold text-muted-foreground hover:bg-muted"
                >Unselect all</button>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-3 text-[11px] text-muted-foreground">
                <span>{selectedDates.size ? `${selectedDates.size} date${selectedDates.size === 1 ? "" : "s"} selected` : "No dates selected · showing all available dates"}</span>
                {selectedDates.size > 0 && (
                  <button
                    type="button"
                    onClick={() => { setSelectedDates(new Set()); setPage(0); }}
                    data-testid="button-clear-date-selection"
                    className="font-semibold text-primary hover:underline"
                  >Clear dates</button>
                )}
              </div>
            </div>
          </div>

          <aside className="neumorphic flex flex-col gap-4 p-4 sm:p-5" style={{ transform: "none" }}>
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#d7e5e8] text-[#315c62]">
                <SlidersHorizontal className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-foreground">Ledger scope</h2>
                <p className="text-xs text-muted-foreground">Narrow the activity feed</p>
              </div>
            </div>
            <label htmlFor="transaction-station-filter" className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
              Station
            </label>
            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" />
              <select
                id="transaction-station-filter"
                value={stationId === undefined ? "" : String(stationId)}
                onChange={event => {
                  setStationId(event.target.value ? Number(event.target.value) : undefined);
                  setPage(0);
                }}
                data-testid="select-transaction-station"
                className="h-11 w-full appearance-none rounded-xl border border-border/70 bg-background pl-10 pr-9 text-sm font-semibold outline-none"
              >
                <option value="">All stations</option>
                {stations.map(station => <option key={station.id} value={station.id}>{station.name}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            </div>
            {stationsLoading ? (
              <Skeleton className="h-4 w-40" />
            ) : stationsError ? (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-destructive/5 px-3 py-2 text-xs text-destructive">
                <span>Station list unavailable</span>
                <button type="button" onClick={() => void refetchStations()} data-testid="button-retry-stations" className="font-bold underline">Retry</button>
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-muted-foreground">
                Viewing <span className="font-semibold text-foreground">{selectedStationName}</span>. Access is limited to stations assigned to your account.
              </p>
            )}
            <div className="mt-auto rounded-xl border border-border/60 bg-background/55 p-3">
              <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                <span>Current query</span>
                <span className="h-1.5 w-1.5 rounded-full bg-[#4d8c79]" />
              </div>
              <div className="mt-2 flex items-center gap-2 text-xs font-semibold text-foreground">
                <CalendarDays className="h-3.5 w-3.5 text-primary" />
                {selectedDates.size === 0 ? "All business dates" : `${selectedDates.size} selected date${selectedDates.size === 1 ? "" : "s"}`}
              </div>
              <div className="mt-1 flex items-center gap-2 truncate text-xs text-muted-foreground">
                <MapPin className="h-3.5 w-3.5 shrink-0" />{selectedStationName}
              </div>
            </div>
          </aside>
        </section>

        <section className="neumorphic overflow-hidden" style={{ transform: "none" }}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-4 sm:px-5">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#e8e1ce] text-[#75623c]">
                <Fuel className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-foreground">Transaction ledger</h2>
                <p className="text-xs text-muted-foreground">
                  {isLoading ? "Loading records…" : `${total.toLocaleString()} matching record${total === 1 ? "" : "s"}`}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {isFetching && !isLoading && <span className="text-[11px] font-medium text-muted-foreground">Updating…</span>}
              <button
                type="button"
                onClick={() => void refetch()}
                aria-label="Refresh transaction ledger"
                data-testid="button-refresh-transactions"
                className="grid h-9 w-9 place-items-center rounded-xl text-muted-foreground hover:bg-muted hover:text-primary"
              ><RotateCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} /></button>
            </div>
          </div>

          {isLoading ? (
            <div className="space-y-2 p-4 sm:p-5" aria-label="Loading transactions">
              {Array.from({ length: 7 }, (_, index) => (
                <Skeleton key={index} className="h-14 w-full rounded-lg" />
              ))}
            </div>
          ) : isError ? (
            <div className="flex min-h-64 flex-col items-center justify-center px-6 py-12 text-center">
              <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-destructive/10 text-destructive"><Activity className="h-5 w-5" /></div>
              <h3 className="font-bold text-foreground">Ledger could not be loaded</h3>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">The transaction service did not respond. Your filters are saved; try again.</p>
              <button type="button" onClick={() => void refetch()} data-testid="button-retry-transactions" className="mt-4 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:opacity-90">Retry search</button>
            </div>
          ) : transactions.length === 0 ? (
            <div className="flex min-h-64 flex-col items-center justify-center px-6 py-12 text-center">
              <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-muted text-muted-foreground"><Users className="h-5 w-5" /></div>
              <h3 className="font-bold text-foreground">No transactions found</h3>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                {selectedDates.size === 0
                  ? "There is no activity matching this station scope yet."
                  : "No activity matches the selected business dates. Try another date or clear the station filter."}
              </p>
              {(selectedDates.size > 0 || stationId !== undefined) && (
                <button
                  type="button"
                  onClick={() => { setSelectedDates(new Set()); setStationId(undefined); setPage(0); }}
                  data-testid="button-reset-transaction-filters"
                  className="mt-4 rounded-xl border border-border bg-card px-4 py-2 text-sm font-bold text-foreground hover:bg-muted"
                >Reset filters</button>
              )}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1080px] text-left">
                  <thead>
                    <tr className="border-b border-border/70">
                      <th className="px-5 py-3">Date / time</th>
                      <th className="px-4 py-3">Phone number</th>
                      <th className="px-4 py-3">Customer name</th>
                      <th className="px-4 py-3">Movement</th>
                      <th className="px-4 py-3 text-right">Points</th>
                      <th className="px-4 py-3">Staff</th>
                      <th className="px-5 py-3">Station</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map(transaction => {
                      const isEarn = transaction.type === "earn";
                      const when = formatTransactionDate(transaction.createdAt);
                      const points = Math.abs(transaction.pointsEarned);
                      return (
                        <tr key={transaction.id} data-testid={`row-transaction-${transaction.id}`} className="border-b border-border/40 last:border-0">
                          <td className="whitespace-nowrap px-5 py-3.5">
                            <div className="text-xs font-semibold text-foreground">{when.date}</div>
                            <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">{when.time} PHT</div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs text-muted-foreground" data-testid={`text-transaction-phone-${transaction.id}`}>
                            {transaction.customerPhone || "Phone unavailable"}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="max-w-[200px] truncate text-sm font-bold text-foreground" data-testid={`text-transaction-customer-${transaction.id}`}>
                              {transaction.customerName || "Name unavailable"}
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${isEarn ? "bg-[#e2f0e8] text-[#28734e]" : "bg-[#f5e5e2] text-[#a5453a]"}`}>
                              {isEarn ? <ArrowDownRight className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
                              {isEarn ? "Earn" : "Redeem"}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <div className={`font-mono text-sm font-bold ${isEarn ? "text-[#28734e]" : "text-[#b44136]"}`} data-testid={`text-transaction-points-${transaction.id}`}>
                              {isEarn ? "+" : "−"}{points.toLocaleString(undefined, { maximumFractionDigits: 3 })} pts
                            </div>
                            {isEarn && transaction.fuelType && (
                              <div className="mt-0.5 text-[10px] capitalize text-muted-foreground">{transaction.fuelType}</div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-sm font-medium text-foreground" data-testid={`text-transaction-staff-${transaction.id}`}>
                            {transaction.staffName || "—"}
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="flex max-w-[180px] items-center gap-2 truncate text-xs font-semibold text-foreground">
                              <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
                              <span className="truncate" data-testid={`text-transaction-station-${transaction.id}`}>
                                {transaction.stationName || `Station ${transaction.stationId}`}
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 px-4 py-3 sm:px-5">
                <p className="text-xs text-muted-foreground" data-testid="text-transaction-range">
                  Showing <span className="font-bold text-foreground">{firstItem}–{lastItem}</span> of <span className="font-bold text-foreground">{total.toLocaleString()}</span>
                </p>
                <div className="flex items-center gap-2">
                  <span className="mr-1 text-xs text-muted-foreground">Page {page + 1} of {pageCount}</span>
                  <button
                    type="button"
                    disabled={page === 0}
                    onClick={() => setPage(current => Math.max(0, current - 1))}
                    aria-label="Previous page"
                    data-testid="button-transactions-previous-page"
                    className="grid h-9 w-9 place-items-center rounded-xl border border-border text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
                  ><ArrowLeft className="h-4 w-4" /></button>
                  <button
                    type="button"
                    disabled={page + 1 >= pageCount}
                    onClick={() => setPage(current => Math.min(pageCount - 1, current + 1))}
                    aria-label="Next page"
                    data-testid="button-transactions-next-page"
                    className="grid h-9 w-9 place-items-center rounded-xl border border-border text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
                  ><ArrowRight className="h-4 w-4" /></button>
                </div>
              </footer>
            </>
          )}
        </section>
      </div>
    </Layout>
  );
}
