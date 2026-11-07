//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useMemo, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { useIsMobile } from "@/hooks/use-mobile";
import { useQueryClient } from "@tanstack/react-query";
import { Layout } from "@/components/layout";
import { useAuth } from "@/lib/auth";
import {
  useListAdminCustomers,
  getListAdminCustomersQueryKey,
  useListStations,
  getListStationsQueryKey,
  useUpdateCustomer,
  useDeleteCustomer,
  useAdminAdjustPoints,
  useAdminVerifyPassword,
  useAdminBatchDeleteCustomers,
  useAdminBatchAdjustPoints,
  useListAdminCustomerNameEdits,
  useGetAdminCustomerTransactions,
  getGetAdminCustomerTransactionsQueryKey,
  useVoidAdminTransaction,
  useRestoreAdminTransaction,
  getListAdminCustomerNameEditsQueryKey,
  ListAdminCustomersSortBy,
  ListAdminCustomersSortDir,
} from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Search,
  Users,
  ArrowDownAZ,
  ArrowUpZA,
  ArrowDown10,
  ArrowUp01,
  ChevronDown,
  MoreVertical,
  Pencil,
  PlusCircle,
  MinusCircle,
  Trash2,
  Undo2,
  Loader2,
  X,
  ShieldCheck,
  CheckSquare,
  Edit2,
  Check,
  FileDown,
  History,
  QrCode,
  Phone,
} from "lucide-react";
import * as XLSX from "xlsx";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";

// ─── Types ────────────────────────────────────────────────────────────────────
type AdminCustomerRow = {
  id: number;
  fullName: string;
  phone: string;
  qrCode: string;
  points: number;
  stationId: number;
  stationName: string;
  pointsAddedToday: number;
  staffToday?: string | null;
};

type ModalMode = "history" | "edit" | "add" | "minus" | "delete" | null;
type BatchAction = "delete" | "add" | "minus" | null;
type BatchStep = "password" | "input";

// ─── Kebab menu component ─────────────────────────────────────────────────────
function KebabMenu({
  customer,
  onEdit,
  onAdd,
  onMinus,
  onDelete,
}: {
  customer: AdminCustomerRow;
  onEdit: (c: AdminCustomerRow) => void;
  onAdd: (c: AdminCustomerRow) => void;
  onMinus: (c: AdminCustomerRow) => void;
  onDelete: (c: AdminCustomerRow) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const item = (
    icon: React.ReactNode,
    label: string,
    onClick: () => void,
    danger?: boolean
  ) => (
    <button
      onClick={() => { onClick(); setOpen(false); }}
      className={`w-full flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium text-left transition-colors ${
        danger
          ? "text-destructive hover:bg-destructive/10"
          : "text-foreground hover:bg-primary/10"
      }`}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div ref={ref} className="relative flex justify-center">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-8 h-8 rounded-xl neumorphic flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {open && (
        <div className="absolute right-0 top-9 z-50 w-44 neumorphic rounded-2xl overflow-hidden py-1.5 bg-background shadow-xl">
          {item(<Pencil className="w-4 h-4" />, "Edit", () => onEdit(customer))}
          {item(<PlusCircle className="w-4 h-4 text-primary" />, "Add Points", () => onAdd(customer))}
          {item(<MinusCircle className="w-4 h-4 text-amber-600" />, "Minus Points", () => onMinus(customer))}
          <div className="my-1 border-t border-border/40" />
          {item(<Trash2 className="w-4 h-4" />, "Delete", () => onDelete(customer), true)}
        </div>
      )}
    </div>
  );
}

// ─── Modal ────────────────────────────────────────────────────────────────────
function Modal({
  open,
  onClose,
  title,
  children,
  maxWidthClass = "max-w-md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <div className={`relative z-10 w-full ${maxWidthClass} max-h-[90vh] overflow-hidden neumorphic rounded-3xl p-6 bg-background`}>
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-xl font-bold text-foreground">{title}</h2>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-xl neumorphic flex items-center justify-center text-muted-foreground hover:text-foreground"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function Customers() {
  const queryClient = useQueryClient();

  const [searchTerm, setSearchTerm] = useState(
    () => new URLSearchParams(window.location.search).get("search") ?? "",
  );
  const [requestedHistoryCustomerId] = useState(() => {
    const value = Number(new URLSearchParams(window.location.search).get("customerId"));
    return Number.isInteger(value) && value > 0 ? value : null;
  });
  const requestedHistoryHandled = useRef(false);
  const [selectedStationId, setSelectedStationId] = useState<number | undefined>(undefined);
  const [sortBy, setSortBy] = useState<ListAdminCustomersSortBy>("name");
  const [sortDir, setSortDir] = useState<ListAdminCustomersSortDir>("asc");
  const [stationDropdownOpen, setStationDropdownOpen] = useState(false);
  const stationDropdownRef = useRef<HTMLDivElement>(null);
  const stationTriggerRef = useRef<HTMLButtonElement>(null);
  const stationMenuRef = useRef<HTMLDivElement>(null);
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number; width: number }>({ top: 0, left: 0, width: 220 });
  const [viewMode, setViewMode] = useState<"customers" | "nameChanges">("customers");
  const [exportLoading, setExportLoading] = useState(false);

  // Export all customers — tries Excel (.xlsx), falls back to CSV
  const handleExportExcel = async () => {
    if (exportLoading) return;
    setExportLoading(true);
    try {
      const qs = selectedStationId !== undefined ? `?stationId=${selectedStationId}` : "";
      const token = localStorage.getItem("admin_token") ?? "";
      const res = await fetch(`/api/admin/customers/export${qs}`, {
        headers: { Authorization: token ? `Bearer ${token}` : "" },
      });
      if (!res.ok) throw new Error("Export failed");
      const rows: any[] = await res.json();

      // Build friendly row data used by both xlsx and CSV paths
      const wsData = rows.map(r => ({
        "Full Name":       r.fullName ?? "",
        "Phone":           r.phone ?? "",
        "Points":          r.points ?? 0,
        "Station":         r.stationName ?? "",
        "Registered Date": r.createdAt
          ? new Date(r.createdAt).toLocaleDateString("en-US", {
              year: "numeric", month: "short", day: "numeric",
            })
          : "",
      }));

      // Filename: "r1 january 6 2026 customer file"
      const now = new Date();
      const monthName = now.toLocaleDateString("en-US", { month: "long" }).toLowerCase();
      const day = now.getDate();
      const year = now.getFullYear();
      const baseName = `r1 ${monthName} ${day} ${year} customer file`;

      // ── Try Excel first ──────────────────────────────────────────────────
      let xlsxOk = false;
      try {
        const ws = XLSX.utils.json_to_sheet(wsData);
        ws["!cols"] = [
          { wch: 30 }, // Full Name
          { wch: 18 }, // Phone
          { wch: 12 }, // Points
          { wch: 24 }, // Station
          { wch: 20 }, // Registered Date
        ];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Customers");
        XLSX.writeFile(wb, `${baseName}.xlsx`);
        xlsxOk = true;
      } catch (_xlsxErr) {
        console.warn("xlsx export failed, falling back to CSV", _xlsxErr);
      }

      // ── CSV fallback ─────────────────────────────────────────────────────
      if (!xlsxOk) {
        const headers = ["Full Name", "Phone", "Points", "Station", "Registered Date"];
        const escape = (v: string | number) => {
          const s = String(v);
          return s.includes(",") || s.includes('"') || s.includes("\n")
            ? `"${s.replace(/"/g, '""')}"`
            : s;
        };
        const csvLines = [
          headers.join(","),
          ...wsData.map(r =>
            [r["Full Name"], r["Phone"], r["Points"], r["Station"], r["Registered Date"]]
              .map(escape)
              .join(",")
          ),
        ];
        const blob = new Blob([csvLines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
        const url  = URL.createObjectURL(blob);
        const a    = document.createElement("a");
        a.href     = url;
        a.download = `${baseName}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      console.error("Export error:", err);
    } finally {
      setExportLoading(false);
    }
  };

  // Open dropdown: calculate position from trigger button
  const openStationDropdown = () => {
    if (stationTriggerRef.current) {
      const rect = stationTriggerRef.current.getBoundingClientRect();
      setDropdownPos({
        top: rect.bottom + window.scrollY + 6,
        left: rect.left + window.scrollX,
        width: Math.max(rect.width, 220),
      });
    }
    setStationDropdownOpen(o => !o);
  };

  // Close station dropdown when clicking outside both trigger and portal menu
  useEffect(() => {
    if (!stationDropdownOpen) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      const insideTrigger = stationDropdownRef.current?.contains(target);
      const insideMenu = stationMenuRef.current?.contains(target);
      if (!insideTrigger && !insideMenu) setStationDropdownOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [stationDropdownOpen]);

  const isMobile = useIsMobile();

  // Modal state
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [activeCustomer, setActiveCustomer] = useState<AdminCustomerRow | null>(null);
  const [returnToHistoryAfterAdd, setReturnToHistoryAfterAdd] = useState(false);
  const [transactionDeleteConfirmation, setTransactionDeleteConfirmation] = useState<{
    id: number;
    isEarn: boolean;
    points: number;
    customerName: string;
  } | null>(null);

  // Form fields
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [pointsAmount, setPointsAmount] = useState("");
  const [formError, setFormError] = useState("");

  // Batch selection + batch action state
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [batchAction, setBatchAction] = useState<BatchAction>(null);
  const [batchStep, setBatchStep] = useState<BatchStep>("password");
  const [batchPassword, setBatchPassword] = useState("");
  const [batchAmount, setBatchAmount] = useState("");
  const [batchError, setBatchError] = useState("");

  // Mutations
  const updateMutation = useUpdateCustomer();
  const deleteMutation = useDeleteCustomer();
  const adjustMutation = useAdminAdjustPoints();
  const verifyPasswordMutation = useAdminVerifyPassword();
  const batchDeleteMutation = useAdminBatchDeleteCustomers();
  const batchPointsMutation = useAdminBatchAdjustPoints();
  const voidTransactionMutation = useVoidAdminTransaction({
    mutation: {
      onSuccess: (result) => {
        setTransactionDeleteConfirmation(null);
        setActiveCustomer((current) =>
          current?.id === result.customerId
            ? { ...current, points: result.newBalance }
            : current,
        );
        queryClient.invalidateQueries({
          queryKey: getGetAdminCustomerTransactionsQueryKey(result.customerId),
        });
        queryClient.invalidateQueries({ queryKey: getListAdminCustomersQueryKey() });
        queryClient.invalidateQueries({ queryKey: ["admin-monthly-points"] });
        queryClient.invalidateQueries({ queryKey: ["admin-monthly-points-day"] });
        queryClient.invalidateQueries({ queryKey: ["admin-analytics"] });
      },
      onError: () => {
        setTransactionDeleteConfirmation(null);
        window.alert("The transaction could not be voided. No changes were made.");
      },
    },
  });
  const restoreTransactionMutation = useRestoreAdminTransaction({
    mutation: {
      onSuccess: (result) => {
        setActiveCustomer((current) =>
          current?.id === result.customerId
            ? { ...current, points: result.newBalance }
            : current,
        );
        queryClient.invalidateQueries({
          queryKey: getGetAdminCustomerTransactionsQueryKey(result.customerId),
        });
        queryClient.invalidateQueries({ queryKey: getListAdminCustomersQueryKey() });
        queryClient.invalidateQueries({ queryKey: ["admin-monthly-points"] });
        queryClient.invalidateQueries({ queryKey: ["admin-monthly-points-day"] });
        queryClient.invalidateQueries({ queryKey: ["admin-analytics"] });
      },
      onError: () => {
        window.alert("The transaction could not be restored. It may have passed the 30-day restore window, or the customer may not have enough points for a redemption.");
      },
    },
  });

  const params = useMemo(() => ({
    ...(selectedStationId !== undefined ? { stationId: selectedStationId } : {}),
    ...(searchTerm ? { search: searchTerm } : {}),
    sortBy,
    sortDir,
  }), [selectedStationId, searchTerm, sortBy, sortDir]);

  const { data: customers, isLoading } = useListAdminCustomers(params, {
    query: {
      queryKey: getListAdminCustomersQueryKey(params),
      refetchInterval: 30000,
    },
  });

  const nameEditParams = selectedStationId !== undefined
    ? { stationId: selectedStationId, limit: 100 }
    : { limit: 100 };
  const { data: nameEdits, isLoading: nameEditsLoading } = useListAdminCustomerNameEdits(nameEditParams, {
    query: {
      queryKey: getListAdminCustomerNameEditsQueryKey(nameEditParams),
      refetchInterval: 30000,
    },
  });

  const { isMaster, allowedStations: allowedStationIds } = useAuth();
  const { data: allStations } = useListStations({
    query: { queryKey: getListStationsQueryKey() },
  });
  // Sub-accounts only see their assigned stations
  const stations = useMemo(() =>
    !isMaster && allowedStationIds.length > 0
      ? (allStations ?? []).filter(s => allowedStationIds.includes(s.id))
      : allStations,
    [allStations, isMaster, allowedStationIds],
  );

  const selectedStation = stations?.find(s => s.id === selectedStationId);
  const stationNamesById = useMemo(
    () => new Map((allStations ?? []).map(station => [station.id, station.name])),
    [allStations],
  );

  const {
    data: customerTransactions,
    isLoading: customerHistoryLoading,
    isError: customerHistoryError,
  } = useGetAdminCustomerTransactions(activeCustomer?.id ?? 0, {
    query: {
      queryKey: getGetAdminCustomerTransactionsQueryKey(activeCustomer?.id ?? 0),
      enabled: modalMode === "history" && activeCustomer !== null,
      staleTime: 15_000,
    },
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: getListAdminCustomersQueryKey() });
  };

  // Open helpers
  const openHistory = (c: AdminCustomerRow) => {
    setActiveCustomer(c);
    setModalMode("history");
  };
  useEffect(() => {
    if (!requestedHistoryCustomerId || requestedHistoryHandled.current || isLoading) return;
    requestedHistoryHandled.current = true;
    const customer = customers?.find(row => row.id === requestedHistoryCustomerId);
    if (customer) {
      setActiveCustomer(customer as AdminCustomerRow);
      setModalMode("history");
    }
  }, [customers, isLoading, requestedHistoryCustomerId]);
  const openEdit = (c: AdminCustomerRow) => {
    setActiveCustomer(c);
    setEditName(c.fullName);
    setEditPhone(c.phone);
    setFormError("");
    setModalMode("edit");
  };
  const openAdd = (c: AdminCustomerRow, returnToHistory = false) => {
    setActiveCustomer(c);
    setPointsAmount("");
    setFormError("");
    setReturnToHistoryAfterAdd(returnToHistory);
    setModalMode("add");
  };
  const openMinus = (c: AdminCustomerRow) => {
    setActiveCustomer(c);
    setPointsAmount("");
    setFormError("");
    setModalMode("minus");
  };
  const openDelete = (c: AdminCustomerRow) => {
    setActiveCustomer(c);
    setModalMode("delete");
  };

  const closeModal = () => {
    setModalMode(null);
    setActiveCustomer(null);
    setFormError("");
    setReturnToHistoryAfterAdd(false);
  };

  const closeAddModal = () => {
    if (returnToHistoryAfterAdd && activeCustomer) {
      setModalMode("history");
      setFormError("");
      setReturnToHistoryAfterAdd(false);
      return;
    }
    closeModal();
  };

  // Submit handlers
  const handleEdit = async () => {
    if (!activeCustomer) return;
    setFormError("");
    if (!editName.trim() && !editPhone.trim()) {
      setFormError("Enter at least one field to update.");
      return;
    }
    try {
      await updateMutation.mutateAsync({
        id: activeCustomer.id,
        data: {
          ...(editName.trim() ? { fullName: editName.trim() } : {}),
          ...(editPhone.trim() ? { phone: editPhone.trim() } : {}),
        },
      });
      invalidate();
      closeModal();
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      setFormError(status === 409 ? "Phone number already registered." : "Failed to update customer.");
    }
  };

  const handleAdjust = async (sign: 1 | -1) => {
    if (!activeCustomer) return;
    setFormError("");
    const n = parseFloat(pointsAmount);
    if (isNaN(n) || n <= 0) {
      setFormError("Enter a valid positive number.");
      return;
    }
    try {
      const updatedCustomer = await adjustMutation.mutateAsync({
        id: activeCustomer.id,
        data: {
          delta: sign * n,
          ...(sign > 0 ? { stationId: selectedStationId ?? activeCustomer.stationId } : {}),
        },
      });
      invalidate();
      if (sign > 0 && returnToHistoryAfterAdd) {
        setActiveCustomer((current) =>
          current?.id === updatedCustomer.id
            ? { ...current, points: updatedCustomer.points }
            : current,
        );
        queryClient.invalidateQueries({
          queryKey: getGetAdminCustomerTransactionsQueryKey(updatedCustomer.id),
        });
        setPointsAmount("");
        setModalMode("history");
        setReturnToHistoryAfterAdd(false);
      } else {
        closeModal();
      }
    } catch {
      setFormError("Failed to adjust points.");
    }
  };

  const handleDelete = async () => {
    if (!activeCustomer) return;
    try {
      await deleteMutation.mutateAsync({ id: activeCustomer.id });
      invalidate();
      closeModal();
    } catch {
      setFormError("Failed to delete customer.");
    }
  };

  // ── Batch selection helpers ───────────────────────────────────────────
  const toggleSelectOne = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allVisibleSelected = !!customers?.length && customers.every(c => selectedIds.has(c.id));
  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set((customers ?? []).map(c => c.id)));
    }
  };

  const openBatchAction = (action: Exclude<BatchAction, null>) => {
    setBatchAction(action);
    setBatchStep("password");
    setBatchPassword("");
    setBatchAmount("");
    setBatchError("");
  };

  const closeBatchModal = () => {
    setBatchAction(null);
    setBatchStep("password");
    setBatchPassword("");
    setBatchAmount("");
    setBatchError("");
  };

  const isBatchBusy = verifyPasswordMutation.isPending || batchDeleteMutation.isPending || batchPointsMutation.isPending;

  const handleBatchPasswordSubmit = async () => {
    setBatchError("");
    if (!batchPassword.trim()) {
      setBatchError("Enter the HQ admin password.");
      return;
    }
    try {
      const result = await verifyPasswordMutation.mutateAsync({ data: { password: batchPassword } });
      if (!result.valid) {
        setBatchError("Incorrect admin password.");
        return;
      }
      if (batchAction === "delete") {
        await runBatchDelete();
      } else {
        setBatchStep("input");
      }
    } catch {
      setBatchError("Failed to verify password. Try again.");
    }
  };

  const runBatchDelete = async () => {
    try {
      await batchDeleteMutation.mutateAsync({ data: { ids: [...selectedIds], password: batchPassword } });
      invalidate();
      setSelectedIds(new Set());
      closeBatchModal();
    } catch {
      setBatchError("Failed to delete selected customers.");
    }
  };

  const handleBatchPointsSubmit = async () => {
    setBatchError("");
    const n = parseFloat(batchAmount);
    if (isNaN(n) || n <= 0) {
      setBatchError("Enter a valid positive number.");
      return;
    }
    const delta = batchAction === "minus" ? -n : n;
    try {
      await batchPointsMutation.mutateAsync({ data: { ids: [...selectedIds], delta, password: batchPassword } });
      invalidate();
      setSelectedIds(new Set());
      closeBatchModal();
    } catch {
      setBatchError("Failed to update points for selected customers.");
    }
  };

  const toggleSort = (col: ListAdminCustomersSortBy) => {
    if (sortBy === col) {
      setSortDir(d => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir(col === "points" ? "desc" : "asc");
    }
  };

  const SortIcon = ({ col }: { col: ListAdminCustomersSortBy }) => {
    if (sortBy !== col) return null;
    if (col === "points") {
      return sortDir === "desc"
        ? <ArrowDown10 className="ml-1 w-3.5 h-3.5 inline text-primary" />
        : <ArrowUp01 className="ml-1 w-3.5 h-3.5 inline text-primary" />;
    }
    return sortDir === "asc"
      ? <ArrowDownAZ className="ml-1 w-3.5 h-3.5 inline text-primary" />
      : <ArrowUpZA className="ml-1 w-3.5 h-3.5 inline text-primary" />;
  };

  const thClass = "px-4 py-3 text-xs font-bold text-muted-foreground uppercase tracking-wider whitespace-nowrap";
  const tdClass = "px-4 py-4 whitespace-nowrap";
  const isBusy = updateMutation.isPending || deleteMutation.isPending || adjustMutation.isPending;

  return (
    <Layout>
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Customers</h1>
          <p className="text-muted-foreground mt-1">Network-wide member directory</p>
        </div>

        {/* Filters */}
        <div className="neumorphic p-5 flex flex-col sm:flex-row gap-4 items-start sm:items-center">
          {/* View mode segmented pill */}
          <div className="flex items-center neumorphic-inset rounded-2xl p-1 gap-1 shrink-0">
            <button
              onClick={() => setViewMode("customers")}
              className={`flex items-center gap-2 px-4 h-9 rounded-xl text-sm font-semibold transition-all duration-200 ${
                viewMode === "customers"
                  ? "bg-primary text-white shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>Customers</span>
            </button>
            <button
              onClick={() => setViewMode("nameChanges")}
              className={`flex items-center gap-2 px-4 h-9 rounded-xl text-sm font-semibold transition-all duration-200 ${
                viewMode === "nameChanges"
                  ? "bg-primary text-white shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Edit2 className="w-3.5 h-3.5 shrink-0" />
              <span>Name Changes</span>
            </button>
          </div>

          {/* Export to Excel — desktop only (hidden on mobile) */}
          <button
            onClick={handleExportExcel}
            disabled={exportLoading}
            className="hidden sm:flex items-center gap-2 h-10 px-4 rounded-2xl neumorphic text-sm font-semibold text-foreground hover:text-primary disabled:opacity-50 disabled:cursor-not-allowed transition-colors shrink-0"
            title={selectedStationId !== undefined ? "Export filtered station's customers to Excel" : "Export all customers to Excel"}
          >
            {exportLoading
              ? <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              : <FileDown className="w-4 h-4 shrink-0" />
            }
            <span>{exportLoading ? "Exporting…" : "Export Excel"}</span>
          </button>

          {/* Station filter */}
          <div className="relative" ref={stationDropdownRef}>
            <div className="flex items-center gap-1">
              <button
                ref={stationTriggerRef}
                onClick={openStationDropdown}
                className={`flex items-center gap-2 h-12 px-5 rounded-2xl text-sm font-semibold min-w-[160px] justify-between transition-all ${
                  selectedStationId !== undefined
                    ? "bg-primary text-white shadow-md"
                    : "neumorphic text-foreground"
                }`}
              >
                <span>{selectedStation ? selectedStation.name : "All Stations"}</span>
                <ChevronDown className={`w-4 h-4 transition-transform ${stationDropdownOpen ? "rotate-180" : ""} ${selectedStationId !== undefined ? "text-white/70" : "text-muted-foreground"}`} />
              </button>
              {selectedStationId !== undefined && (
                <button
                  onClick={() => { setSelectedStationId(undefined); setStationDropdownOpen(false); }}
                  className="h-12 w-10 rounded-2xl neumorphic flex items-center justify-center text-muted-foreground hover:text-destructive transition-colors"
                  title="Clear station filter"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Portal dropdown — renders on document.body to escape all stacking contexts */}
            {stationDropdownOpen && createPortal(
              <div
                ref={stationMenuRef}
                style={{
                  position: "absolute",
                  top: dropdownPos.top,
                  left: dropdownPos.left,
                  minWidth: dropdownPos.width,
                  zIndex: 9999,
                }}
                className="bg-background border border-border/40 rounded-2xl shadow-2xl"
              >
                <div className="max-h-72 overflow-y-auto py-1.5 rounded-2xl">
                  {/* All Stations */}
                  <button
                    onClick={() => { setSelectedStationId(undefined); setStationDropdownOpen(false); }}
                    className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 mx-1.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                      selectedStationId === undefined
                        ? "bg-primary text-white"
                        : "text-foreground hover:bg-muted"
                    }`}
                    style={{ width: "calc(100% - 12px)" }}
                  >
                    <span>All Stations</span>
                    {selectedStationId === undefined && <Check className="w-4 h-4 shrink-0" />}
                  </button>

                  {/* Divider */}
                  {stations && stations.length > 0 && (
                    <div className="my-1.5 mx-4 border-t border-border/40" />
                  )}

                  {/* Station list — loaded live from API, never hardcoded */}
                  {stations && stations.length > 0
                    ? stations.map(station => (
                        <button
                          key={station.id}
                          onClick={() => { setSelectedStationId(station.id); setStationDropdownOpen(false); }}
                          className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 mx-1.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                            selectedStationId === station.id
                              ? "bg-primary text-white"
                              : "text-foreground hover:bg-muted"
                          }`}
                          style={{ width: "calc(100% - 12px)" }}
                        >
                          <span>{station.name}</span>
                          {selectedStationId === station.id && <Check className="w-4 h-4 shrink-0" />}
                        </button>
                      ))
                    : (
                        <p className="px-5 py-3 text-sm text-muted-foreground italic">
                          No stations found
                        </p>
                      )
                  }
                </div>
              </div>,
              document.body
            )}
          </div>

          {/* Search */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground w-4 h-4" />
            <Input
              placeholder="Search name, phone, QR ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="neumorphic-inset border-none h-12 pl-11 rounded-2xl bg-background text-sm"
            />
          </div>

          {!isLoading && customers && (
            <span className="text-sm font-semibold text-muted-foreground ml-auto">
              {customers.length} member{customers.length !== 1 ? "s" : ""}
            </span>
          )}
        </div>

        {/* Batch toolbar — desktop only, customers view, with edit permission */}
        {isMaster && !isMobile && viewMode === "customers" && (
          <div className="neumorphic p-4 flex flex-wrap items-center gap-3">
            <button
              onClick={toggleSelectAll}
              disabled={!customers?.length}
              className="flex items-center gap-2 h-11 px-4 rounded-2xl neumorphic text-sm font-semibold text-foreground disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <CheckSquare className={`w-4 h-4 ${allVisibleSelected ? "text-primary" : "text-muted-foreground"}`} />
              {allVisibleSelected ? "Uncheck All" : "Check All"}
            </button>

            <span className="text-sm font-semibold text-muted-foreground">
              {selectedIds.size} selected
            </span>

            <div className="flex items-center gap-2 sm:ml-auto flex-wrap">
              <Button
                variant="outline"
                disabled={selectedIds.size === 0}
                onClick={() => openBatchAction("delete")}
                className="h-11 rounded-2xl border-destructive/40 text-destructive hover:bg-destructive/10 font-semibold"
              >
                <Trash2 className="w-4 h-4 mr-2" />
                Delete Selected
              </Button>
              <Button
                disabled={selectedIds.size === 0}
                onClick={() => openBatchAction("add")}
                className="h-11 rounded-2xl bg-primary hover:bg-primary/90 text-white font-semibold"
              >
                <PlusCircle className="w-4 h-4 mr-2" />
                Add Points
              </Button>
              <Button
                disabled={selectedIds.size === 0}
                onClick={() => openBatchAction("minus")}
                className="h-11 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-semibold"
              >
                <MinusCircle className="w-4 h-4 mr-2" />
                Minus Points
              </Button>
            </div>
          </div>
        )}

        {/* Customer list — viewMode === "customers" only */}
        {viewMode === "customers" && (
        <>

        {/* Mobile cards (below md) */}
        <div className="md:hidden flex flex-col gap-3">
          {isLoading ? (
            Array(4).fill(0).map((_, i) => (
              <div key={i} className="neumorphic rounded-2xl p-4 space-y-3">
                <div className="flex items-center gap-2.5">
                  <Skeleton className="w-9 h-9 rounded-full" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                </div>
                <Skeleton className="h-7 w-24" />
                <div className="flex gap-2">
                  <Skeleton className="h-6 w-16" />
                  <Skeleton className="h-6 w-20" />
                </div>
              </div>
            ))
          ) : customers?.length === 0 ? (
            <div className="neumorphic rounded-2xl py-16 text-center">
              <Users className="w-10 h-10 mx-auto mb-3 text-muted-foreground/30" />
              <p className="text-muted-foreground font-semibold">No customers found</p>
              {(searchTerm || selectedStationId !== undefined) && (
                <p className="text-xs text-muted-foreground mt-1">Try adjusting your filters</p>
              )}
            </div>
          ) : (
            customers?.map((customer) => (
              <div
                key={customer.id}
                className={`neumorphic rounded-2xl p-4 ${selectedIds.has(customer.id) ? "ring-2 ring-primary" : ""}`}
              >
                {/* Header: avatar + name/phone + checkbox + kebab */}
                <div className="flex items-center gap-2.5">
                  {isMaster && (
                    <Checkbox
                      checked={selectedIds.has(customer.id)}
                      onCheckedChange={() => toggleSelectOne(customer.id)}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => openHistory(customer as AdminCustomerRow)}
                    className="group flex min-w-0 flex-1 items-center gap-2.5 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                    aria-label={`View transaction history for ${customer.fullName}`}
                    title="Tap to view customer history"
                  >
                    <div className="w-9 h-9 rounded-full neumorphic-inset flex items-center justify-center text-primary font-bold text-sm shrink-0">
                      {customer.fullName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground group-hover:text-primary">{customer.fullName}</p>
                      <p className="font-mono text-xs text-muted-foreground">{customer.phone}</p>
                    </div>
                    <History className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                  {isMaster && (
                    <KebabMenu
                      customer={customer as AdminCustomerRow}
                      onEdit={openEdit}
                      onAdd={openAdd}
                      onMinus={openMinus}
                      onDelete={openDelete}
                    />
                  )}
                </div>
                {/* Points row */}
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-2xl font-black text-primary">{Number(customer.points).toFixed(3)}</span>
                  <span className="text-xs text-muted-foreground font-semibold">pts</span>
                  {customer.pointsAddedToday > 0 && (
                    <span className="inline-flex items-center text-xs font-bold text-emerald-600 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg ml-1">
                      +{Number(customer.pointsAddedToday).toFixed(3)} today
                    </span>
                  )}
                </div>
                {/* Detail pills */}
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <span className="font-mono text-xs bg-background px-2 py-1 rounded-lg text-muted-foreground border border-border/50">
                    {customer.qrCode}
                  </span>
                  <Badge variant="outline" className="border-border bg-background text-xs font-semibold">
                    {customer.stationName}
                  </Badge>
                  {customer.staffToday && (
                    <span className="text-xs text-muted-foreground bg-secondary/50 px-2 py-1 rounded-lg">
                      {customer.staffToday}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop table (md and up) */}
        <div className="hidden md:block neumorphic p-0 overflow-hidden rounded-3xl">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-border/50">
                <tr className="bg-background/40">
                  {isMaster && (
                    <th className={`${thClass} rounded-tl-3xl w-10`}>
                      <Checkbox
                        checked={allVisibleSelected}
                        onCheckedChange={toggleSelectAll}
                        disabled={!customers?.length}
                      />
                    </th>
                  )}
                  <th className={thClass}>QR ID</th>
                  <th className={thClass}>
                    <button onClick={() => toggleSort("phone")} className="flex items-center gap-1 hover:text-foreground transition-colors">
                      Phone Number <SortIcon col="phone" />
                    </button>
                  </th>
                  <th className={thClass}>
                    <button onClick={() => toggleSort("name")} className="flex items-center gap-1 hover:text-foreground transition-colors">
                      Customer Name <SortIcon col="name" />
                    </button>
                  </th>
                  <th className={thClass}>
                    <button onClick={() => toggleSort("points")} className="flex items-center gap-1 hover:text-foreground transition-colors">
                      Total Points <SortIcon col="points" />
                    </button>
                  </th>
                  <th className={thClass}>Points Added Today</th>
                  <th className={thClass}>Staff (Today)</th>
                  <th className={thClass}>Station</th>
                  {isMaster && (
                    <th className={`${thClass} rounded-tr-3xl text-center`}>Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  Array(6).fill(0).map((_, i) => (
                    <tr key={i} className="border-b border-border/30">
                      {Array(isMaster ? 9 : 7).fill(0).map((_, j) => (
                        <td key={j} className={tdClass}>
                          <Skeleton className="h-5 w-full max-w-[120px]" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : customers?.length === 0 ? (
                  <tr>
                    <td colSpan={isMaster ? 9 : 7} className="py-20 text-center">
                      <Users className="w-10 h-10 mx-auto mb-3 text-muted-foreground/30" />
                      <p className="text-muted-foreground font-semibold">No customers found</p>
                      {(searchTerm || selectedStationId !== undefined) && (
                        <p className="text-xs text-muted-foreground mt-1">Try adjusting your filters</p>
                      )}
                    </td>
                  </tr>
                ) : (
                  customers?.map((customer, idx) => (
                    <tr
                      key={customer.id}
                      className={`border-b border-border/30 last:border-0 hover:bg-primary/5 transition-colors ${idx % 2 === 0 ? "" : "bg-background/20"} ${selectedIds.has(customer.id) ? "bg-primary/5" : ""}`}
                    >
                      {/* Checkbox */}
                      {isMaster && (
                        <td className={tdClass}>
                          <Checkbox
                            checked={selectedIds.has(customer.id)}
                            onCheckedChange={() => toggleSelectOne(customer.id)}
                          />
                        </td>
                      )}

                      {/* QR ID */}
                      <td className={tdClass}>
                        <span className="font-mono text-xs bg-background px-2 py-1 rounded-lg text-muted-foreground border border-border/50">
                          {customer.qrCode}
                        </span>
                      </td>

                      {/* Phone */}
                      <td className={tdClass}>
                        <span className="font-mono text-sm text-foreground">{customer.phone}</span>
                      </td>

                      {/* Customer Name */}
                      <td className={tdClass}>
                        <button
                          type="button"
                          onClick={() => openHistory(customer as AdminCustomerRow)}
                          className="group flex cursor-pointer items-center gap-2.5 text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                          aria-label={`View transaction history for ${customer.fullName}`}
                          title="Click once to view transaction history"
                          data-testid={`customer-history-${customer.id}`}
                        >
                          <div className="w-8 h-8 rounded-full neumorphic-inset flex items-center justify-center text-primary font-bold text-sm shrink-0">
                            {customer.fullName.charAt(0).toUpperCase()}
                          </div>
                          <span className="font-semibold text-foreground group-hover:text-primary group-hover:underline decoration-primary/40 underline-offset-4 transition-colors">
                            {customer.fullName}
                          </span>
                          <History className="w-3.5 h-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity" />
                        </button>
                      </td>

                      {/* Total Points */}
                      <td className={tdClass}>
                        <div className="flex items-baseline gap-1">
                          <span className="text-lg font-black text-primary">{Number(customer.points).toFixed(3)}</span>
                          <span className="text-xs text-muted-foreground font-semibold">pts</span>
                        </div>
                      </td>

                      {/* Points Added Today */}
                      <td className={tdClass}>
                        {customer.pointsAddedToday > 0 ? (
                          <span className="inline-flex items-center gap-1 text-sm font-bold text-emerald-600 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                            +{Number(customer.pointsAddedToday).toFixed(3)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </td>

                      {/* Staff Today */}
                      <td className={tdClass}>
                        {customer.staffToday ? (
                          <span className="text-sm font-medium text-foreground">{customer.staffToday}</span>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </td>

                      {/* Station */}
                      <td className={tdClass}>
                        <Badge variant="outline" className="border-border bg-background text-xs font-semibold">
                          {customer.stationName}
                        </Badge>
                      </td>

                      {/* Actions */}
                      {isMaster && (
                        <td className={`${tdClass} text-center`}>
                          <KebabMenu
                            customer={customer as AdminCustomerRow}
                            onEdit={openEdit}
                            onAdd={openAdd}
                            onMinus={openMinus}
                            onDelete={openDelete}
                          />
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        </>
        )}

        {/* Name change report — viewMode === "nameChanges" only */}
        {viewMode === "nameChanges" && (
        <div className="neumorphic p-0 overflow-hidden rounded-3xl">
          <div className="border-b border-border/50 px-5 py-4">
            <h2 className="text-lg font-bold text-foreground">Customer Name Change Reports</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Names edited from the station app, including the staff member and station.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-border/50">
                <tr className="bg-background/40">
                  <th className={thClass}>Date &amp; Time</th>
                  <th className={thClass}>Customer</th>
                  <th className={thClass}>Old Name</th>
                  <th className={thClass}>New Name</th>
                  <th className={thClass}>Staff / Editor</th>
                  <th className={thClass}>Station</th>
                </tr>
              </thead>
              <tbody>
                {nameEditsLoading ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-muted-foreground">
                      Loading name change reports…
                    </td>
                  </tr>
                ) : nameEdits?.length ? (
                  nameEdits.map((edit) => (
                    <tr key={edit.id} className="border-b border-border/30 last:border-0">
                      <td className={tdClass}>
                        <span className="text-xs text-muted-foreground">
                          {new Date(edit.createdAt).toLocaleString()}
                        </span>
                      </td>
                      <td className={tdClass}>
                        <span className="font-semibold text-foreground">#{edit.customerId}</span>
                      </td>
                      <td className={tdClass}>
                        <span className="text-muted-foreground">{edit.previousName}</span>
                      </td>
                      <td className={tdClass}>
                        <span className="font-semibold text-foreground">{edit.newName}</span>
                      </td>
                      <td className={tdClass}>{edit.staffName}</td>
                      <td className={tdClass}>
                        <Badge variant="outline" className="border-border bg-background text-xs font-semibold">
                          {edit.stationName}
                        </Badge>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-muted-foreground">
                      No station name changes recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        )}

      </div>

      {/* ── Customer History Modal ──────────────────────────────────────── */}
      <Modal
        open={modalMode === "history"}
        onClose={closeModal}
        title="Customer Point History"
        maxWidthClass="max-w-5xl"
      >
        {activeCustomer && (
          <div className="flex max-h-[calc(90vh-6.5rem)] flex-col gap-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="neumorphic-inset rounded-2xl p-4 sm:col-span-2">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Customer</p>
                <p className="mt-1 text-lg font-black text-foreground">{activeCustomer.fullName}</p>
              </div>
              <div className="neumorphic-inset rounded-2xl p-4">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <QrCode className="h-3.5 w-3.5" /> QR ID
                </div>
                <p className="mt-1 break-all font-mono text-sm font-semibold text-foreground">{activeCustomer.qrCode}</p>
              </div>
              <div className="neumorphic-inset rounded-2xl p-4">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <Phone className="h-3.5 w-3.5" /> Phone
                </div>
                <p className="mt-1 font-mono text-sm font-semibold text-foreground">{activeCustomer.phone}</p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 px-1">
              <div>
                <p className="text-sm font-bold text-foreground">Transaction History</p>
                <p className="text-xs text-muted-foreground">Newest activity appears first</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => openAdd(activeCustomer, true)}
                  className="h-9 rounded-xl bg-primary px-3 text-xs font-bold text-primary-foreground"
                >
                  Add Points
                </Button>
                <Badge variant="outline" className="border-primary/30 bg-primary/5 px-3 py-1 font-bold text-primary">
                  {Number(activeCustomer.points).toFixed(3)} pts current
                </Badge>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-auto rounded-2xl border border-border/50">
              {customerHistoryLoading ? (
                <div className="space-y-3 p-5">
                  {Array.from({ length: 4 }).map((_, index) => (
                    <Skeleton key={index} className="h-12 w-full rounded-xl" />
                  ))}
                </div>
              ) : customerHistoryError ? (
                <div className="flex min-h-48 flex-col items-center justify-center p-8 text-center">
                  <History className="mb-3 h-9 w-9 text-destructive/50" />
                  <p className="font-semibold text-foreground">Could not load customer history</p>
                  <p className="mt-1 text-sm text-muted-foreground">Close this window and try again.</p>
                </div>
              ) : !customerTransactions?.length ? (
                <div className="flex min-h-48 flex-col items-center justify-center p-8 text-center">
                  <History className="mb-3 h-9 w-9 text-muted-foreground/40" />
                  <p className="font-semibold text-foreground">No transaction history yet</p>
                  <p className="mt-1 text-sm text-muted-foreground">Point activity for this customer will appear here.</p>
                </div>
              ) : (
                <table className="w-full min-w-[760px] text-left">
                  <thead className="sticky top-0 z-10 bg-background">
                    <tr className="border-b border-border/60">
                      {["Activity", "Station", "Points", "Date & Time", "Staff", "Action"].map(label => (
                        <th
                          key={label}
                          className={`px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground ${label === "Action" ? "text-right" : ""}`}
                        >
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {customerTransactions.map(transaction => {
                      const isEarn = transaction.type === "earn";
                      const isVoided = Boolean(transaction.voidedAt);
                      const points = Math.abs(Number(transaction.pointsEarned));
                      return (
                        <tr
                          key={transaction.id}
                          className={isVoided
                            ? "border-b border-border/30 last:border-0 bg-muted/50 text-muted-foreground"
                            : "border-b border-border/30 last:border-0 hover:bg-primary/5"}
                        >
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                variant="outline"
                                className={isVoided
                                  ? "border-border bg-muted text-muted-foreground"
                                  : isEarn
                                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                    : "border-amber-200 bg-amber-50 text-amber-700"}
                              >
                                {isEarn ? "Earned" : "Redeemed"}
                              </Badge>
                              {isVoided && (
                                <Badge variant="outline" className="border-border bg-muted text-muted-foreground">
                                  Voided
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className={`px-4 py-3 text-sm font-semibold ${isVoided ? "text-muted-foreground" : "text-foreground"}`}>
                            {transaction.staffId === null
                              ? ""
                              : stationNamesById.get(transaction.stationId) ?? `Station #${transaction.stationId}`}
                          </td>
                          <td className={`px-4 py-3 font-mono text-sm font-black ${isVoided ? "text-muted-foreground line-through" : isEarn ? "text-emerald-600" : "text-amber-600"}`}>
                            {isEarn ? "+" : "−"}{points.toFixed(3)}
                          </td>
                          <td className={`px-4 py-3 whitespace-nowrap text-sm ${isVoided ? "text-muted-foreground" : "text-foreground"}`}>
                            {new Date(transaction.createdAt).toLocaleString("en-PH", {
                              timeZone: "Asia/Manila",
                              year: "numeric",
                              month: "short",
                              day: "numeric",
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                          </td>
                          <td className={`px-4 py-3 text-sm ${isVoided ? "text-muted-foreground" : "text-foreground"}`}>
                            {transaction.staffName || `Staff #${transaction.staffId}`}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {isVoided ? (
                              <div className="flex flex-col items-end gap-1">
                                <span className="text-xs font-semibold text-muted-foreground">Deleted</span>
                                {isMaster && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    disabled={restoreTransactionMutation.isPending}
                                    aria-label={`Restore ${isEarn ? "earned" : "redeemed"} transaction of ${points.toFixed(3)} points`}
                                    onClick={() => {
                                      const accepted = window.confirm(
                                        `Restore this ${isEarn ? "earned" : "redeemed"} transaction of ${points.toFixed(3)} points for ${activeCustomer.fullName}? The original point change will be applied to the customer's balance again.`,
                                      );
                                      if (accepted) {
                                        restoreTransactionMutation.mutate({ id: transaction.id });
                                      }
                                    }}
                                    className="text-primary hover:bg-primary/10 hover:text-primary"
                                  >
                                    {restoreTransactionMutation.isPending
                                      ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                                      : <Undo2 className="mr-1 h-3.5 w-3.5" />}
                                    Restore
                                  </Button>
                                )}
                              </div>
                            ) : (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={voidTransactionMutation.isPending}
                                aria-label={`Delete ${isEarn ? "earned" : "redeemed"} transaction of ${points.toFixed(3)} points`}
                                onClick={() => setTransactionDeleteConfirmation({
                                  id: transaction.id,
                                  isEarn,
                                  points,
                                  customerName: activeCustomer.fullName,
                                })}
                                data-testid={`button-delete-transaction-${transaction.id}`}
                                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                              >
                                {voidTransactionMutation.isPending
                                  ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                                  : <Trash2 className="mr-1 h-3.5 w-3.5" />}
                                Delete
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={transactionDeleteConfirmation !== null}
        onClose={() => setTransactionDeleteConfirmation(null)}
        title="Delete Transaction?"
      >
        {transactionDeleteConfirmation && (
          <div className="space-y-5">
            <p className="text-sm leading-relaxed text-muted-foreground">
              Are you sure you want to delete this{" "}
              {transactionDeleteConfirmation.isEarn ? "earned" : "redeemed"} transaction of{" "}
              <strong className="text-foreground">
                {transactionDeleteConfirmation.points.toFixed(3)} points
              </strong>{" "}
              for <strong className="text-foreground">{transactionDeleteConfirmation.customerName}</strong>?
              Its point effect will be reversed, it will appear grey, and it can be restored for 30 days.
            </p>
            <div className="flex justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={voidTransactionMutation.isPending}
                onClick={() => setTransactionDeleteConfirmation(null)}
                data-testid="button-cancel-transaction-delete"
                className="rounded-xl"
              >
                No, Keep It
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={voidTransactionMutation.isPending}
                onClick={() => {
                  if (transactionDeleteConfirmation) {
                    voidTransactionMutation.mutate({ id: transactionDeleteConfirmation.id });
                  }
                }}
                data-testid="button-confirm-transaction-delete"
                className="rounded-xl"
              >
                {voidTransactionMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Yes, Delete
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Edit Modal ──────────────────────────────────────────────────── */}
      <Modal open={modalMode === "edit"} onClose={closeModal} title="Edit Customer">
        {activeCustomer && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-sm font-semibold text-foreground">Full Name</Label>
              <Input
                value={editName}
                onChange={e => setEditName(e.target.value)}
                className="h-12 rounded-2xl neumorphic-inset border-none bg-background px-4 text-sm"
                placeholder={activeCustomer.fullName}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm font-semibold text-foreground">Phone Number</Label>
              <Input
                value={editPhone}
                onChange={e => setEditPhone(e.target.value)}
                className="h-12 rounded-2xl neumorphic-inset border-none bg-background px-4 text-sm"
                placeholder={activeCustomer.phone}
                type="tel"
              />
            </div>
            {formError && <p className="text-sm text-destructive font-medium">{formError}</p>}
            <div className="flex gap-3 pt-2">
              <Button variant="outline" onClick={closeModal} className="flex-1 h-11 rounded-2xl">Cancel</Button>
              <Button
                onClick={handleEdit}
                disabled={isBusy}
                className="flex-1 h-11 rounded-2xl bg-primary text-primary-foreground font-bold"
              >
                {updateMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save Changes"}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Add Points Modal ─────────────────────────────────────────────── */}
      <Modal open={modalMode === "add"} onClose={closeAddModal} title="Add Points">
        {activeCustomer && (
          <div className="space-y-4">
            <div className="neumorphic-inset rounded-2xl px-4 py-3 text-sm text-muted-foreground">
              Customer: <span className="font-bold text-foreground">{activeCustomer.fullName}</span>
              <span className="ml-3">Current: <span className="text-primary font-black">{Number(activeCustomer.points).toFixed(3)} pts</span></span>
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm font-semibold text-foreground">Points to Add</Label>
              <Input
                type="number"
                min="0"
                step="any"
                value={pointsAmount}
                onChange={e => setPointsAmount(e.target.value)}
                className="h-14 rounded-2xl neumorphic-inset border-none bg-background px-4 text-2xl font-bold"
                placeholder="0"
                autoFocus
              />
            </div>
            {pointsAmount && !isNaN(parseFloat(pointsAmount)) && parseFloat(pointsAmount) > 0 && (
              <div className="text-sm text-emerald-600 font-semibold px-1">
                New balance: {(activeCustomer.points + parseFloat(pointsAmount)).toFixed(3)} pts
              </div>
            )}
            {formError && <p className="text-sm text-destructive font-medium">{formError}</p>}
            <div className="flex gap-3 pt-2">
              <Button variant="outline" onClick={closeAddModal} className="flex-1 h-11 rounded-2xl">Cancel</Button>
              <Button
                onClick={() => handleAdjust(1)}
                disabled={isBusy}
                className="flex-1 h-11 rounded-2xl bg-primary hover:bg-primary/90 text-white font-bold"
              >
                {adjustMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Add Points"}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Minus Points Modal ───────────────────────────────────────────── */}
      <Modal open={modalMode === "minus"} onClose={closeModal} title="Deduct Points">
        {activeCustomer && (
          <div className="space-y-4">
            <div className="neumorphic-inset rounded-2xl px-4 py-3 text-sm text-muted-foreground">
              Customer: <span className="font-bold text-foreground">{activeCustomer.fullName}</span>
              <span className="ml-3">Current: <span className="text-primary font-black">{Number(activeCustomer.points).toFixed(3)} pts</span></span>
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm font-semibold text-foreground">Points to Deduct</Label>
              <Input
                type="number"
                min="0"
                step="any"
                value={pointsAmount}
                onChange={e => setPointsAmount(e.target.value)}
                className="h-14 rounded-2xl neumorphic-inset border-none bg-background px-4 text-2xl font-bold"
                placeholder="0"
                autoFocus
              />
            </div>
            {pointsAmount && !isNaN(parseFloat(pointsAmount)) && parseFloat(pointsAmount) > 0 && (
              <div className={`text-sm font-semibold px-1 ${activeCustomer.points - parseFloat(pointsAmount) < 0 ? "text-destructive" : "text-amber-600"}`}>
                New balance: {(activeCustomer.points - parseFloat(pointsAmount)).toFixed(3)} pts
                {activeCustomer.points - parseFloat(pointsAmount) < 0 && " (will go negative)"}
              </div>
            )}
            {formError && <p className="text-sm text-destructive font-medium">{formError}</p>}
            <div className="flex gap-3 pt-2">
              <Button variant="outline" onClick={closeModal} className="flex-1 h-11 rounded-2xl">Cancel</Button>
              <Button
                onClick={() => handleAdjust(-1)}
                disabled={isBusy}
                className="flex-1 h-11 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-bold"
              >
                {adjustMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Deduct Points"}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Delete Confirmation ──────────────────────────────────────────── */}
      <Modal open={modalMode === "delete"} onClose={closeModal} title="Delete Customer">
        {activeCustomer && (
          <div className="space-y-5">
            <div className="flex items-center gap-4 p-4 bg-destructive/10 border border-destructive/20 rounded-2xl">
              <div className="w-10 h-10 rounded-full bg-destructive/20 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-destructive" />
              </div>
              <div>
                <p className="font-semibold text-foreground">
                  Are you sure you want to delete this customer?
                </p>
                <p className="text-sm text-muted-foreground mt-0.5">
                  <span className="font-bold text-foreground">{activeCustomer.fullName}</span> · {activeCustomer.phone} · {Number(activeCustomer.points).toFixed(3)} pts
                </p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              This action cannot be undone. All transaction history for this customer will also be removed.
            </p>
            {formError && <p className="text-sm text-destructive font-medium">{formError}</p>}
            <div className="flex gap-3">
              <Button variant="outline" onClick={closeModal} className="flex-1 h-11 rounded-2xl">Cancel</Button>
              <Button
                onClick={handleDelete}
                disabled={isBusy}
                className="flex-1 h-11 rounded-2xl bg-destructive hover:bg-destructive/90 text-white font-bold"
              >
                {deleteMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Yes, Delete"}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Batch Action Modal (password gate → action input) ─────────────── */}
      <Modal
        open={batchAction !== null}
        onClose={closeBatchModal}
        title={
          batchStep === "password"
            ? "HQ Admin Password Required"
            : batchAction === "add"
              ? "Add Points to Selected"
              : "Deduct Points from Selected"
        }
      >
        {batchStep === "password" ? (
          <div className="space-y-4">
            <div className="flex items-center gap-4 p-4 bg-primary/5 border border-primary/20 rounded-2xl">
              <div className="w-10 h-10 rounded-full bg-primary/15 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-primary" />
              </div>
              <div>
                <p className="font-semibold text-foreground">
                  {batchAction === "delete"
                    ? `Delete ${selectedIds.size} customer${selectedIds.size !== 1 ? "s" : ""}?`
                    : batchAction === "add"
                      ? `Add points to ${selectedIds.size} customer${selectedIds.size !== 1 ? "s" : ""}`
                      : `Deduct points from ${selectedIds.size} customer${selectedIds.size !== 1 ? "s" : ""}`}
                </p>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Enter the HQ admin password to continue.
                </p>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm font-semibold text-foreground">Admin Password</Label>
              <Input
                type="password"
                value={batchPassword}
                onChange={e => setBatchPassword(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") handleBatchPasswordSubmit(); }}
                className="h-12 rounded-2xl neumorphic-inset border-none bg-background px-4 text-sm"
                placeholder="Enter password"
                autoFocus
              />
            </div>
            {batchError && <p className="text-sm text-destructive font-medium">{batchError}</p>}
            <div className="flex gap-3 pt-2">
              <Button variant="outline" onClick={closeBatchModal} className="flex-1 h-11 rounded-2xl">Cancel</Button>
              <Button
                onClick={handleBatchPasswordSubmit}
                disabled={isBatchBusy}
                className={`flex-1 h-11 rounded-2xl text-white font-bold ${
                  batchAction === "delete" ? "bg-destructive hover:bg-destructive/90" : "bg-primary"
                }`}
              >
                {isBatchBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Verify & Continue"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="neumorphic-inset rounded-2xl px-4 py-3 text-sm text-muted-foreground">
              {selectedIds.size} customer{selectedIds.size !== 1 ? "s" : ""} selected
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm font-semibold text-foreground">
                {batchAction === "add" ? "Points to Add" : "Points to Deduct"}
              </Label>
              <Input
                type="number"
                min="0"
                step="any"
                value={batchAmount}
                onChange={e => setBatchAmount(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") handleBatchPointsSubmit(); }}
                className="h-14 rounded-2xl neumorphic-inset border-none bg-background px-4 text-2xl font-bold"
                placeholder="0"
                autoFocus
              />
            </div>
            {batchError && <p className="text-sm text-destructive font-medium">{batchError}</p>}
            <div className="flex gap-3 pt-2">
              <Button variant="outline" onClick={closeBatchModal} className="flex-1 h-11 rounded-2xl">Cancel</Button>
              <Button
                onClick={handleBatchPointsSubmit}
                disabled={isBatchBusy}
                className={`flex-1 h-11 rounded-2xl text-white font-bold ${
                  batchAction === "add" ? "bg-primary hover:bg-primary/90" : "bg-amber-500 hover:bg-amber-600"
                }`}
              >
                {isBatchBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : batchAction === "add" ? "Add Points" : "Deduct Points"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </Layout>
  );
}
