//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useEffect, useRef } from "react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import {
  Loader2, UserCog, Plus, Pencil, Trash2, X,
  ShieldCheck, LogOut, KeyRound, Wifi, WifiOff,
  Activity, RotateCcw, UserMinus, AlertTriangle, Menu,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useLocation } from "wouter";
import {
  getGetAdminMinusPointsQueryKey,
  useGetAdminMinusPoints,
  useListStations,
  useRestoreAdminMinusPoint,
} from "@workspace/api-client-react";

// ── Types ─────────────────────────────────────────────────────────────────

interface AdminAccount {
  id: number;
  username: string;
  fullName: string;
  accountType: "master" | "sub";
  permissionsJson: string;
  allowedStations: string;
  isActive: boolean;
  createdAt: string;
}

interface StationAccount {
  id: number;
  name: string;
  username: string;
  isSecured: boolean;
  createdAt: string;
}

interface AuditLogEntry {
  id: number;
  accountId: number | null;
  accountUsername: string;
  action: string;
  entityType: string | null;
  entityIds: string | null;
  details: string | null;
  createdAt: string;
}

interface DeletedCustomerEntry {
  id: number;
  originalId: number;
  stationId: number;
  stationName: string;
  fullName: string;
  phone: string;
  points: number;
  qrCode: string;
  originalCreatedAt: string | null;
  deletedAt: string;
  deletedBy: string;
  deletedByAccountId: number | null;
  restoredAt: string | null;
  restoredBy: string | null;
  transactionCount: number;
}

interface DeletedTransactionEntry {
  id: number;
  customerId: number;
  customerName: string | null;
  customerPhone: string | null;
  currentPoints: number | null;
  stationId: number;
  stationName: string | null;
  staffName: string | null;
  type: "earn" | "redeem";
  pointsEarned: number;
  balanceAfter: number;
  createdAt: string;
  voidedAt: string | null;
  voidedBy: number | null;
}

const ACTION_LABELS: Record<string, string> = {
  delete_customers:       "Deleted customer(s)",
  restore_customer:       "Restored customer",
  create_account:         "Created sub-account",
  edit_account:           "Edited sub-account",
  delete_account:         "Deleted sub-account",
  reset_password:         "Reset admin password",
  reset_station_password: "Reset station password",
  adjust_points:          "Adjusted points",
};

const PERMISSION_LABELS: Record<string, string> = {
  addStation: "Add Station",
  editStations: "Edit Stations",
  editCustomers: "Edit Customer Records",
  manageStaff: "Add/Manage Staff",
  adjustPointRates: "Adjust Fuel Point Rates",
  manageRewards: "Manage Rewards",
  canLogout: "Log Out",
};

// ── Modal wrapper ─────────────────────────────────────────────────────────

function Modal({
  open, onClose, title, children,
}: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg neumorphic rounded-3xl p-6 bg-background max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-xl font-bold text-foreground">{title}</h2>
          <button onClick={onClose} className="w-8 h-8 rounded-xl neumorphic flex items-center justify-center text-muted-foreground hover:text-foreground">
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────

export default function SubaccountsPage() {
  const { isAuthenticated, logout, isMaster, token: authToken } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { data: stations } = useListStations({});
  const [activeTab, setActiveTab] = useState<"admin" | "stations" | "audit" | "deleted" | "deletedTransactions" | "minusPoints">("admin");
  const [tabMenuOpen, setTabMenuOpen] = useState(false);
  const tabMenuRef = useRef<HTMLDivElement>(null);
  const [minusPointRestoreTarget, setMinusPointRestoreTarget] = useState<{
    id: number;
    customerName: string;
    amountDeducted: number;
  } | null>(null);
  const minusPointsQuery = useGetAdminMinusPoints({
    query: {
      queryKey: getGetAdminMinusPointsQueryKey(),
      enabled: activeTab === "minusPoints" && isMaster,
      staleTime: 0,
    },
  });
  const minusPointEntries = minusPointsQuery.data ?? [];
  const restoreMinusPointMutation = useRestoreAdminMinusPoint({
    mutation: {
      onSuccess: (result) => {
        setMinusPointRestoreTarget(null);
        toast({
          title: "Deduction restored",
          description: `${Number(result.amountRestored).toFixed(3)} points were returned to the customer's balance.`,
        });
        void minusPointsQuery.refetch();
      },
      onError: (error) => {
        toast({
          title: "Could not restore deduction",
          description: error instanceof Error ? error.message : "Try again.",
          variant: "destructive",
        });
      },
    },
  });

  // ── Admin accounts state ─────────────────────────────────────────────
  const [accounts, setAccounts] = useState<AdminAccount[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminAccount | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminAccount | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    username: "",
    accountPassword: "",
    fullName: "",
    permissions: {} as Record<string, boolean>,
    allowedStations: [] as number[],
  });
  const [adminPw, setAdminPw] = useState("");

  // ── Admin password reset state ────────────────────────────────────────
  const [pwResetTarget, setPwResetTarget] = useState<AdminAccount | null>(null);
  const [newPwForAdmin, setNewPwForAdmin] = useState("");

  // ── Station accounts state ────────────────────────────────────────────
  const [stationAccounts, setStationAccounts] = useState<StationAccount[]>([]);
  const [loadingStations, setLoadingStations] = useState(false);
  const [stationPwTarget, setStationPwTarget] = useState<StationAccount | null>(null);
  const [newStationPw, setNewStationPw] = useState("");

  // ── Audit log state ───────────────────────────────────────────────────
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);

  // ── Deleted customers state ───────────────────────────────────────────
  const [deletedCustomers, setDeletedCustomers] = useState<DeletedCustomerEntry[]>([]);
  const [deletedLoading, setDeletedLoading] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<DeletedCustomerEntry | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [deletedTransactions, setDeletedTransactions] = useState<DeletedTransactionEntry[]>([]);
  const [deletedTransactionsLoading, setDeletedTransactionsLoading] = useState(false);
  const [restoringTransactionId, setRestoringTransactionId] = useState<number | null>(null);

  useEffect(() => {
    if (!isAuthenticated) { setLocation("/login"); return; }
    fetchAccounts();
  }, [isAuthenticated]);

  useEffect(() => {
    if (activeTab === "stations" && isMaster) fetchStationAccounts();
    if (activeTab === "audit"    && isMaster) fetchAuditLog();
    if (activeTab === "deleted"  && isMaster) fetchDeletedCustomers();
    if (activeTab === "deletedTransactions" && isMaster) fetchDeletedTransactions();
  }, [activeTab]);

  useEffect(() => {
    if (!tabMenuOpen) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!tabMenuRef.current?.contains(event.target as Node)) setTabMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setTabMenuOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [tabMenuOpen]);

  // ── Admin account helpers ─────────────────────────────────────────────

  async function fetchAccounts() {
    setLoadingAccounts(true);
    try {
      const r = await fetch("/api/admin/subaccounts");
      setAccounts(await r.json());
    } catch {
      toast({ title: "Error loading accounts", variant: "destructive" });
    } finally {
      setLoadingAccounts(false);
    }
  }

  function openAdd() {
    setEditing(null);
    setForm({ username: "", accountPassword: "", fullName: "", permissions: {}, allowedStations: [] });
    setAdminPw("");
    setModalOpen(true);
  }

  function openEdit(acc: AdminAccount) {
    setEditing(acc);
    let perms: Record<string, boolean> = {};
    let stationIds: number[] = [];
    try { perms = JSON.parse(acc.permissionsJson); } catch {}
    try { stationIds = JSON.parse(acc.allowedStations); } catch {}
    setForm({ username: acc.username, accountPassword: "", fullName: acc.fullName, permissions: perms, allowedStations: stationIds });
    setAdminPw("");
    setModalOpen(true);
  }

  function togglePerm(key: string) {
    setForm((f) => ({ ...f, permissions: { ...f.permissions, [key]: !f.permissions[key] } }));
  }

  function toggleStation(id: number) {
    setForm((f) => ({
      ...f,
      allowedStations: f.allowedStations.includes(id)
        ? f.allowedStations.filter((s) => s !== id)
        : [...f.allowedStations, id],
    }));
  }

  async function handleSave() {
    if (!adminPw) { toast({ title: "HQ admin password required", variant: "destructive" }); return; }
    if (!form.username || !form.fullName) { toast({ title: "Username and full name required", variant: "destructive" }); return; }
    if (!editing && !form.accountPassword) { toast({ title: "Password required for new account", variant: "destructive" }); return; }
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        password: adminPw,
        username: form.username,
        fullName: form.fullName,
        permissionsJson: form.permissions,
        allowedStations: form.allowedStations,
      };
      if (form.accountPassword) body.accountPassword = form.accountPassword;

      const url = editing ? `/api/admin/subaccounts/${editing.id}` : "/api/admin/subaccounts";
      const method = editing ? "PUT" : "POST";
      const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!r.ok) { const d = await r.json(); throw new Error(d.error); }
      toast({ title: editing ? "Account updated" : "Account created" });
      setModalOpen(false);
      fetchAccounts();
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget || !adminPw) { toast({ title: "HQ admin password required", variant: "destructive" }); return; }
    setSaving(true);
    try {
      const r = await fetch(`/api/admin/subaccounts/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: adminPw }),
      });
      if (!r.ok) { const d = await r.json(); throw new Error(d.error); }
      toast({ title: "Account deleted" });
      setDeleteTarget(null);
      setAdminPw("");
      fetchAccounts();
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function handleAdminPasswordReset() {
    if (!pwResetTarget || !newPwForAdmin) return;
    if (newPwForAdmin.length < 8) {
      toast({ title: "Password must be at least 8 characters", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const r = await fetch(`/api/accounts/admins/${pwResetTarget.id}/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken ?? ""}` },
        body: JSON.stringify({ newPassword: newPwForAdmin }),
      });
      if (!r.ok) { const d = await r.json(); throw new Error(d.error); }
      toast({ title: "Password reset successfully" });
      setPwResetTarget(null);
      setNewPwForAdmin("");
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  // ── Station account helpers ───────────────────────────────────────────

  async function fetchStationAccounts() {
    setLoadingStations(true);
    try {
      const r = await fetch("/api/accounts/stations", {
        headers: { Authorization: `Bearer ${authToken ?? ""}` },
      });
      if (!r.ok) throw new Error("Failed to load station accounts");
      setStationAccounts(await r.json());
    } catch {
      toast({ title: "Error loading station accounts", variant: "destructive" });
    } finally {
      setLoadingStations(false);
    }
  }

  async function handleStationPasswordReset() {
    if (!stationPwTarget || !newStationPw) return;
    if (newStationPw.length < 6) {
      toast({ title: "Password must be at least 6 characters", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const r = await fetch(`/api/accounts/stations/${stationPwTarget.id}/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken ?? ""}` },
        body: JSON.stringify({ newPassword: newStationPw }),
      });
      if (!r.ok) { const d = await r.json(); throw new Error(d.error); }
      toast({ title: `Password updated for ${stationPwTarget.name}` });
      setStationPwTarget(null);
      setNewStationPw("");
      fetchStationAccounts();
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  // ── Audit log helpers ─────────────────────────────────────────────────

  async function fetchAuditLog() {
    setAuditLoading(true);
    try {
      const r = await fetch("/api/accounts/audit-log?limit=200", {
        headers: { Authorization: `Bearer ${authToken ?? ""}` },
      });
      if (r.ok) setAuditLog(await r.json());
    } catch { /* ignore */ }
    setAuditLoading(false);
  }

  // ── Deleted customers helpers ─────────────────────────────────────────

  async function fetchDeletedCustomers() {
    setDeletedLoading(true);
    try {
      const r = await fetch("/api/accounts/deleted-customers", {
        headers: { Authorization: `Bearer ${authToken ?? ""}` },
      });
      if (r.ok) setDeletedCustomers(await r.json());
    } catch { /* ignore */ }
    setDeletedLoading(false);
  }

  async function fetchDeletedTransactions() {
    setDeletedTransactionsLoading(true);
    try {
      const response = await fetch("/api/admin/deleted-transactions", {
        headers: { Authorization: `Bearer ${authToken ?? ""}` },
      });
      if (!response.ok) throw new Error("Could not load deleted transactions");
      setDeletedTransactions(await response.json());
    } catch (error) {
      toast({
        title: "Could not load deleted transactions",
        description: error instanceof Error ? error.message : "Try again.",
        variant: "destructive",
      });
    } finally {
      setDeletedTransactionsLoading(false);
    }
  }

  async function restoreDeletedTransaction(transaction: DeletedTransactionEntry) {
    const pointsAdjustment = -Number(transaction.pointsEarned);
    const accepted = window.confirm(
      `Restore this ${transaction.type === "earn" ? "earned" : "redeemed"} transaction for ${transaction.customerName ?? "this customer"}? This will apply ${pointsAdjustment >= 0 ? "+" : "−"}${Math.abs(pointsAdjustment).toFixed(3)} points to the customer again.`,
    );
    if (!accepted) return;

    setRestoringTransactionId(transaction.id);
    try {
      const response = await fetch(`/api/admin/transactions/${transaction.id}/restore`, {
        method: "POST",
        headers: { Authorization: `Bearer ${authToken ?? ""}` },
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Transaction could not be restored");
      toast({
        title: "Transaction restored",
        description: `${transaction.customerName ?? "Customer"}'s balance was adjusted by ${pointsAdjustment >= 0 ? "+" : "−"}${Math.abs(pointsAdjustment).toFixed(3)} points.`,
      });
      await fetchDeletedTransactions();
    } catch (error) {
      toast({
        title: "Transaction restore failed",
        description: error instanceof Error ? error.message : "Try again.",
        variant: "destructive",
      });
    } finally {
      setRestoringTransactionId(null);
    }
  }

  async function handleRestore() {
    if (!restoreTarget) return;
    setRestoring(true);
    try {
      const r = await fetch(`/api/accounts/deleted-customers/${restoreTarget.id}/restore`, {
        method: "POST",
        headers: { Authorization: `Bearer ${authToken ?? ""}` },
      });
      if (!r.ok) { const d = await r.json(); throw new Error(d.error); }
      toast({
        title: "Customer restored ✓",
        description: `${restoreTarget.fullName} and ${restoreTarget.transactionCount} transaction(s) are back in the system.`,
      });
      setRestoreTarget(null);
      fetchDeletedCustomers();
    } catch (e: any) {
      toast({ title: "Restore failed", description: e.message, variant: "destructive" });
    }
    setRestoring(false);
  }

  // ── Utilities ─────────────────────────────────────────────────────────

  function parseAllowedStations(acc: AdminAccount): number[] {
    try { return JSON.parse(acc.allowedStations); } catch { return []; }
  }

  function parsePerms(acc: AdminAccount): Record<string, boolean> {
    try { return JSON.parse(acc.permissionsJson); } catch { return {}; }
  }

  const tabItems = [
    { id: "admin" as const, label: "Admin Accounts", icon: UserCog },
    { id: "stations" as const, label: "Station Passwords", icon: KeyRound },
    ...(isMaster ? [
      { id: "audit" as const, label: "Activity Log", icon: Activity },
      { id: "deleted" as const, label: "Deleted Customers", icon: UserMinus },
      { id: "deletedTransactions" as const, label: "Deleted Transactions", icon: RotateCcw },
      { id: "minusPoints" as const, label: "Minus Points", icon: UserMinus },
    ] : []),
  ];
  const activeTabItem = tabItems.find(item => item.id === activeTab) ?? tabItems[0];

  // ── Render ────────────────────────────────────────────────────────────

  return (
    <Layout>
      <div className="flex flex-col gap-6">

        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Account Management</h1>
            <p className="text-muted-foreground mt-1">Manage admin sub-accounts and station login credentials</p>
          </div>
          <div className="flex gap-2">
            {activeTab === "admin" && isMaster && (
              <Button onClick={openAdd} className="h-11 rounded-2xl bg-primary text-primary-foreground font-bold">
                <Plus className="w-4 h-4 mr-2" /> New Account
              </Button>
            )}
            <Button onClick={logout} variant="outline" className="h-11 rounded-2xl font-bold">
              <LogOut className="w-4 h-4 mr-2" /> Log Out
            </Button>
          </div>
        </div>

        {/* Master admin note */}
        <div className="neumorphic-inset rounded-2xl px-5 py-4 flex items-center gap-3">
          <ShieldCheck className="w-5 h-5 text-primary shrink-0" />
          <p className="text-sm text-foreground">
            <strong>Master Admin</strong> always has full unrestricted access to all stations and features.
            Passwords are secured with bcrypt (cost 12) — never stored in plaintext.
          </p>
        </div>

        {/* Section menu */}
        <div ref={tabMenuRef} className={`relative w-fit ${tabMenuOpen ? "z-50" : ""}`}>
          <Button
            type="button"
            variant="outline"
            aria-label={`Open account sections. Current section: ${activeTabItem.label}`}
            aria-haspopup="menu"
            aria-expanded={tabMenuOpen}
            onClick={() => setTabMenuOpen(open => !open)}
            className="h-12 gap-3 rounded-2xl px-4 font-semibold"
          >
            <Menu className="h-5 w-5" />
            <activeTabItem.icon className="h-4 w-4 text-primary" />
            <span>{activeTabItem.label}</span>
          </Button>
          {tabMenuOpen && (
            <div
              id="subaccounts-section-menu"
              role="menu"
              aria-label="Account sections"
              className="absolute left-0 top-full z-50 mt-2 min-w-60 rounded-2xl border border-border/60 bg-background p-2 shadow-xl"
            >
              {tabItems.map(item => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    aria-current={activeTab === item.id ? "page" : undefined}
                    onClick={() => {
                      setActiveTab(item.id);
                      setTabMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                      activeTab === item.id
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* ── Admin Accounts Tab ─────────────────────────────────────── */}
        {activeTab === "admin" && (
          <>
            {loadingAccounts ? (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="w-5 h-5 animate-spin" /> Loading accounts…
              </div>
            ) : accounts.length === 0 ? (
              <div className="neumorphic p-10 rounded-3xl text-center text-muted-foreground">
                <UserCog className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p className="font-semibold">No sub-accounts yet</p>
              </div>
            ) : (
              <div className="space-y-4">
                {accounts.map((acc) => {
                  const perms = parsePerms(acc);
                  const stationIds = parseAllowedStations(acc);
                  const stationNames = stationIds.map((id) => stations?.find((s) => s.id === id)?.name ?? `Station ${id}`);
                  const activePerms = Object.entries(PERMISSION_LABELS).filter(([k]) => perms[k]);
                  const isMasterRow = (acc as any).accountType === "master";
                  return (
                    <div key={acc.id} className={`neumorphic p-5 rounded-3xl ${!acc.isActive ? "opacity-50" : ""}`}>
                      <div className="flex items-start justify-between gap-3 flex-wrap">
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-bold text-foreground">{acc.fullName}</p>
                            {isMasterRow && (
                              <span className="text-xs bg-primary/15 text-primary font-bold px-2 py-0.5 rounded-full">Master</span>
                            )}
                          </div>
                          <p className="text-sm text-muted-foreground">@{acc.username}</p>
                        </div>
                        <div className="flex gap-2 flex-wrap">
                          {isMaster && !isMasterRow && (
                            <>
                              <Button size="sm" variant="outline" onClick={() => { setPwResetTarget(acc); setNewPwForAdmin(""); }} className="rounded-xl h-9">
                                <KeyRound className="w-3.5 h-3.5 mr-1" /> Reset PW
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => openEdit(acc)} className="rounded-xl h-9">
                                <Pencil className="w-3.5 h-3.5 mr-1" /> Edit
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => { setDeleteTarget(acc); setAdminPw(""); }} className="rounded-xl h-9 text-destructive hover:bg-destructive/10">
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </>
                          )}
                          {isMaster && isMasterRow && (
                            <Button size="sm" variant="outline" onClick={() => { setPwResetTarget(acc); setNewPwForAdmin(""); }} className="rounded-xl h-9">
                              <KeyRound className="w-3.5 h-3.5 mr-1" /> Change My Password
                            </Button>
                          )}
                        </div>
                      </div>
                      {!isMasterRow && (
                        <div className="mt-3 space-y-1.5">
                          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Stations visible</p>
                          <div className="flex flex-wrap gap-1.5">
                            {stationNames.length === 0 ? (
                              <span className="text-xs text-muted-foreground">All stations</span>
                            ) : stationNames.map((n) => (
                              <span key={n} className="text-xs bg-primary/10 text-primary font-semibold px-2 py-0.5 rounded-full">{n}</span>
                            ))}
                          </div>
                          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mt-2">Permissions</p>
                          <div className="flex flex-wrap gap-1.5">
                            {activePerms.length === 0 ? (
                              <span className="text-xs text-muted-foreground">No permissions granted</span>
                            ) : activePerms.map(([, label]) => (
                              <span key={label} className="text-xs bg-emerald-100 text-emerald-700 font-semibold px-2 py-0.5 rounded-full">{label}</span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* ── Station Passwords Tab ──────────────────────────────────── */}
        {activeTab === "stations" && (
          <>
            {!isMaster ? (
              <div className="neumorphic p-10 rounded-3xl text-center text-muted-foreground">
                <ShieldCheck className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p className="font-semibold">Master admin access required</p>
              </div>
            ) : loadingStations ? (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="w-5 h-5 animate-spin" /> Loading stations…
              </div>
            ) : stationAccounts.length === 0 ? (
              <div className="neumorphic p-10 rounded-3xl text-center text-muted-foreground">
                <KeyRound className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p className="font-semibold">No stations found</p>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground px-1">
                  Set a new bcrypt-hashed password for any station. Stations without a hash badge still use a legacy plaintext password and should be updated.
                </p>
                {stationAccounts.map((s) => (
                  <div key={s.id} className="neumorphic p-4 rounded-2xl flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-3">
                      {s.isSecured ? (
                        <Wifi className="w-5 h-5 text-emerald-500 shrink-0" />
                      ) : (
                        <WifiOff className="w-5 h-5 text-amber-500 shrink-0" />
                      )}
                      <div>
                        <p className="font-semibold text-foreground">{s.name}</p>
                        <p className="text-xs text-muted-foreground">@{s.username}</p>
                      </div>
                      {s.isSecured ? (
                        <span className="text-xs bg-emerald-100 text-emerald-700 font-bold px-2 py-0.5 rounded-full">Secured</span>
                      ) : (
                        <span className="text-xs bg-amber-100 text-amber-700 font-bold px-2 py-0.5 rounded-full">Legacy plaintext</span>
                      )}
                    </div>
                    <Button size="sm" variant="outline" onClick={() => { setStationPwTarget(s); setNewStationPw(""); }} className="rounded-xl h-9">
                      <KeyRound className="w-3.5 h-3.5 mr-1" /> Reset Password
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        {/* ── Activity Log Tab (master only) ────────────────────────── */}
        {activeTab === "audit" && (
          <>
            {!isMaster ? (
              <div className="neumorphic p-10 rounded-3xl text-center text-muted-foreground">
                <ShieldCheck className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p className="font-semibold">Master admin access required</p>
              </div>
            ) : auditLoading ? (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="w-5 h-5 animate-spin" /> Loading activity log…
              </div>
            ) : auditLog.length === 0 ? (
              <div className="neumorphic p-10 rounded-3xl text-center text-muted-foreground">
                <Activity className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p className="font-semibold">No activity recorded yet</p>
                <p className="text-sm mt-1">Actions by sub-accounts will appear here.</p>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground px-1">Showing last {auditLog.length} entries</p>
                {auditLog.map((entry) => {
                  let detail = "";
                  try {
                    const d = JSON.parse(entry.details ?? "{}");
                    if (entry.action === "delete_customers") {
                      detail = `${d.count ?? 0} customer(s): ${(d.names ?? []).slice(0, 3).join(", ")}${(d.names ?? []).length > 3 ? ` +${(d.names ?? []).length - 3} more` : ""}`;
                    } else if (entry.action === "restore_customer") {
                      detail = `${d.name ?? ""} (${d.phone ?? ""}) — ${d.points ?? 0} pts`;
                    } else if (entry.action === "delete_account" || entry.action === "edit_account" || entry.action === "create_account") {
                      detail = `@${d.username ?? ""} — ${d.fullName ?? ""}`;
                    }
                  } catch { /* ignore */ }

                  return (
                    <div key={entry.id} className="neumorphic p-4 rounded-2xl flex items-start gap-3">
                      <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                        <Activity className="w-4 h-4 text-primary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-foreground">
                            {ACTION_LABELS[entry.action] ?? entry.action}
                          </span>
                          <span className="text-xs bg-primary/10 text-primary font-semibold px-2 py-0.5 rounded-full">
                            @{entry.accountUsername}
                          </span>
                        </div>
                        {detail && (
                          <p className="text-xs text-muted-foreground mt-0.5 truncate">{detail}</p>
                        )}
                        <p className="text-[11px] text-muted-foreground/60 mt-1">
                          {new Date(entry.createdAt).toLocaleString()}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* ── Deleted Customers Tab (master only) ───────────────────── */}
        {activeTab === "deleted" && (
          <>
            {!isMaster ? (
              <div className="neumorphic p-10 rounded-3xl text-center text-muted-foreground">
                <ShieldCheck className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p className="font-semibold">Master admin access required</p>
              </div>
            ) : deletedLoading ? (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="w-5 h-5 animate-spin" /> Loading deleted customers…
              </div>
            ) : deletedCustomers.length === 0 ? (
              <div className="neumorphic p-10 rounded-3xl text-center text-muted-foreground">
                <UserMinus className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p className="font-semibold">No deleted customers</p>
                <p className="text-sm mt-1">Deleted customers appear here and can be restored.</p>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground px-1">
                  {deletedCustomers.length} customer(s) in the archive — click Restore to bring one back.
                </p>
                {deletedCustomers.map((c) => (
                  <div key={c.id} className="neumorphic p-4 rounded-2xl">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="font-bold text-foreground">{c.fullName}</p>
                          <span className="text-xs bg-muted text-muted-foreground font-semibold px-2 py-0.5 rounded-full">{c.stationName}</span>
                        </div>
                        <p className="text-sm text-muted-foreground">{c.phone}</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          <span className="font-semibold text-foreground">{c.points.toFixed(3)}</span> pts at deletion
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">
                          {c.transactionCount} transaction(s) saved for restore
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setRestoreTarget(c)}
                        className="rounded-xl h-9 text-primary border-primary/30 hover:bg-primary/10"
                      >
                        <RotateCcw className="w-3.5 h-3.5 mr-1" /> Restore
                      </Button>
                    </div>
                    <div className="mt-2 pt-2 border-t border-border/40 flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>Deleted by <strong>@{c.deletedBy}</strong></span>
                      <span>{new Date(c.deletedAt).toLocaleString()}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {activeTab === "deletedTransactions" && (
          <>
            {!isMaster ? (
              <div className="neumorphic p-10 rounded-3xl text-center text-muted-foreground">
                <ShieldCheck className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p className="font-semibold">Master admin access required</p>
              </div>
            ) : deletedTransactionsLoading ? (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="w-5 h-5 animate-spin" /> Loading deleted transactions…
              </div>
            ) : deletedTransactions.length === 0 ? (
              <div className="neumorphic p-10 rounded-3xl text-center text-muted-foreground">
                <RotateCcw className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p className="font-semibold">No deleted transactions</p>
                <p className="text-sm mt-1">Deleted point transactions for active customers will appear here.</p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-muted-foreground px-1">
                    {deletedTransactions.length} recent deleted transaction(s). Restoring reapplies their point change.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void fetchDeletedTransactions()}
                    className="shrink-0 rounded-xl"
                    data-testid="button-refresh-deleted-transactions"
                  >
                    Refresh
                  </Button>
                </div>
                {deletedTransactions.map((transaction) => {
                  const pointsAdjustment = -Number(transaction.pointsEarned);
                  return (
                    <article key={transaction.id} className="neumorphic rounded-2xl p-4" data-testid={`deleted-transaction-${transaction.id}`}>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-foreground">
                              {transaction.customerName ?? `Customer #${transaction.customerId}`}
                            </p>
                            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                              transaction.type === "earn"
                                ? "bg-emerald-500/10 text-emerald-700"
                                : "bg-amber-500/10 text-amber-700"
                            }`}>
                              {transaction.type === "earn" ? "Earn" : "Redeem"}
                            </span>
                          </div>
                          <p className="mt-1 text-sm text-muted-foreground">
                            {transaction.customerPhone ?? "No phone"} · {transaction.stationName ?? `Station #${transaction.stationId}`}
                            {transaction.staffName ? ` · Staff: ${transaction.staffName}` : ""}
                          </p>
                          <p className={`mt-2 font-mono text-sm font-bold ${pointsAdjustment < 0 ? "text-destructive" : "text-emerald-700"}`}>
                            Points reversed: {pointsAdjustment < 0 ? "−" : "+"}{Math.abs(pointsAdjustment).toFixed(3)}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Customer balance now: {Number(transaction.currentPoints ?? 0).toFixed(3)} pts
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Transaction: {new Date(transaction.createdAt).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}
                            {" · Deleted: "}
                            {transaction.voidedAt
                              ? new Date(transaction.voidedAt).toLocaleString("en-PH", { timeZone: "Asia/Manila" })
                              : "—"}
                            {transaction.voidedBy ? ` · Admin #${transaction.voidedBy}` : ""}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={restoringTransactionId !== null}
                          onClick={() => void restoreDeletedTransaction(transaction)}
                          className="shrink-0 rounded-xl text-primary border-primary/30 hover:bg-primary/10"
                          data-testid={`button-restore-transaction-${transaction.id}`}
                        >
                          {restoringTransactionId === transaction.id
                            ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                            : <RotateCcw className="mr-1 h-3.5 w-3.5" />}
                          Restore
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}

        {activeTab === "minusPoints" && (
          <>
            {!isMaster ? (
              <div className="neumorphic p-10 rounded-3xl text-center text-muted-foreground">
                <ShieldCheck className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p className="font-semibold">Master admin access required</p>
              </div>
            ) : minusPointsQuery.isLoading ? (
              <div className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="w-5 h-5 animate-spin" /> Loading minus point history…
              </div>
            ) : minusPointsQuery.isError ? (
              <div className="neumorphic p-8 rounded-3xl text-center">
                <p className="font-semibold text-foreground">Could not load minus point history</p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void minusPointsQuery.refetch()}
                  className="mt-3 rounded-xl"
                >
                  Try Again
                </Button>
              </div>
            ) : minusPointEntries.length === 0 ? (
              <div className="neumorphic p-10 rounded-3xl text-center text-muted-foreground">
                <UserMinus className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p className="font-semibold">No manual point deductions</p>
                <p className="text-sm mt-1">Negative point adjustments will appear here.</p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {minusPointEntries.length} manual deduction(s)
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Redemptions and deleted transactions are listed in their own sections.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void minusPointsQuery.refetch()}
                    className="shrink-0 rounded-xl"
                    data-testid="button-refresh-minus-points"
                  >
                    Refresh
                  </Button>
                </div>
                {minusPointEntries.map((entry) => (
                  <article key={entry.id} className="neumorphic rounded-2xl p-4" data-testid={`minus-point-entry-${entry.id}`}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-bold text-foreground">{entry.customerName}</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {entry.customerPhone ?? "No phone"}
                          {entry.stationName ? ` · ${entry.stationName}` : entry.stationId ? ` · Station #${entry.stationId}` : ""}
                        </p>
                        <p className="mt-2 font-mono text-sm font-bold text-destructive">
                          −{Number(entry.amountDeducted).toFixed(3)} pts
                        </p>
                      </div>
                        <div className="flex flex-col items-end gap-2">
                          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                            entry.restored
                              ? "bg-emerald-500/10 text-emerald-700"
                              : "bg-destructive/10 text-destructive"
                          }`}>
                            {entry.restored ? "Restored" : "Deducted"}
                          </span>
                          {!entry.restored && entry.canRestore && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={restoreMinusPointMutation.isPending}
                              onClick={() => setMinusPointRestoreTarget({
                                id: entry.id,
                                customerName: entry.customerName,
                                amountDeducted: Number(entry.amountDeducted),
                              })}
                              className="rounded-xl text-primary border-primary/30 hover:bg-primary/10"
                              data-testid={`button-restore-minus-point-${entry.id}`}
                            >
                              {restoreMinusPointMutation.isPending
                                ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                                : <RotateCcw className="mr-1 h-3.5 w-3.5" />}
                              Restore
                            </Button>
                          )}
                          {!entry.restored && !entry.canRestore && (
                            <span className="text-xs text-muted-foreground">
                              Customer is no longer active
                            </span>
                          )}
                        </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-3 text-xs text-muted-foreground">
                      <span>Deducted by <strong className="text-foreground">@{entry.accountUsername}</strong></span>
                      <span>{new Date(entry.createdAt).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}</span>
                    </div>
                      {entry.restoredAt && (
                        <p className="mt-2 text-xs text-emerald-700">
                          Restored: {new Date(entry.restoredAt).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}
                        </p>
                      )}
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <Modal
        open={minusPointRestoreTarget !== null}
        onClose={() => setMinusPointRestoreTarget(null)}
        title="Restore Deducted Points?"
      >
        {minusPointRestoreTarget && (
          <div className="space-y-5">
            <p className="text-sm leading-relaxed text-muted-foreground">
              Restore{" "}
              <strong className="text-foreground">
                {Number(minusPointRestoreTarget.amountDeducted).toFixed(3)} points
              </strong>{" "}
              to {minusPointRestoreTarget.customerName}? This adds the points back and can only be done once.
            </p>
            <div className="flex justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={restoreMinusPointMutation.isPending}
                onClick={() => setMinusPointRestoreTarget(null)}
                className="rounded-xl"
              >
                No, Cancel
              </Button>
              <Button
                type="button"
                disabled={restoreMinusPointMutation.isPending}
                onClick={() => {
                  if (minusPointRestoreTarget) {
                    restoreMinusPointMutation.mutate({ id: minusPointRestoreTarget.id });
                  }
                }}
                className="rounded-xl"
              >
                {restoreMinusPointMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Yes, Restore
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Add / Edit admin account modal ──────────────────────────── */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? "Edit Account" : "New Business Account"}>
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-sm font-semibold">Full Name *</Label>
              <Input value={form.fullName} onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))} placeholder="Business Owner Name" className="h-11 rounded-2xl neumorphic-inset border-none bg-background px-4" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm font-semibold">Username *</Label>
              <Input value={form.username} onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))} placeholder="login_username" className="h-11 rounded-2xl neumorphic-inset border-none bg-background px-4" disabled={!!editing} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-sm font-semibold">{editing ? "New Password (leave blank to keep)" : "Password *"}</Label>
            <Input type="password" value={form.accountPassword} onChange={(e) => setForm((f) => ({ ...f, accountPassword: e.target.value }))} placeholder={editing ? "Leave blank to keep current" : "Account password"} className="h-11 rounded-2xl neumorphic-inset border-none bg-background px-4" />
          </div>

          <div className="space-y-2">
            <Label className="text-sm font-semibold">Permissions</Label>
            <div className="space-y-1.5">
              {Object.entries(PERMISSION_LABELS).map(([key, label]) => (
                <label key={key} className="flex items-center gap-3 neumorphic-inset rounded-xl px-3 py-2 cursor-pointer">
                  <input type="checkbox" checked={!!form.permissions[key]} onChange={() => togglePerm(key)} className="w-4 h-4 accent-primary" />
                  <span className="text-sm font-medium text-foreground">{label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-sm font-semibold">HQ Admin Password *</Label>
            <Input type="password" value={adminPw} onChange={(e) => setAdminPw(e.target.value)} placeholder="Required to save" className="h-11 rounded-2xl neumorphic-inset border-none bg-background px-4" />
          </div>
          <Button onClick={handleSave} disabled={saving} className="w-full h-11 rounded-2xl bg-primary text-primary-foreground font-bold">
            {saving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
            {editing ? "Save Changes" : "Create Account"}
          </Button>
        </div>
      </Modal>

      {/* ── Delete admin account modal ───────────────────────────────── */}
      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Delete Account">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Delete account <strong>@{deleteTarget?.username}</strong>? This cannot be undone.</p>
          <div className="space-y-1.5">
            <Label className="text-sm font-semibold">HQ Admin Password</Label>
            <Input type="password" value={adminPw} onChange={(e) => setAdminPw(e.target.value)} placeholder="Required" className="h-11 rounded-2xl neumorphic-inset border-none bg-background px-4" />
          </div>
          <div className="flex gap-3">
            <Button variant="outline" onClick={() => setDeleteTarget(null)} className="flex-1 h-11 rounded-2xl">Cancel</Button>
            <Button onClick={handleDelete} disabled={saving} className="flex-1 h-11 rounded-2xl bg-destructive hover:bg-destructive/90 text-white font-bold">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Delete"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* ── Admin password reset modal ───────────────────────────────── */}
      <Modal open={!!pwResetTarget} onClose={() => setPwResetTarget(null)} title="Reset Admin Password">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Set a new password for <strong>@{pwResetTarget?.username}</strong>.
            The new password will be stored as a bcrypt hash — the old password will stop working immediately.
          </p>
          <div className="space-y-1.5">
            <Label className="text-sm font-semibold">New Password *</Label>
            <Input type="password" value={newPwForAdmin} onChange={(e) => setNewPwForAdmin(e.target.value)} placeholder="Minimum 8 characters" className="h-11 rounded-2xl neumorphic-inset border-none bg-background px-4" />
          </div>
          <div className="flex gap-3">
            <Button variant="outline" onClick={() => setPwResetTarget(null)} className="flex-1 h-11 rounded-2xl">Cancel</Button>
            <Button onClick={handleAdminPasswordReset} disabled={saving || newPwForAdmin.length < 8} className="flex-1 h-11 rounded-2xl bg-primary text-primary-foreground font-bold">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Reset Password"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* ── Restore deleted customer modal ───────────────────────────── */}
      <Modal open={!!restoreTarget} onClose={() => setRestoreTarget(null)} title="Restore Customer">
        <div className="space-y-4">
          <div className="flex items-start gap-3 p-3 rounded-2xl bg-amber-50 border border-amber-200">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-sm text-amber-800">
              This will re-add <strong>{restoreTarget?.fullName}</strong> ({restoreTarget?.phone}) with their
              previous balance of <strong>{restoreTarget?.points?.toFixed(3)} pts</strong> and restore
              <strong> {restoreTarget?.transactionCount ?? 0} transaction(s)</strong>.
            </p>
          </div>
          <div className="space-y-1 text-sm">
            <div className="flex justify-between py-1.5 border-b border-border/40">
              <span className="text-muted-foreground">Station</span>
              <span className="font-semibold">{restoreTarget?.stationName}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-border/40">
              <span className="text-muted-foreground">QR Code</span>
              <span className="font-mono text-xs font-semibold">{restoreTarget?.qrCode}</span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-muted-foreground">Deleted by</span>
              <span className="font-semibold">@{restoreTarget?.deletedBy}</span>
            </div>
          </div>
          <div className="flex gap-3">
            <Button variant="outline" onClick={() => setRestoreTarget(null)} className="flex-1 h-11 rounded-2xl">
              Cancel
            </Button>
            <Button
              onClick={handleRestore}
              disabled={restoring}
              className="flex-1 h-11 rounded-2xl bg-primary hover:bg-primary/90 text-white font-bold"
            >
              {restoring ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <RotateCcw className="w-4 h-4 mr-2" />}
              Restore Customer
            </Button>
          </div>
        </div>
      </Modal>

      {/* ── Station password reset modal ─────────────────────────────── */}
      <Modal open={!!stationPwTarget} onClose={() => setStationPwTarget(null)} title={`Reset Password — ${stationPwTarget?.name}`}>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            The new password will be stored as a bcrypt hash. Station staff will need to re-login on their device after this change.
          </p>
          <div className="space-y-1.5">
            <Label className="text-sm font-semibold">New Password *</Label>
            <Input type="password" value={newStationPw} onChange={(e) => setNewStationPw(e.target.value)} placeholder="Minimum 6 characters" className="h-11 rounded-2xl neumorphic-inset border-none bg-background px-4" />
          </div>
          <div className="flex gap-3">
            <Button variant="outline" onClick={() => setStationPwTarget(null)} className="flex-1 h-11 rounded-2xl">Cancel</Button>
            <Button onClick={handleStationPasswordReset} disabled={saving || newStationPw.length < 6} className="flex-1 h-11 rounded-2xl bg-primary text-primary-foreground font-bold">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Reset Password"}
            </Button>
          </div>
        </div>
      </Modal>
    </Layout>
  );
}
