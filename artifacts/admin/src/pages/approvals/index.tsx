import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertCircle,
  ArrowDownRight,
  Check,
  CheckCircle2,
  Clock3,
  Fuel,
  History,
  Loader2,
  MapPin,
  RotateCw,
  Search,
  ShieldCheck,
  UserRound,
  X,
  XCircle,
} from "lucide-react";
import {
  getGetAdminCustomerTransactionsQueryKey,
  getListAdminEarnApprovalsQueryKey,
  useGetAdminCustomerTransactions,
  useApproveAdminEarnApproval,
  useListAdminEarnApprovals,
  useRejectAdminEarnApproval,
} from "@workspace/api-client-react";
import type { AdminEarnApproval } from "@workspace/api-client-react";
import { Layout } from "@/components/layout";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/lib/auth";

type ViewFilter = "pending" | "history" | "all";
const LIST_PARAMS = { status: "all" as const, limit: 100 };
const MANILA = "Asia/Manila";

function formatDateTime(value: string | null) {
  if (!value) return { date: "—", time: "—" };
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return { date: "—", time: "—" };
  return {
    date: new Intl.DateTimeFormat("en-PH", {
      timeZone: MANILA,
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(date),
    time: new Intl.DateTimeFormat("en-PH", {
      timeZone: MANILA,
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(date),
  };
}

function points(value: number) {
  return value.toLocaleString("en-PH", { maximumFractionDigits: 3 });
}

function currency(value: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 2,
  }).format(value);
}

function ApprovalCard({
  item,
  onApprove,
  onReject,
  onOpenDetails,
  busy,
}: {
  item: AdminEarnApproval;
  onApprove: (item: AdminEarnApproval) => void;
  onReject: (item: AdminEarnApproval) => void;
  onOpenDetails: (item: AdminEarnApproval) => void;
  busy: boolean;
}) {
  const pending = item.status === "pending";
  const created = formatDateTime(item.createdAt);
  const decided = formatDateTime(item.decidedAt);
  const statusTone = item.status === "approved"
    ? "bg-[#e4f1e9] text-[#286746]"
    : item.status === "rejected"
      ? "bg-[#f6e8e5] text-[#9d493d]"
      : "bg-[#f5edda] text-[#88621e]";

  return (
    <article
      data-testid={`card-approval-${item.id}`}
      role="button"
      tabIndex={0}
      aria-label={`View ${item.customerName || "customer"} transaction history and duplicate match`}
      title="Open customer transaction history and duplicate details"
      onClick={() => onOpenDetails(item)}
      onKeyDown={event => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpenDetails(item);
        }
      }}
      className="group relative cursor-pointer overflow-hidden rounded-2xl border border-border/70 bg-card/90 p-4 shadow-[0_2px_10px_rgba(40,55,73,.05)] transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-[0_10px_24px_rgba(40,55,73,.09)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:p-5"
    >
      <div className="absolute inset-y-0 left-0 w-[3px] bg-primary/70 opacity-70 transition-opacity group-hover:opacity-100" />
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="truncate text-[15px] font-bold text-foreground" data-testid={`text-approval-customer-${item.id}`}>
                {item.customerName || "Customer name unavailable"}
              </h3>
              <span className="font-mono text-[11px] text-muted-foreground">{item.customerPhone || "Phone unavailable"}</span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-primary" />{item.stationName || `Station ${item.stationId}`}</span>
              <span className="text-border">/</span>
              <span>Staff: <span className="font-semibold text-foreground/80">{item.staffName || "Unavailable"}</span></span>
            </div>
          </div>
          <span
            data-testid={`status-approval-${item.id}`}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[.12em] ${statusTone}`}
          >
            {item.status === "approved" ? <CheckCircle2 className="h-3.5 w-3.5" /> : item.status === "rejected" ? <XCircle className="h-3.5 w-3.5" /> : <Clock3 className="h-3.5 w-3.5" />}
            {item.status}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#eef1f3] px-3 py-3 sm:grid-cols-4 sm:px-4">
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[.14em] text-muted-foreground">Fuel</p>
            <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold capitalize text-foreground"><Fuel className="h-3.5 w-3.5 text-[#a64b40]" />{item.fuelType}</p>
          </div>
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[.14em] text-muted-foreground">POINTS ADDED</p>
            <p className="mt-1 font-mono text-xs font-semibold text-foreground">{currency(item.amount)}</p>
          </div>
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[.14em] text-muted-foreground">Points held</p>
            <p className="mt-1 font-mono text-sm font-bold text-[#9e443b]" data-testid={`text-approval-points-${item.id}`}>{points(item.pointsEarned)} <span className="text-[10px] font-semibold">pts</span></p>
          </div>
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[.14em] text-muted-foreground">{pending ? "Submitted" : "Decision time"}</p>
            <p className="mt-1 text-xs font-semibold text-foreground">{pending ? created.date : decided.date}</p>
            <p className="font-mono text-[10px] text-muted-foreground">{pending ? created.time : decided.time} PHT</p>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-border/60 pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 text-[11px] text-muted-foreground">
            {pending ? (
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-[#a64b40]" />Points remain unchanged until this earn is approved.</span>
            ) : (
              <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1" data-testid={`text-approval-auditor-${item.id}`}>
                <UserRound className="h-3.5 w-3.5 shrink-0 text-primary" />
                Decided by <strong className="font-bold text-foreground">{item.decidedByName || item.decidedByUsername || "Unknown admin"}</strong>
                {item.decidedByType && <span className="rounded bg-muted px-1.5 py-0.5 font-semibold capitalize text-muted-foreground">{item.decidedByType === "master" ? "HQ admin" : "Station admin"}</span>}
                {item.transactionId !== null && <span className="font-mono">· Transaction #{item.transactionId}</span>}
              </span>
            )}
            {(item.matchedApprovalId !== null || item.matchedTransactionId !== null) && (
              <div className="mt-1 flex flex-wrap gap-x-3 font-mono text-[10px]">
                {item.matchedApprovalId !== null && <span>Matched earn #{item.matchedApprovalId}</span>}
                {item.matchedTransactionId !== null && <span>Matched transaction #{item.matchedTransactionId}</span>}
              </div>
            )}
          </div>
          {pending && (
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={event => { event.stopPropagation(); onReject(item); }}
                data-testid={`button-reject-approval-${item.id}`}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-red-600 bg-red-600 px-3 text-xs font-bold text-white transition-colors hover:border-red-700 hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
              ><X className="h-3.5 w-3.5" />Reject</button>
              <button
                type="button"
                disabled={busy}
                onClick={event => { event.stopPropagation(); onApprove(item); }}
                data-testid={`button-approve-approval-${item.id}`}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#245f43] px-3.5 text-xs font-bold text-white shadow-sm transition-all hover:bg-[#1d5038] hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50"
              ><Check className="h-3.5 w-3.5" />Approve earn</button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export default function Approvals() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const [view, setView] = useState<ViewFilter>("pending");
  const [search, setSearch] = useState("");
  const [rejectTarget, setRejectTarget] = useState<AdminEarnApproval | null>(null);
  const [detailsTarget, setDetailsTarget] = useState<AdminEarnApproval | null>(null);
  const [actionError, setActionError] = useState("");

  const query = useListAdminEarnApprovals(LIST_PARAMS, {
    query: {
      queryKey: getListAdminEarnApprovalsQueryKey(LIST_PARAMS),
      enabled: isAuthenticated,
    },
  });
  const approve = useApproveAdminEarnApproval({
    mutation: {
      onSuccess: () => {
        setActionError("");
        void queryClient.invalidateQueries({ queryKey: getListAdminEarnApprovalsQueryKey(LIST_PARAMS) });
      },
      onError: () => setActionError("Approval could not be saved. The earn is still pending; try again."),
    },
  });
  const reject = useRejectAdminEarnApproval({
    mutation: {
      onSuccess: () => {
        setActionError("");
        setRejectTarget(null);
        void queryClient.invalidateQueries({ queryKey: getListAdminEarnApprovalsQueryKey(LIST_PARAMS) });
      },
      onError: () => setActionError("Rejection could not be saved. The earn is still pending; try again."),
    },
  });

  const items = query.data?.items ?? [];
  const customerHistory = useGetAdminCustomerTransactions(detailsTarget?.customerId ?? 0, {
    query: {
      queryKey: getGetAdminCustomerTransactionsQueryKey(detailsTarget?.customerId ?? 0),
      enabled: isAuthenticated && detailsTarget !== null,
    },
  });
  const pendingCount = query.data?.pendingCount ?? 0;
  const historyCount = items.filter(item => item.status !== "pending").length;
  const filteredItems = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return items.filter(item => {
      if (view === "pending" && item.status !== "pending") return false;
      if (view === "history" && item.status === "pending") return false;
      if (!needle) return true;
      return [
        item.customerName,
        item.customerPhone,
        item.stationName,
        item.staffName,
        item.decidedByName,
        item.decidedByUsername,
        String(item.id),
        String(item.customerId),
      ].some(value => value?.toLocaleLowerCase().includes(needle));
    });
  }, [items, search, view]);
  const isMutating = approve.isPending || reject.isPending;

  function approveEarn(item: AdminEarnApproval) {
    setActionError("");
    approve.mutate({ approvalId: item.id });
  }

  function confirmReject() {
    if (!rejectTarget) return;
    setActionError("");
    reject.mutate({ approvalId: rejectTarget.id });
  }

  if (!isAuthenticated) return null;

  return (
    <Layout>
      <div className="flex flex-col gap-6 md:gap-7">
        <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div className="mb-2 hidden items-center gap-2 text-[10px] font-bold uppercase tracking-[.18em] text-muted-foreground sm:flex">
              <span className="h-2 w-2 rounded-sm bg-primary" /> Network operations / point integrity
            </div>
            <h1 className="text-3xl font-bold text-foreground">Duplicate earn approvals</h1>
            <p className="mt-1.5 hidden max-w-xl text-sm text-muted-foreground sm:block">
              Review repeat fuel earns before points enter a customer balance. Every decision stays on the record.
            </p>
          </div>
          <div className="hidden items-center gap-2 self-start rounded-xl border border-border/70 bg-card/70 px-3 py-2 text-xs font-semibold text-muted-foreground sm:flex sm:self-auto">
            <ShieldCheck className="h-4 w-4 text-primary" /> Station access enforced
          </div>
        </header>

        <section className="hidden sm:grid sm:grid-cols-[1.35fr_1fr_1fr] sm:gap-3">
          <div className="relative min-w-0 overflow-hidden rounded-2xl bg-[#263d3a] px-2.5 py-3 text-[#f1f0e9] shadow-[0_8px_20px_rgba(38,61,58,.16)] sm:px-5 sm:py-4">
            <div className="absolute -right-3 -top-8 h-28 w-28 rounded-full border border-white/10" />
            <div className="absolute -right-1 -top-6 h-20 w-20 rounded-full border border-white/10" />
            <div className="relative flex min-w-0 items-center justify-between gap-2 sm:gap-4">
              <div className="min-w-0">
                <p className="text-[9px] font-bold uppercase leading-tight tracking-[.12em] text-[#c7d4cd] sm:text-[10px] sm:tracking-[.16em]">Awaiting review</p>
                <p className="mt-1 font-mono text-2xl font-bold tracking-tight sm:text-3xl" data-testid="text-approvals-pending-count">{query.isLoading ? "—" : pendingCount}</p>
                <p className="mt-1 text-[9px] leading-snug text-[#c7d4cd] sm:text-[11px]">Pending held earns across your stations</p>
              </div>
              <div className="hidden h-12 w-12 place-items-center rounded-2xl bg-white/10 sm:grid"><Clock3 className="h-5 w-5 text-[#e1c987]" /></div>
            </div>
          </div>
          <div className="flex min-w-0 items-center justify-between gap-2 rounded-2xl border border-border/70 bg-card/80 px-2.5 py-3 sm:px-4 sm:py-4">
            <div className="min-w-0">
              <p className="text-[9px] font-bold uppercase leading-tight tracking-[.1em] text-muted-foreground sm:text-[10px] sm:tracking-[.14em]">Decision history</p>
              <p className="mt-1 font-mono text-xl font-bold text-foreground sm:text-2xl" data-testid="text-approvals-history-count">{query.isLoading ? "—" : historyCount}</p>
              <p className="text-[9px] leading-snug text-muted-foreground sm:text-[11px]">Resolved records in this list</p>
            </div>
            <div className="hidden h-10 w-10 place-items-center rounded-xl bg-[#e8e6da] text-[#75663f] sm:grid"><History className="h-4.5 w-4.5" /></div>
          </div>
          <div className="flex min-w-0 items-center justify-between gap-2 rounded-2xl border border-border/70 bg-card/80 px-2.5 py-3 sm:px-4 sm:py-4">
            <div className="min-w-0">
              <p className="text-[9px] font-bold uppercase leading-tight tracking-[.1em] text-muted-foreground sm:text-[10px] sm:tracking-[.14em]">Review standard</p>
              <p className="mt-1 text-[10px] font-bold leading-tight text-foreground sm:text-sm">One decision. Clear trail.</p>
              <p className="text-[9px] leading-snug text-muted-foreground sm:text-[11px]">Approvals credit stored points only</p>
            </div>
            <div className="hidden h-10 w-10 place-items-center rounded-xl bg-[#f1e2df] text-[#a64b40] sm:grid"><Activity className="h-4.5 w-4.5" /></div>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-border/70 bg-card/75 shadow-[0_5px_18px_rgba(40,55,73,.06)]">
          <div className="flex flex-col gap-3 border-b border-border/60 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="grid w-full grid-cols-3 items-center gap-1 rounded-xl bg-[#e9ecee] p-1 sm:flex sm:w-auto sm:flex-wrap" role="tablist" aria-label="Approval records">
              {([
                ["pending", "Pending", pendingCount],
                ["history", "History", historyCount],
                ["all", "All records", query.data?.total ?? 0],
              ] as const).map(([key, label, count]) => (
                <button
                  type="button"
                  key={key}
                  role="tab"
                  aria-selected={view === key}
                  onClick={() => setView(key)}
                  data-testid={`tab-approvals-${key}`}
                  className={`inline-flex h-9 min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1 text-[10px] font-bold transition-all sm:gap-2 sm:px-3 sm:text-xs ${view === key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {label}<span className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] ${view === key ? "bg-primary/10 text-primary" : "bg-black/[.045] text-muted-foreground"}`}>{query.isLoading ? "…" : count}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <label className="relative min-w-0 flex-1 sm:w-[260px] sm:flex-none">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                  placeholder="Search name, phone, station…"
                  aria-label="Search approval records"
                  data-testid="input-approval-search"
                  className="h-10 w-full rounded-xl border border-border/80 bg-background/65 pl-9 pr-3 text-xs outline-none transition-colors placeholder:text-muted-foreground/80 focus:border-primary/50"
                />
              </label>
              <button
                type="button"
                onClick={() => void query.refetch()}
                disabled={query.isFetching}
                aria-label="Refresh approval records"
                data-testid="button-refresh-approvals"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-border/70 bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-primary disabled:opacity-50"
              ><RotateCw className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} /></button>
            </div>
          </div>

          {query.isFetching && !query.isLoading && (
            <div className="border-b border-border/60 bg-primary/[.035] px-5 py-2 text-[11px] font-medium text-muted-foreground">Updating approval records…</div>
          )}
          {actionError && (
            <div role="alert" data-testid="alert-approval-action-error" className="mx-4 mt-4 flex items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/[.06] px-3 py-2.5 text-xs font-semibold text-destructive sm:mx-5">
              <AlertCircle className="h-4 w-4 shrink-0" />{actionError}
            </div>
          )}

          {query.isLoading ? (
            <div className="space-y-3 p-4 sm:p-5" aria-label="Loading approval records">
              {Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-[158px] w-full rounded-2xl" />)}
            </div>
          ) : query.isError ? (
            <div className="flex min-h-64 flex-col items-center justify-center px-6 py-12 text-center">
              <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-destructive/10 text-destructive"><AlertCircle className="h-5 w-5" /></div>
              <h2 className="font-bold text-foreground">Approval records unavailable</h2>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">The review service did not respond. No decision was changed.</p>
              <button type="button" onClick={() => void query.refetch()} data-testid="button-retry-approvals" className="mt-4 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:opacity-90">Retry</button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="flex min-h-64 flex-col items-center justify-center px-6 py-12 text-center">
              <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-[#e9ecee] text-muted-foreground">{view === "history" ? <History className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5 text-[#397653]" />}</div>
              <h2 className="font-bold text-foreground">{search ? "No matching approval records" : view === "pending" ? "Nothing needs review" : "No decision history yet"}</h2>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                {search ? "Try a different customer, phone, staff member, or station." : view === "pending" ? "Held repeat earns will appear here when they need a decision." : "Resolved approval decisions will be recorded here."}
              </p>
              {search && <button type="button" onClick={() => setSearch("")} data-testid="button-clear-approval-search" className="mt-3 text-xs font-bold text-primary hover:underline">Clear search</button>}
            </div>
          ) : (
            <div className="space-y-3 p-4 sm:p-5">
              {filteredItems.map(item => (
                <ApprovalCard
                  key={item.id}
                  item={item}
                  onApprove={approveEarn}
                  onReject={setRejectTarget}
                  onOpenDetails={setDetailsTarget}
                  busy={isMutating}
                />
              ))}
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-1 text-[11px] text-muted-foreground">
                <span data-testid="text-approval-result-count">Showing <strong className="text-foreground">{filteredItems.length}</strong> record{filteredItems.length === 1 ? "" : "s"}</span>
                <span>Up to 100 most recent records · All times Philippines time</span>
              </div>
            </div>
          )}
        </section>
      </div>
      {detailsTarget && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-3 sm:p-5"
          role="presentation"
          onClick={event => {
            if (event.target === event.currentTarget) setDetailsTarget(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="approval-customer-details-title"
            data-testid="dialog-approval-customer-details"
            className="max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-border/70 bg-card p-5 shadow-2xl sm:p-7"
          >
            <header className="mb-5 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-primary">
                  <History className="h-4 w-4" /> Customer and duplicate details
                </p>
                <h2 id="approval-customer-details-title" className="mt-1 truncate text-xl font-bold text-foreground">
                  {detailsTarget.customerName || "Customer"}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {detailsTarget.customerPhone || "Phone unavailable"} · {detailsTarget.stationName || `Station ${detailsTarget.stationId}`}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close customer and duplicate details"
                onClick={() => setDetailsTarget(null)}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-background text-muted-foreground hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </header>

            <div className="mb-5 rounded-2xl border border-[#d9c998]/60 bg-[#f5edda]/60 p-4">
              <h3 className="text-sm font-bold text-foreground">Held repeat earn</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                This submitted earn is being reviewed as a possible duplicate. Its points have not been added to the customer’s balance.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div><span className="block text-muted-foreground">Approval</span><strong>#{detailsTarget.id} · {detailsTarget.status}</strong></div>
                <div><span className="block text-muted-foreground">Points held</span><strong>{points(detailsTarget.pointsEarned)} pts</strong></div>
                <div><span className="block text-muted-foreground">Fuel amount</span><strong>{currency(detailsTarget.amount)}</strong></div>
                <div><span className="block text-muted-foreground">Submitted</span><strong>{formatDateTime(detailsTarget.createdAt).date} · {formatDateTime(detailsTarget.createdAt).time}</strong></div>
              </div>
              {(detailsTarget.matchedTransactionId !== null || detailsTarget.matchedApprovalId !== null) && (
                <div className="mt-3 rounded-xl bg-white/60 p-3 text-xs">
                  <strong className="text-foreground">Possible earlier match</strong>
                  {detailsTarget.matchedTransactionId !== null && (
                    <p className="mt-1 text-muted-foreground">
                      Transaction #{detailsTarget.matchedTransactionId}
                      {customerHistory.data?.find(row => row.id === detailsTarget.matchedTransactionId)
                        ? ` · ${points(Math.abs(Number(customerHistory.data.find(row => row.id === detailsTarget.matchedTransactionId)!.pointsEarned)))} pts`
                        : ""}
                    </p>
                  )}
                  {detailsTarget.matchedApprovalId !== null && (
                    <p className="mt-1 text-muted-foreground">
                      Approval #{detailsTarget.matchedApprovalId}
                      {items.find(row => row.id === detailsTarget.matchedApprovalId)
                        ? ` · ${items.find(row => row.id === detailsTarget.matchedApprovalId)!.status} · ${points(items.find(row => row.id === detailsTarget.matchedApprovalId)!.pointsEarned)} pts`
                        : ""}
                    </p>
                  )}
                </div>
              )}
            </div>

            <h3 className="mb-3 text-sm font-bold text-foreground">Customer transaction history</h3>
            <div className="space-y-3">
              {customerHistory.isLoading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading transaction history…
                </div>
              ) : customerHistory.isError ? (
                <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-center text-sm text-destructive">
                  Could not load this customer’s transaction history.
                  <button type="button" onClick={() => void customerHistory.refetch()} className="ml-2 font-bold underline">Try again</button>
                </div>
              ) : !customerHistory.data?.length ? (
                <p className="py-8 text-center text-sm text-muted-foreground">No recorded transactions for this customer.</p>
              ) : (
                customerHistory.data.map(transaction => {
                  const isEarn = transaction.type === "earn";
                  const isMatched = transaction.id === detailsTarget.matchedTransactionId;
                  return (
                    <article
                      key={transaction.id}
                      className={`rounded-2xl border p-4 ${isMatched ? "border-[#c7a957] bg-[#f5edda]/60 ring-1 ring-[#c7a957]/30" : "border-border/60 bg-card/70"}`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <strong className="text-sm text-foreground">
                          {isEarn ? "Points earned" : transaction.type === "redeem" ? "Points redeemed" : "Points adjusted"}
                          {isMatched && <span className="ml-2 rounded-full bg-[#e9dba9] px-2 py-0.5 text-[10px] font-bold text-[#6e5a1d]">POSSIBLE MATCH</span>}
                        </strong>
                        <strong className={`font-mono ${isEarn ? "text-emerald-600" : "text-red-600"}`}>
                          {isEarn ? "+" : "−"}{points(Math.abs(Number(transaction.pointsEarned)))} pts
                        </strong>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Transaction #{transaction.id} · {new Date(transaction.createdAt).toLocaleString("en-PH", { timeZone: MANILA })}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{transaction.stationName || `Station ${transaction.stationId}`}</span>
                        <span>Staff: {transaction.staffName || "—"}</span>
                        {transaction.fuelType && <span>Fuel: {transaction.fuelType}{transaction.amount != null ? ` · ${currency(Number(transaction.amount))}` : ""}</span>}
                        <span>Balance after: <strong className="text-foreground">{points(Number(transaction.balanceAfter))} pts</strong></span>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        </div>
      )}
      {rejectTarget && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-[#1d2935]/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={event => { if (event.target === event.currentTarget && !reject.isPending) setRejectTarget(null); }}>
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="reject-approval-title"
            aria-describedby="reject-approval-description"
            data-testid="dialog-reject-approval"
            className="w-full max-w-md overflow-hidden rounded-t-3xl border border-border/70 bg-card p-5 shadow-[0_22px_70px_rgba(20,30,40,.24)] sm:rounded-3xl sm:p-6"
          >
            <div className="mb-4 grid h-11 w-11 place-items-center rounded-2xl bg-[#f6e8e5] text-[#9d493d]"><XCircle className="h-5 w-5" /></div>
            <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#9d493d]">Confirm rejection</p>
            <h2 id="reject-approval-title" className="mt-1 text-xl font-bold text-foreground">Reject this held earn?</h2>
            <p id="reject-approval-description" className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {rejectTarget.customerName || "This customer"} · {rejectTarget.stationName || `Station ${rejectTarget.stationId}`} requested <strong className="font-mono text-foreground">{points(rejectTarget.pointsEarned)} points</strong>. Rejecting awards no points and cannot be undone here.
            </p>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" disabled={reject.isPending} onClick={() => setRejectTarget(null)} data-testid="button-cancel-rejection" className="h-10 rounded-xl border border-border px-4 text-sm font-bold text-foreground transition-colors hover:bg-muted disabled:opacity-50">Keep pending</button>
              <button type="button" disabled={reject.isPending} onClick={confirmReject} data-testid="button-confirm-rejection" className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#9d493d] px-4 text-sm font-bold text-white transition-colors hover:bg-[#863c32] disabled:cursor-not-allowed disabled:opacity-60">
                {reject.isPending ? <><RotateCw className="h-4 w-4 animate-spin" />Saving decision…</> : <><ArrowDownRight className="h-4 w-4" />Reject and award 0 points</>}
              </button>
            </div>
          </section>
        </div>
      )}
    </Layout>
  );
}
