//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useEffect, useCallback } from "react";
import { useParams, useLocation } from "wouter";
import { Layout } from "@/components/layout";
import { useAuth } from "@/lib/auth";
import { canViewStation } from "@/lib/station-scope";
import {
  useGetStation,
  getGetStationQueryKey,
  useListStaff,
  getListStaffQueryKey,
  useCreateStaff,
  useUpdateStaff,
  useDeleteStaff,
  useGetStationTransactions,
  getGetStationTransactionsQueryKey,
  Staff,
  StaffInput,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import {
  Plus, ArrowLeft, UserSquare2, Trash2, Edit2, Activity,
  Droplets, UserMinus, Shuffle, TrendingUp, Loader2, Calendar,
  Download, ChevronDown, ChevronUp,
} from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import * as XLSX from "xlsx";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from "recharts";

// ── Fuel types ────────────────────────────────────────────────────────────────
const FUEL_CFG = [
  { id: "unleaded" as const, label: "Unleaded", color: "#22c55e" },
  { id: "diesel"   as const, label: "Diesel",   color: "#eab308" },
  { id: "premium"  as const, label: "Premium",  color: "#ef4444" },
];
type FuelId = "unleaded" | "diesel" | "premium";

interface FuelLog {
  id: number;
  fuelType: FuelId;
  sales: number;
  actualEnding: number;
  variance: number | null;
  shift: string;
  shiftDate: string;
  createdAt: string | null;
  staffName: string | null;
}

interface EarnTx {
  id: number;
  type: string;
  fuelType: string | null;
  pointsEarned: number | null;
  createdAt: string | null;
}

type DatePreset = "today" | "week" | "month" | "30days" | "all";

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
function daysAgoStr(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
function presetDates(preset: DatePreset): { start: string; end: string } | null {
  const today = todayStr();
  if (preset === "today")  return { start: today, end: today };
  if (preset === "week")   return { start: daysAgoStr(6), end: today };
  if (preset === "30days") return { start: daysAgoStr(29), end: today };
  if (preset === "month") {
    const d = new Date();
    return { start: `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-01`, end: today };
  }
  return null; // "all" — no filter
}
function fuelLabel(id: string) {
  return FUEL_CFG.find(f => f.id === id)?.label ?? id;
}
function fuelColor(id: string) {
  return FUEL_CFG.find(f => f.id === id)?.color ?? "#888";
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function StationDetail() {
  const params = useParams();
  const stationId = parseInt(params.id || "0", 10);
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { isMaster, permissions } = useAuth();
  const canManageStaff = isMaster || !!permissions.manageStaff;

  // Sub-admins limited to specific stations may not open other stations' pages
  useEffect(() => {
    if (stationId && !canViewStation(stationId)) setLocation("/stations");
  }, [stationId]);

  const [activeTab, setActiveTab] = useState<"staff" | "transactions" | "fuel">("staff");

  // ── Staff modal state ────────────────────────────────────────────────────────
  const [isStaffCreateOpen, setIsStaffCreateOpen] = useState(false);
  const [isStaffEditOpen, setIsStaffEditOpen] = useState(false);
  const [isStaffDeleteOpen, setIsStaffDeleteOpen] = useState(false);
  const [selectedStaff, setSelectedStaff] = useState<Staff | null>(null);
  const [staffForm, setStaffForm] = useState<StaffInput & { active?: boolean }>({ fullName: "", pinCode: "" });

  // ── Fuel performance state ────────────────────────────────────────────────────
  const [datePreset, setDatePreset] = useState<DatePreset>("30days");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState(todayStr());
  const [fuelLogs, setFuelLogs] = useState<FuelLog[]>([]);
  const [earnTxLogs, setEarnTxLogs] = useState<EarnTx[]>([]);
  const [fuelLoading, setFuelLoading] = useState(false);
  const [showAllFuelLogs, setShowAllFuelLogs] = useState(false);

  // ── Queries ───────────────────────────────────────────────────────────────────
  const allowedHere = canViewStation(stationId);
  const { data: station, isLoading: loadingStation } = useGetStation(stationId, {
    query: { enabled: !!stationId && allowedHere, queryKey: getGetStationQueryKey(stationId) }
  });
  const { data: staffList, isLoading: loadingStaff } = useListStaff(stationId, {
    query: { enabled: !!stationId && allowedHere, queryKey: getListStaffQueryKey(stationId) }
  });
  const { data: transactions, isLoading: loadingTx } = useGetStationTransactions(stationId, { limit: 50 }, {
    query: { enabled: !!stationId && allowedHere, queryKey: getGetStationTransactionsQueryKey(stationId, { limit: 50 }) }
  });
  const stationTransactions = transactions || [];

  const createStaff = useCreateStaff();
  const updateStaff = useUpdateStaff();
  const deleteStaff = useDeleteStaff();

  if (!stationId || !allowedHere) { setLocation("/stations"); return null; }

  // ── Fuel data fetch ───────────────────────────────────────────────────────────
  const fetchFuelHistory = useCallback(async () => {
    if (!stationId) return;
    setFuelLoading(true);
    try {
      const dates = datePreset === "all" ? null : presetDates(datePreset);
      const start = datePreset === "all" ? customStart : dates?.start ?? "";
      const end   = datePreset === "all" ? customEnd   : dates?.end   ?? "";

      let fuelUrl = `/api/fuel-levels/station/${stationId}/history?limit=1000`;
      if (start) fuelUrl += `&startDate=${start}`;
      if (end)   fuelUrl += `&endDate=${end}`;

      let txUrl = `/api/stations/${stationId}/transactions?limit=5000`;
      if (start) txUrl += `&dateFrom=${start}`;
      if (end)   txUrl += `&dateTo=${end}`;

      const [fuelRes, txRes] = await Promise.all([fetch(fuelUrl), fetch(txUrl)]);
      if (fuelRes.ok) setFuelLogs(await fuelRes.json());
      if (txRes.ok)   setEarnTxLogs(await txRes.json());
    } catch { /* ignore */ }
    setFuelLoading(false);
  }, [stationId, datePreset, customStart, customEnd]);

  // Fetch whenever tab is active or filters change
  useEffect(() => {
    if (activeTab === "fuel") fetchFuelHistory();
  }, [activeTab, fetchFuelHistory]);

  // ── Staff helpers ─────────────────────────────────────────────────────────────
  function generateUniquePin(exclude: string[] = []): string {
    const used = new Set(exclude);
    let pin: string; let tries = 0;
    do { pin = String(Math.floor(1000 + Math.random() * 9000)); tries++; }
    while (used.has(pin) && tries < 100);
    return pin;
  }

  const handleStaffCreate = () => {
    createStaff.mutate({ stationId, data: { fullName: staffForm.fullName, pinCode: staffForm.pinCode } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListStaffQueryKey(stationId) });
        setIsStaffCreateOpen(false);
        setStaffForm({ fullName: "", pinCode: "" });
        toast({ title: "Staff added successfully" });
      },
      onError: (err: any) => {
        const msg: string = err?.response?.data?.error ?? err?.message ?? "";
        if (msg === "PIN already taken") {
          const newPin = generateUniquePin([staffForm.pinCode]);
          setStaffForm(f => ({ ...f, pinCode: newPin }));
          toast({ title: "PIN already taken", description: `A new PIN (${newPin}) has been generated — click Add Staff to try again.`, variant: "destructive" });
        } else {
          toast({ title: "Failed to add staff", variant: "destructive" });
        }
      }
    });
  };

  const handleStaffEdit = () => {
    if (!selectedStaff) return;
    const updateData: any = { fullName: staffForm.fullName, active: staffForm.active };
    if (staffForm.pinCode && staffForm.pinCode.length === 4) updateData.pinCode = staffForm.pinCode;
    updateStaff.mutate({ id: selectedStaff.id, data: updateData }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListStaffQueryKey(stationId) });
        setIsStaffEditOpen(false);
        setSelectedStaff(null);
        toast({ title: "Staff updated successfully" });
      },
      onError: (err: any) => {
        const msg: string = err?.response?.data?.error ?? err?.message ?? "";
        if (msg === "PIN already taken") {
          const newPin = generateUniquePin([staffForm.pinCode]);
          setStaffForm(f => ({ ...f, pinCode: newPin }));
          toast({ title: "PIN already taken", description: `A new PIN (${newPin}) has been generated — click Save to try again.`, variant: "destructive" });
        } else {
          toast({ title: "Failed to update staff", variant: "destructive" });
        }
      }
    });
  };

  const handleStaffDelete = () => {
    if (!selectedStaff) return;
    deleteStaff.mutate({ id: selectedStaff.id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListStaffQueryKey(stationId) });
        setIsStaffDeleteOpen(false);
        setSelectedStaff(null);
        toast({ title: "Staff deleted successfully" });
      },
      onError: () => toast({ title: "Failed to delete staff", variant: "destructive" })
    });
  };

  const openStaffEdit = (staff: Staff) => {
    setSelectedStaff(staff);
    setStaffForm({ fullName: staff.fullName, pinCode: "", active: staff.active });
    setIsStaffEditOpen(true);
  };
  const openStaffDelete = (staff: Staff) => { setSelectedStaff(staff); setIsStaffDeleteOpen(true); };

  // ── Fuel summary computations ─────────────────────────────────────────────────
  // totalSales  = litres from fuel level logs (shift entries)
  // totalPoints = actual pointsEarned on customer earn transactions, grouped by
  //               fuelType. Premium already has ×2 applied by the backend when
  //               the transaction is saved, so we just sum pointsEarned as-is.
  const fuelSummary = FUEL_CFG.map(ft => {
    const rows = fuelLogs.filter(r => r.fuelType === ft.id);
    const totalSales = rows.reduce((s, r) => s + Number(r.sales), 0);
    const earnRows = earnTxLogs.filter(r => r.type === "earn" && r.fuelType === ft.id);
    const totalPoints = earnRows.reduce((s, r) => s + Number(r.pointsEarned ?? 0), 0);
    return { ...ft, totalSales, totalPoints };
  });
  const grandTotalPoints = fuelSummary.reduce((s, f) => s + f.totalPoints, 0);
  const grandTotalSales  = fuelSummary.reduce((s, f) => s + f.totalSales, 0);

  // Chart: aggregate sales by shiftDate per fuel type
  const chartDates = [...new Set(fuelLogs.map(r => r.shiftDate))].sort();
  const chartData = chartDates.map(date => {
    const row: Record<string, string | number> = { date: date.slice(5) }; // MM-DD
    for (const ft of FUEL_CFG) {
      row[ft.id] = fuelLogs
        .filter(r => r.shiftDate === date && r.fuelType === ft.id)
        .reduce((s, r) => s + Number(r.sales), 0);
    }
    return row;
  });

  // Keep the table compact by default while preserving all fetched data for
  // the Show more control and Excel export.
  const fuelLogDates = [...new Set(
    fuelLogs.map(log => log.shiftDate?.slice(0, 10)).filter(Boolean),
  )].sort().reverse();
  const latestFuelLogDate = fuelLogDates[0];
  const visibleFuelLogs = showAllFuelLogs || !latestFuelLogDate
    ? fuelLogs
    : fuelLogs.filter(log => log.shiftDate?.slice(0, 10) === latestFuelLogDate);
  const hiddenFuelDayCount = Math.max(fuelLogDates.length - 1, 0);

  const exportFuelLogs = () => {
    if (!fuelLogs.length) {
      toast({ title: "No fuel logs to export", variant: "destructive" });
      return;
    }

    const worksheet = XLSX.utils.json_to_sheet(fuelLogs.map(log => ({
      "Fuel Type": fuelLabel(log.fuelType),
      "Points": Number(log.sales),
      "Sales (L)": Number(log.sales),
      "Shift": log.shift,
      "Date": log.shiftDate,
      "Logged At": log.createdAt ? new Date(log.createdAt).toLocaleString() : "",
      "Staff": log.staffName || "",
    })));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Fuel Sales Logs");
    XLSX.writeFile(workbook, `r1-fuel-sales-${stationId}-${todayStr()}.xlsx`);
    toast({
      title: "Fuel logs exported",
      description: `${fuelLogs.length} record${fuelLogs.length === 1 ? "" : "s"} exported to Excel.`,
    });
  };

  // ── Render ────────────────────────────────────────────────────────────────────
  return (
    <Layout>
      <div className="flex flex-col gap-6">
        <Button variant="ghost" onClick={() => setLocation("/stations")} className="w-fit -ml-4 text-muted-foreground hover:text-foreground">
          <ArrowLeft className="w-4 h-4 mr-2" /> Back to Stations
        </Button>

        {/* Station header card + tab strip */}
        {loadingStation ? (
          <Skeleton className="h-32 neumorphic rounded-3xl" />
        ) : station ? (
          <div className="neumorphic p-4 md:p-8 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 md:gap-6 relative overflow-hidden">
            <div className="flex items-center gap-4 md:gap-6 z-10 relative">
              <div className="w-14 h-14 md:w-20 md:h-20 rounded-2xl md:rounded-3xl neumorphic-inset flex items-center justify-center text-primary font-bold text-2xl md:text-3xl shadow-[0_4px_10px_rgba(46,126,120,0.15)]">
                {station.name.charAt(0)}
              </div>
              <div>
                <h1 className="text-xl md:text-3xl font-bold text-foreground leading-tight">{station.name}</h1>
                <div className="text-muted-foreground flex items-center flex-wrap gap-2 mt-1 text-xs md:text-sm">
                  <Badge variant="outline" className="bg-background/50 border-badge-outline font-mono rounded-lg text-[10px] md:text-xs">@{station.username}</Badge>
                  <span>ID: {station.id}</span>
                </div>
              </div>
            </div>

            <div className="flex w-full md:w-auto bg-background/50 p-1 rounded-2xl border border-badge-outline z-10 relative self-stretch md:self-auto">
              {[
                { key: "staff",        label: "Staff Directory" },
                { key: "transactions", label: "Transactions" },
                { key: "fuel",         label: "Fuel Performance" },
              ].map(tab => (
                <Button
                  key={tab.key}
                  variant="ghost"
                  onClick={() => setActiveTab(tab.key as any)}
                  className={`flex-1 md:flex-none rounded-xl px-1.5 md:px-5 h-9 md:h-12 text-[10px] md:text-sm transition-all ${activeTab === tab.key ? "bg-card shadow-sm text-foreground font-bold" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {tab.label}
                </Button>
              ))}
            </div>
          </div>
        ) : null}

        {/* ── Staff tab ──────────────────────────────────────────────────────── */}
        {activeTab === "staff" && (
          <div className="flex flex-col gap-6 mt-4">
            <div className="flex justify-between items-center">
              <h2 className="text-xl font-bold text-foreground">Staff Members</h2>
              {canManageStaff && (
                <Button onClick={() => { setStaffForm({ fullName: "", pinCode: "" }); setIsStaffCreateOpen(true); }}
                  className="h-10 rounded-xl bg-primary hover:bg-primary/90 text-white font-bold">
                  <Plus className="mr-2 h-4 w-4" /> Add Staff
                </Button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {loadingStaff ? (
                Array(3).fill(0).map((_, i) => <Skeleton key={i} className="h-24 neumorphic rounded-2xl" />)
              ) : staffList?.length === 0 ? (
                <div className="col-span-full py-12 text-center text-muted-foreground">
                  <UserMinus className="w-12 h-12 mx-auto mb-4 opacity-20" />
                  <p>No staff members found for this station</p>
                </div>
              ) : (
                staffList?.map(staff => (
                  <div key={staff.id} className="neumorphic p-5 flex items-center justify-between group">
                    <div className="flex items-center gap-4">
                      <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${staff.active ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>
                        <UserSquare2 className="w-6 h-6" />
                      </div>
                      <div>
                        <h3 className="font-bold text-foreground">{staff.fullName}</h3>
                        <Badge variant={staff.active ? "default" : "secondary"} className={`mt-1 text-[10px] ${staff.active ? "bg-green-100 text-green-700 hover:bg-green-100" : ""}`}>
                          {staff.active ? "ACTIVE" : "INACTIVE"}
                        </Badge>
                      </div>
                    </div>
                    {canManageStaff && (
                      <div className="flex flex-col gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg hover:text-primary hover:bg-primary/10" onClick={() => openStaffEdit(staff)}>
                          <Edit2 className="w-4 h-4" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg hover:text-destructive hover:bg-destructive/10" onClick={() => openStaffDelete(staff)}>
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ── Transactions tab ───────────────────────────────────────────────── */}
        {activeTab === "transactions" && (
          <div className="flex flex-col gap-6 mt-4">
            <h2 className="text-xl font-bold text-foreground">Recent Transactions</h2>
            <div className="neumorphic overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-muted-foreground uppercase bg-background/50 border-b border-badge-outline">
                    <tr>
                      <th className="px-6 py-4 font-semibold">Type / Date</th>
                      <th className="px-6 py-4 font-semibold">Customer</th>
                      <th className="px-6 py-4 font-semibold">Staff</th>
                      <th className="px-6 py-4 font-semibold text-right">Points / Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadingTx ? (
                      Array(5).fill(0).map((_, i) => (
                        <tr key={i} className="border-b border-badge-outline">
                          <td colSpan={4} className="p-4"><Skeleton className="h-8 w-full" /></td>
                        </tr>
                      ))
                    ) : stationTransactions.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-6 py-12 text-center text-muted-foreground">
                          <Activity className="w-8 h-8 mx-auto mb-3 opacity-20" />
                          No transactions found
                        </td>
                      </tr>
                    ) : (
                      stationTransactions.map(tx => (
                        <tr key={tx.id} className="border-b border-badge-outline last:border-0 hover:bg-background/30 transition-colors">
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${tx.type === "earn" ? "bg-green-100 text-green-600" : "bg-orange-100 text-orange-600"}`}>
                                {tx.type === "earn" ? <Activity size={14} /> : <Droplets size={14} />}
                              </div>
                              <div>
                                <p className="font-semibold capitalize text-foreground">{tx.type}</p>
                                <p className="text-[11px] text-muted-foreground">{new Date(tx.createdAt).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4"><p className="font-medium text-foreground">{tx.customerName || "Unknown"}</p></td>
                          <td className="px-6 py-4 text-muted-foreground">{tx.staffName || `ID: ${tx.staffId}`}</td>
                          <td className="px-6 py-4 text-right">
                            <p className={`font-bold text-base ${tx.type === "earn" ? "text-green-600" : "text-orange-600"}`}>
                              {tx.type === "earn" ? "+" : "-"}{tx.type === "earn" ? tx.pointsEarned : tx.amount}
                            </p>
                            <p className="text-[11px] text-muted-foreground">Bal: {tx.balanceAfter}</p>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── Fuel Performance tab ───────────────────────────────────────────── */}
        {activeTab === "fuel" && (
          <div className="flex flex-col gap-6 mt-4">

            {/* Date filter */}
            <div className="neumorphic p-4 rounded-2xl flex flex-col sm:flex-row gap-3 items-start sm:items-center">
              <div className="flex items-center gap-2 shrink-0">
                <Calendar className="w-4 h-4 text-primary" />
                <span className="text-sm font-bold text-foreground">Filter:</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {([
                  { key: "today",  label: "Today" },
                  { key: "week",   label: "7 Days" },
                  { key: "month",  label: "This Month" },
                  { key: "30days", label: "30 Days" },
                  { key: "all",    label: "All Time" },
                ] as const).map(p => (
                  <button key={p.key} onClick={() => setDatePreset(p.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${datePreset === p.key ? "bg-primary text-white" : "neumorphic-inset text-muted-foreground hover:text-foreground"}`}>
                    {p.label}
                  </button>
                ))}
              </div>
              {datePreset === "all" && (
                <div className="flex items-center gap-2 ml-0 sm:ml-2">
                  <input type="date" value={customStart} onChange={e => setCustomStart(e.target.value)}
                    className="h-8 px-2 rounded-xl neumorphic-inset border-none bg-background text-foreground text-xs font-semibold" />
                  <span className="text-muted-foreground text-xs">→</span>
                  <input type="date" value={customEnd} onChange={e => setCustomEnd(e.target.value)}
                    className="h-8 px-2 rounded-xl neumorphic-inset border-none bg-background text-foreground text-xs font-semibold" />
                </div>
              )}
              <Button variant="ghost" size="icon" onClick={fetchFuelHistory} disabled={fuelLoading}
                className="ml-auto h-8 w-8 rounded-xl shrink-0" title="Refresh">
                {fuelLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <TrendingUp className="w-4 h-4 text-primary" />}
              </Button>
            </div>

            {/* Single combined summary card */}
            {fuelLoading ? (
              <Skeleton className="h-48 neumorphic rounded-3xl" />
            ) : (
              <div className="neumorphic p-3 md:p-6 rounded-3xl">
                {/* Station name header */}
                <div className="flex items-center gap-2 md:gap-3 mb-3 md:mb-5 pb-3 md:pb-4 border-b border-badge-outline">
                  <div className="w-7 h-7 md:w-10 md:h-10 rounded-2xl neumorphic-inset flex items-center justify-center text-primary font-bold text-xs md:text-lg shrink-0">
                    {station?.name.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-xs md:text-lg font-bold text-foreground truncate">{station?.name}</h2>
                    <p className="text-[10px] md:text-xs text-muted-foreground">Fuel Sales Summary · 1 L = 1 Point</p>
                  </div>
                  <div className="ml-auto text-right shrink-0">
                    <p className="text-[10px] md:text-xs text-muted-foreground uppercase tracking-wider font-semibold">Total</p>
                    <p className="text-lg md:text-2xl font-black text-primary">{grandTotalPoints.toLocaleString()}</p>
                    <p className="text-[9px] md:text-[10px] text-muted-foreground">pts / {grandTotalSales.toLocaleString()} L</p>
                  </div>
                </div>

                {/* Fuel type rows */}
                <div className="space-y-3">
                  {fuelSummary.map(ft => (
                    <div key={ft.id} className="flex items-center gap-2 md:gap-4 p-2 md:p-3 neumorphic-inset rounded-2xl">
                      <div className="w-2.5 h-2.5 md:w-3 md:h-3 rounded-full shrink-0" style={{ backgroundColor: ft.color }} />
                      <span className="font-bold text-foreground text-[10px] md:text-sm w-14 md:w-20 shrink-0 leading-tight">{ft.label}</span>
                      <div className="flex-1 grid grid-cols-2 gap-1 md:gap-2">
                        <div className="text-center">
                          <p className="text-[9px] md:text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">Points</p>
                          <p className="text-sm md:text-lg font-black text-foreground">{ft.totalPoints.toLocaleString()}</p>
                        </div>
                        <div className="text-center">
                          <p className="text-[9px] md:text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">Sales (L)</p>
                          <p className="text-sm md:text-lg font-black text-foreground">{ft.totalSales.toLocaleString()}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Fuel Sales Logs */}
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-lg font-bold text-foreground">Fuel Sales Logs</h2>
                  {!fuelLoading && fuelLogDates.length > 0 && (
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {showAllFuelLogs
                        ? `Showing all ${fuelLogDates.length} days`
                        : `Showing ${latestFuelLogDate}`}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {fuelLogDates.length > 1 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowAllFuelLogs(value => !value)}
                      className="rounded-xl text-xs"
                    >
                      {showAllFuelLogs ? (
                        <><ChevronUp className="w-4 h-4 mr-1" /> Show less</>
                      ) : (
                        <><ChevronDown className="w-4 h-4 mr-1" /> Show more ({hiddenFuelDayCount} days)</>
                      )}
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={exportFuelLogs}
                    disabled={fuelLoading || fuelLogs.length === 0}
                    className="rounded-xl text-xs"
                  >
                    <Download className="w-4 h-4 mr-1" /> Export Excel
                  </Button>
                </div>
              </div>
              <div className="neumorphic overflow-hidden rounded-2xl">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-[10px] md:text-xs text-muted-foreground uppercase bg-background/50 border-b border-badge-outline">
                      <tr>
                        <th className="px-2 md:px-5 py-2 md:py-3 font-semibold">Fuel Type</th>
                        <th className="px-2 md:px-5 py-2 md:py-3 font-semibold text-right">Points</th>
                        <th className="px-2 md:px-5 py-2 md:py-3 font-semibold text-right">Sales (L)</th>
                        <th className="px-2 md:px-5 py-2 md:py-3 font-semibold">Shift / Date</th>
                        <th className="px-2 md:px-5 py-2 md:py-3 font-semibold">Staff</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fuelLoading ? (
                        Array(5).fill(0).map((_, i) => (
                          <tr key={i} className="border-b border-badge-outline">
                            <td colSpan={5} className="p-3"><Skeleton className="h-7 w-full" /></td>
                          </tr>
                        ))
                      ) : fuelLogs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">
                            <Droplets className="w-8 h-8 mx-auto mb-2 opacity-20" />
                            No fuel logs for this period
                          </td>
                        </tr>
                      ) : (
                        visibleFuelLogs.map(log => (
                          <tr key={log.id} className="border-b border-badge-outline last:border-0 hover:bg-background/30 transition-colors">
                            <td className="px-2 md:px-5 py-2 md:py-3">
                              <div className="flex items-center gap-1.5 md:gap-2">
                                <div className="w-2 h-2 md:w-2.5 md:h-2.5 rounded-full shrink-0" style={{ backgroundColor: fuelColor(log.fuelType) }} />
                                <span className="font-semibold text-foreground text-[10px] md:text-sm">{fuelLabel(log.fuelType)}</span>
                              </div>
                            </td>
                            <td className="px-2 md:px-5 py-2 md:py-3 text-right font-bold text-foreground text-[10px] md:text-sm">{Number(log.sales).toLocaleString()}</td>
                            <td className="px-2 md:px-5 py-2 md:py-3 text-right text-muted-foreground text-[10px] md:text-sm">{Number(log.sales).toLocaleString()} L</td>
                            <td className="px-2 md:px-5 py-2 md:py-3">
                              <p className="text-foreground font-medium text-[10px] md:text-xs">{log.shiftDate}</p>
                              <p className="text-muted-foreground text-[9px] md:text-[10px]">
                                {log.shift}
                                {log.createdAt ? ` · ${new Date(log.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}
                              </p>
                            </td>
                            <td className="px-2 md:px-5 py-2 md:py-3 text-muted-foreground text-[10px] md:text-xs">{log.staffName || "—"}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Compact line chart */}
            {chartData.length > 0 && (
              <div className="neumorphic p-5 rounded-2xl">
                <h3 className="text-sm font-bold text-foreground mb-4 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-primary" />
                  Sales Trend (Litres / Points)
                </h3>
                <ResponsiveContainer width="100%" height={200}>
                  <LineChart data={chartData} margin={{ top: 4, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" strokeOpacity={0.5} />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={false} />
                    <Tooltip
                      contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12, fontSize: 12 }}
                      formatter={(value: any, name: string) => [`${Number(value).toLocaleString()} L`, fuelLabel(name)]}
                    />
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                    {FUEL_CFG.map(ft => (
                      <Line key={ft.id} type="monotone" dataKey={ft.id} name={ft.label}
                        stroke={ft.color} strokeWidth={2} dot={false}
                        activeDot={{ r: 4, strokeWidth: 0 }} />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Create Staff Dialog ─────────────────────────────────────────────── */}
      <Dialog open={isStaffCreateOpen} onOpenChange={setIsStaffCreateOpen}>
        <DialogContent className="neumorphic border-none sm:max-w-[400px]">
          <DialogHeader><DialogTitle>Add Staff Member</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium ml-1">Full Name</label>
              <Input value={staffForm.fullName} onChange={e => setStaffForm({...staffForm, fullName: e.target.value})}
                placeholder="Juan Dela Cruz" className="neumorphic-inset border-none bg-background rounded-xl h-12" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium ml-1">4-Digit PIN</label>
              <div className="flex gap-2">
                <Input value={staffForm.pinCode}
                  onChange={e => setStaffForm({...staffForm, pinCode: e.target.value.replace(/\D/g, "").substring(0, 4)})}
                  placeholder="1234" maxLength={4}
                  className="neumorphic-inset border-none bg-background rounded-xl h-12 text-center text-xl tracking-[0.5em] flex-1" />
                <Button type="button" variant="outline"
                  onClick={() => setStaffForm(f => ({ ...f, pinCode: generateUniquePin([f.pinCode]) }))}
                  className="h-12 px-3 rounded-xl shrink-0" title="Generate a random PIN">
                  <Shuffle className="w-4 h-4" />
                </Button>
              </div>
              <p className="text-[10px] text-muted-foreground text-center">Used for app login · tap <Shuffle className="inline w-3 h-3" /> to auto-generate</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsStaffCreateOpen(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleStaffCreate}
              disabled={createStaff.isPending || !staffForm.fullName || staffForm.pinCode.length !== 4}
              className="rounded-xl bg-primary text-white hover:bg-primary/90">
              {createStaff.isPending ? "Adding..." : "Add Staff"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Edit Staff Dialog ───────────────────────────────────────────────── */}
      <Dialog open={isStaffEditOpen} onOpenChange={setIsStaffEditOpen}>
        <DialogContent className="neumorphic border-none sm:max-w-[400px]">
          <DialogHeader><DialogTitle>Edit Staff Member</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium ml-1">Full Name</label>
              <Input value={staffForm.fullName} onChange={e => setStaffForm({...staffForm, fullName: e.target.value})}
                className="neumorphic-inset border-none bg-background rounded-xl h-12" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium ml-1">New PIN (Optional)</label>
              <div className="flex gap-2">
                <Input value={staffForm.pinCode}
                  onChange={e => setStaffForm({...staffForm, pinCode: e.target.value.replace(/\D/g, "").substring(0, 4)})}
                  placeholder="Leave blank to keep current" maxLength={4}
                  className="neumorphic-inset border-none bg-background rounded-xl h-12 text-center text-xl tracking-[0.5em] flex-1" />
                <Button type="button" variant="outline"
                  onClick={() => setStaffForm(f => ({ ...f, pinCode: generateUniquePin([f.pinCode]) }))}
                  className="h-12 px-3 rounded-xl shrink-0" title="Generate a random PIN">
                  <Shuffle className="w-4 h-4" />
                </Button>
              </div>
              <p className="text-[10px] text-muted-foreground text-center">Tap <Shuffle className="inline w-3 h-3" /> to auto-generate a new PIN</p>
            </div>
            <div className="flex items-center justify-between p-4 neumorphic-inset rounded-xl mt-2 bg-background">
              <div>
                <p className="font-medium text-sm">Account Status</p>
                <p className="text-xs text-muted-foreground">Inactive staff cannot log in</p>
              </div>
              <Switch checked={staffForm.active !== false}
                onCheckedChange={checked => setStaffForm({...staffForm, active: checked})} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsStaffEditOpen(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleStaffEdit}
              disabled={updateStaff.isPending || !staffForm.fullName || (staffForm.pinCode.length > 0 && staffForm.pinCode.length !== 4)}
              className="rounded-xl bg-primary text-white hover:bg-primary/90">
              {updateStaff.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete Staff Alert ──────────────────────────────────────────────── */}
      <AlertDialog open={isStaffDeleteOpen} onOpenChange={setIsStaffDeleteOpen}>
        <AlertDialogContent className="neumorphic border-none">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Staff?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to remove <strong>{selectedStaff?.fullName}</strong>? You can also just mark them as inactive if they might return.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl border-none hover:bg-secondary">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleStaffDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 rounded-xl">
              {deleteStaff.isPending ? "Removing..." : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Layout>
  );
}
