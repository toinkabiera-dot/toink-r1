import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import {
  Activity,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Fuel,
  Gift,
  History,
  Loader2,
  MapPin,
  Menu,
  RotateCw,
  Users,
} from "lucide-react";
import {
  getGetAdminCustomerTransactionsQueryKey,
  getListAdminTransactionsQueryKey,
  getListStationsQueryKey,
  useGetAdminCustomerTransactions,
  useListAdminTransactions,
  useListStations,
} from "@workspace/api-client-react";
import type { ListAdminTransactionsParams } from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/lib/auth";
import { scopeStations } from "@/lib/station-scope";
import { Skeleton } from "@/components/ui/skeleton";

const PAGE_SIZE = 25;
const PH_TIME_ZONE = "Asia/Manila";
type RewardMatch = { id: number; name: string; imageUrl: string | null; pointsRequired: number };

function resolveRewardImage(value: string | null | undefined): string | null {
  const image = value?.trim();
  if (!image) return null;
  if (/^(data:|https?:\/\/)/i.test(image)) return image;
  try {
    const apiBase = (import.meta.env.VITE_API_BASE as string | undefined)?.trim().replace(/\/+$/, "") || window.location.origin;
    return new URL(image, `${apiBase}/`).toString();
  } catch {
    return null;
  }
}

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
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-PH", { timeZone: "UTC", ...options }).format(
    new Date(Date.UTC(year, month - 1, day, 12)),
  );
}

function firstWeekday(year: number, month: number): number {
  return monthDate(year, month, 1).getUTCDay();
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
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

export default function Transactions() {
  const [, setLocation] = useLocation();
  const { isAuthenticated } = useAuth();
  const initialToday = useMemo(() => philippinesBusinessDate(), []);
  const [transactionType, setTransactionType] = useState<ListAdminTransactionsParams["type"]>(() => {
    const requestedType = new URLSearchParams(window.location.search).get("type");
    return requestedType === "earn" || requestedType === "redeem" ? requestedType : undefined;
  });
  const [selectedDates, setSelectedDates] = useState<Set<string>>(() =>
    transactionType === undefined ? new Set([initialToday]) : new Set(),
  );
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const [year, month] = initialToday.split("-").map(Number);
    return monthDate(year, month - 1);
  });
  const [stationId, setStationId] = useState<number | undefined>(undefined);
  const [page, setPage] = useState(0);
  const [stationMenuOpen, setStationMenuOpen] = useState(false);
  const [historyCustomer, setHistoryCustomer] = useState<{
    id: number; name: string; phone: string | null; currentPoints: number | null;
  } | null>(null);
  const [rewardCatalog, setRewardCatalog] = useState<RewardMatch[]>([]);
  const historyQuery = useGetAdminCustomerTransactions(historyCustomer?.id ?? 0, {
    query: {
      queryKey: getGetAdminCustomerTransactionsQueryKey(historyCustomer?.id ?? 0),
      enabled: historyCustomer !== null,
    },
  });
  useEffect(() => {
    if (!historyCustomer) return;
    let cancelled = false;
    fetch("/api/rewards")
      .then(response => {
        if (!response.ok) throw new Error("Could not load rewards");
        return response.json();
      })
      .then((rewards: RewardMatch[]) => { if (!cancelled) setRewardCatalog(rewards); })
      .catch(() => { if (!cancelled) setRewardCatalog([]); });
    return () => { cancelled = true; };
  }, [historyCustomer]);

  const { data: stationsData = [], isLoading: stationsLoading, isError: stationsError, refetch: refetchStations } =
    useListStations({ query: { queryKey: getListStationsQueryKey(), enabled: isAuthenticated } });
  const stations = useMemo(() => scopeStations(stationsData), [stationsData]);
  const params = useMemo<ListAdminTransactionsParams>(() => ({
    dates: Array.from(selectedDates).sort().join(","),
    ...(stationId === undefined ? {} : { stationId }),
    ...(transactionType === undefined ? {} : { type: transactionType }),
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  }), [selectedDates, stationId, transactionType, page]);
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
          <div className="hidden md:block">
            <div className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
              <span className="h-2 w-2 rounded-sm bg-primary" />
              Network operations / ledger
            </div>
            <h1 className="text-3xl font-bold text-foreground">
              {transactionType === "redeem" ? "Redeem transactions" : transactionType === "earn" ? "Earn transactions" : "Transactions"}
            </h1>
            <p className="mt-1.5 max-w-xl text-sm text-muted-foreground">
              {transactionType === "redeem"
                ? "Review customer redemptions across your station network."
                : transactionType === "earn"
                  ? "Review customer point earnings across your station network."
                  : "Search customer point movement across your station network."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {transactionType !== undefined && (
              <button
                type="button"
                onClick={() => {
                  setTransactionType(undefined);
                  setPage(0);
                  setLocation("/transactions");
                }}
                className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-xs font-bold text-primary hover:bg-primary/10"
              >
                Show all transaction types
              </button>
            )}
            <div className="hidden items-center gap-2 rounded-xl border border-border/70 bg-card/70 px-3 py-2 text-xs font-semibold text-muted-foreground md:flex">
              <Activity className="h-4 w-4 text-primary" />
              Philippines business dates
            </div>
          </div>
        </header>

        <section className="flex flex-wrap items-center justify-end gap-3">
          <Popover open={stationMenuOpen} onOpenChange={setStationMenuOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                aria-label={`Filter by station. Current selection: ${selectedStationName}`}
                data-testid="button-transaction-station-menu"
                className="h-10 max-w-full rounded-xl px-3"
              >
                <Menu className="h-4 w-4 text-primary" />
                <span>Station</span>
                <span className="max-w-[150px] truncate font-semibold">{selectedStationName}</span>
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              side="bottom"
              data-testid="menu-transaction-station"
              className="w-[300px] max-w-[calc(100vw-2rem)] p-2"
            >
              <div className="px-2 pb-2 pt-1">
                <h2 className="text-sm font-bold text-foreground">Choose station</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">Only stations assigned to your account are available.</p>
              </div>
              <div className="max-h-64 space-y-1 overflow-y-auto">
                <button
                  type="button"
                  aria-pressed={stationId === undefined}
                  onClick={() => {
                    setStationId(undefined);
                    setPage(0);
                    setStationMenuOpen(false);
                  }}
                  data-testid="option-transaction-station-all"
                  className="flex min-h-10 w-full items-center justify-between rounded-lg px-3 text-left text-sm font-semibold hover:bg-muted"
                >
                  All stations
                  <Check className={`h-4 w-4 text-primary ${stationId === undefined ? "opacity-100" : "opacity-0"}`} aria-hidden="true" />
                </button>
                {stationsLoading ? (
                  <div className="space-y-2 p-2">
                    <Skeleton className="h-8 w-full" />
                    <Skeleton className="h-8 w-full" />
                  </div>
                ) : stationsError ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-destructive/5 px-3 py-2 text-xs text-destructive">
                    <span>Station list unavailable</span>
                    <button type="button" onClick={() => void refetchStations()} data-testid="button-retry-stations" className="font-bold underline">Retry</button>
                  </div>
                ) : stations.map(station => (
                  <button
                    key={station.id}
                    type="button"
                    aria-pressed={stationId === station.id}
                    onClick={() => {
                      setStationId(station.id);
                      setPage(0);
                      setStationMenuOpen(false);
                    }}
                    data-testid={`option-transaction-station-${station.id}`}
                    className="flex min-h-10 w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-sm hover:bg-muted"
                  >
                    <span className="truncate">{station.name}</span>
                    <Check className={`h-4 w-4 shrink-0 text-primary ${stationId === station.id ? "opacity-100" : "opacity-0"}`} aria-hidden="true" />
                  </button>
                ))}
              </div>
            </PopoverContent>
          </Popover>

          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                aria-label={`Custom date filter. ${selectedDates.size === 0 ? "All dates" : `${selectedDates.size} selected`}`}
                data-testid="button-transaction-date-menu"
                className="h-10 rounded-xl px-3"
              >
                <Menu className="h-4 w-4 text-primary" />
                <span>Custom date</span>
                <span className="text-xs font-semibold text-muted-foreground">
                  {selectedDates.size === 0 ? "All dates" : `${selectedDates.size} selected`}
                </span>
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              side="bottom"
              data-testid="menu-transaction-custom-date"
              className="w-[350px] max-w-[calc(100vw-2rem)] p-3"
            >
              <div className="mb-2 flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-primary" />
                <div>
                  <h2 className="text-sm font-bold text-foreground">Custom business dates</h2>
                  <p className="text-[11px] text-muted-foreground">Choose one or more dates</p>
                </div>
              </div>
              <div className="mb-2 flex items-center justify-between">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() => updateCalendarMonth(-1)}
                  data-testid="button-calendar-previous-month"
                  className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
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
                  className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                ><ChevronRight className="h-4 w-4" /></button>
              </div>
              <div className="grid grid-cols-7 gap-1">
                {["S", "M", "T", "W", "T", "F", "S"].map((weekday, index) => (
                  <div key={`${weekday}-${index}`} className="grid h-7 place-items-center text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80">
                    {weekday}
                  </div>
                ))}
                {calendarCells.map((date, index) => {
                  if (!date) return <div key={`blank-${index}`} aria-hidden="true" className="h-8" />;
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
                      className={`relative grid h-8 place-items-center rounded-lg text-xs font-semibold transition-colors ${
                        selected
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-foreground hover:bg-primary/10"
                      } ${isToday && !selected ? "ring-1 ring-primary/45" : ""}`}
                    >
                      {Number(date.slice(-2))}
                      {isToday && <span className={`absolute bottom-0.5 h-1 w-1 rounded-full ${selected ? "bg-primary-foreground" : "bg-primary"}`} />}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex items-center justify-end gap-1 border-t border-border/50 pt-2">
                <button
                  type="button"
                  onClick={() => selectDisplayedMonth(true)}
                  aria-label={`Select all dates in ${monthLabel}`}
                  data-testid="button-select-all-dates"
                  className="rounded-lg px-2 py-1.5 text-xs font-bold text-primary hover:bg-primary/10"
                >Select all</button>
                <button
                  type="button"
                  onClick={() => selectDisplayedMonth(false)}
                  aria-label={`Unselect all dates in ${monthLabel}`}
                  data-testid="button-unselect-all-dates"
                  className="rounded-lg px-2 py-1.5 text-xs font-bold text-muted-foreground hover:bg-muted"
                >Unselect all</button>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-border/50 pt-2 text-[11px] text-muted-foreground">
                <span data-testid="text-selected-transaction-dates">
                  {selectedDates.size === 0
                    ? "No dates selected · showing all available dates"
                    : `${selectedDates.size} date${selectedDates.size === 1 ? "" : "s"} selected`}
                </span>
                {selectedDates.size > 0 && (
                  <button
                    type="button"
                    onClick={() => { setSelectedDates(new Set()); setPage(0); }}
                    data-testid="button-clear-date-selection"
                    className="font-semibold text-primary hover:underline"
                  >Clear dates</button>
                )}
              </div>
            </PopoverContent>
          </Popover>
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
                {selectedDates.size > 0 || stationId !== undefined || transactionType !== undefined
                  ? "No activity matches the selected filters."
                  : "There is no transaction activity yet."}
              </p>
              {(selectedDates.size > 0 || stationId !== undefined || transactionType !== undefined) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDates(new Set());
                    setStationId(undefined);
                    setTransactionType(undefined);
                    setPage(0);
                    setLocation("/transactions");
                  }}
                  data-testid="button-reset-transaction-filters"
                  className="mt-4 rounded-xl border border-border bg-card px-4 py-2 text-sm font-bold text-foreground hover:bg-muted"
                >Reset filters</button>
              )}
            </div>
          ) : (
            <>
              <div className="space-y-3 p-3 md:hidden" data-testid="mobile-transaction-cards">
                {transactions.map(transaction => {
                  const isEarn = transaction.type === "earn";
                  const when = formatTransactionDate(transaction.createdAt);
                  const points = Math.abs(transaction.pointsEarned);
                  return (
                    <article
                      key={transaction.id}
                      onClick={event => {
                        const target = event.target;
                        if (target instanceof Element && target.closest("button")) return;
                        if (transaction.customerId) setHistoryCustomer({
                          id: transaction.customerId,
                          name: transaction.customerName || "Customer",
                          phone: transaction.customerPhone,
                          currentPoints: transaction.customerTotalPoints,
                        });
                      }}
                      className="neumorphic cursor-pointer rounded-2xl p-4"
                      data-testid={`card-transaction-${transaction.id}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <button
                            type="button"
                            disabled={!transaction.customerId}
                            onClick={() => transaction.customerId && setHistoryCustomer({
                              id: transaction.customerId,
                              name: transaction.customerName || "Customer",
                              phone: transaction.customerPhone,
                              currentPoints: transaction.customerTotalPoints,
                            })}
                            className="max-w-full truncate text-left text-sm font-bold text-primary underline-offset-4 hover:underline disabled:text-foreground disabled:no-underline"
                            data-testid={`button-mobile-transaction-customer-${transaction.id}`}
                          >
                            {transaction.customerName || "Name unavailable"}
                          </button>
                          <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">{transaction.customerPhone || "Phone unavailable"}</p>
                        </div>
                        <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${isEarn ? "bg-[#e2f0e8] text-[#28734e]" : "bg-[#f5e5e2] text-[#a5453a]"}`}>
                          {isEarn ? <ArrowDownRight className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
                          {isEarn ? "Earn" : "Redeem"}
                        </span>
                      </div>
                      <div className="mt-3 flex items-end justify-between gap-3 border-b border-border/50 pb-3">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Date / time</p>
                          <p className="mt-0.5 text-xs font-semibold text-foreground">{when.date} · {when.time} PHT</p>
                        </div>
                        <div className={`text-right font-mono text-sm font-bold ${isEarn ? "text-[#28734e]" : "text-[#b44136]"}`}>
                          {isEarn ? "+" : "−"}{points.toLocaleString(undefined, { maximumFractionDigits: 3 })} pts
                          {isEarn && transaction.fuelType && <p className="text-[10px] font-medium capitalize text-muted-foreground">{transaction.fuelType}</p>}
                        </div>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Total pts</p>
                          <p className="mt-0.5 font-mono font-semibold text-foreground">
                            {transaction.customerTotalPoints === null ? "—" : `${transaction.customerTotalPoints.toLocaleString(undefined, { maximumFractionDigits: 3 })} pts`}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Staff</p>
                          <p className="mt-0.5 truncate font-medium text-foreground">{transaction.staffName || "—"}</p>
                        </div>
                        <div className="col-span-2 min-w-0">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Station</p>
                          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 font-medium text-foreground">
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
                            <span className="truncate">{transaction.stationName || `Station ${transaction.stationId}`}</span>
                          </p>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[1180px] text-left">
                  <thead>
                    <tr className="border-b border-border/70">
                      <th className="px-5 py-3">Date / time</th>
                      <th className="px-4 py-3">Phone number</th>
                      <th className="px-4 py-3">Customer name</th>
                      <th className="px-4 py-3">Movement</th>
                      <th className="px-4 py-3 text-right">Points</th>
                      <th className="px-4 py-3 text-right" title="Customer's current points balance">Total pts</th>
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
                            <button
                              type="button"
                              disabled={!transaction.customerId}
                              onClick={() => transaction.customerId && setHistoryCustomer({
                                id: transaction.customerId,
                                name: transaction.customerName || "Customer",
                                phone: transaction.customerPhone,
                                currentPoints: transaction.customerTotalPoints,
                              })}
                              className="max-w-[200px] truncate text-left text-sm font-bold text-primary underline-offset-4 hover:underline disabled:cursor-default disabled:text-foreground disabled:no-underline"
                              data-testid={`button-transaction-customer-history-${transaction.id}`}
                              aria-label={`View transaction history for ${transaction.customerName || "customer"}`}
                            >
                              {transaction.customerName || "Name unavailable"}
                            </button>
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
                          <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono text-sm font-semibold text-foreground" data-testid={`text-transaction-total-points-${transaction.id}`} title="Current customer points balance">
                            {transaction.customerTotalPoints === null
                              ? "—"
                              : `${transaction.customerTotalPoints.toLocaleString(undefined, { maximumFractionDigits: 3 })} pts`}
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
      <Dialog open={historyCustomer !== null} onOpenChange={open => { if (!open) setHistoryCustomer(null); }}>
        <DialogContent
          className="max-h-[90dvh] max-w-3xl overflow-hidden p-0"
          style={{
            position: "fixed",
            top: "50%",
            left: "50%",
            right: "auto",
            bottom: "auto",
            margin: 0,
            width: "min(48rem, calc(100vw - 2rem))",
            height: "fit-content",
            maxHeight: "calc(100dvh - 2rem)",
            transform: "translate(-50%, -50%)",
            translate: "none",
          }}
        >
          <DialogHeader className="border-b border-border/60 px-5 py-4 text-left">
            <DialogTitle>Customer transaction history</DialogTitle>
            <DialogDescription>
              {historyCustomer?.name} · {historyCustomer?.phone || "Phone unavailable"}
            </DialogDescription>
          </DialogHeader>
          {historyCustomer && (
            <div className="flex min-h-0 flex-col gap-4 px-5 pb-5">
              <div className="neumorphic-inset flex items-center justify-between gap-3 rounded-2xl px-4 py-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
                  <History className="h-4 w-4 text-primary" /> Current balance
                </div>
                <strong className="font-mono text-primary">
                  {historyCustomer.currentPoints === null ? "—" : `${Number(historyCustomer.currentPoints).toLocaleString(undefined, { maximumFractionDigits: 3 })} pts`}
                </strong>
              </div>
              <div className="max-h-[62dvh] space-y-3 overflow-y-auto pr-1">
                {historyQuery.isLoading ? (
                  <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Loading history…
                  </div>
                ) : historyQuery.isError ? (
                  <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-center text-sm text-destructive">
                    Could not load this customer’s transaction history.
                    <button type="button" onClick={() => void historyQuery.refetch()} className="ml-2 font-bold underline">Try again</button>
                  </div>
                ) : !historyQuery.data?.length ? (
                  <div className="py-10 text-center text-sm text-muted-foreground">No transaction history found.</div>
                ) : historyQuery.data.map(transaction => {
                  const isEarn = transaction.type === "earn";
                  const movedPoints = Math.abs(transaction.pointsEarned);
                  const reward = !isEarn && rewardCatalog.length
                    ? rewardCatalog.reduce((nearest, candidate) =>
                      Math.abs(candidate.pointsRequired - movedPoints) < Math.abs(nearest.pointsRequired - movedPoints) ? candidate : nearest,
                    )
                    : null;
                  const rewardImage = resolveRewardImage(reward?.imageUrl);
                  return (
                    <article key={transaction.id} className="rounded-2xl border border-border/60 bg-card/70 p-3 sm:p-4">
                      <div className="flex items-start gap-3">
                        {!isEarn && (
                          <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl neumorphic-inset">
                            {rewardImage ? <img src={rewardImage} alt={reward?.name ?? "Redeemed reward"} className="h-full w-full object-cover" /> : <Gift className="h-5 w-5 text-primary/70" />}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <strong className="text-sm">{isEarn ? "Points earned" : reward?.name ?? "Points redeemed"}</strong>
                            <strong className={`font-mono ${isEarn ? "text-emerald-600" : "text-red-600"}`}>
                              {isEarn ? "+" : "−"}{movedPoints.toLocaleString(undefined, { maximumFractionDigits: 3 })} pts
                            </strong>
                          </div>
                          {!isEarn && reward && <p className="mt-0.5 text-xs text-muted-foreground">Closest reward · {reward.pointsRequired.toLocaleString()} pts</p>}
                          <p className="mt-1 text-xs text-muted-foreground">
                            {new Date(transaction.createdAt).toLocaleString("en-PH", { timeZone: PH_TIME_ZONE, year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{transaction.stationName || `Station ${transaction.stationId}`}</span>
                            <span>Staff: {transaction.staffName || "—"}</span>
                            <span>Balance after: <strong className="text-foreground">{Number(transaction.balanceAfter).toLocaleString(undefined, { maximumFractionDigits: 3 })} pts</strong></span>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Layout>
  );
}
