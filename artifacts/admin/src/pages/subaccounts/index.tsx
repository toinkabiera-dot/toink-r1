import { useState, useEffect } from "react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Loader2, UserCog, Plus, Pencil, Trash2, X, ShieldCheck, LogOut } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useLocation } from "wouter";
import { useListStations } from "@workspace/api-client-react";

interface Subaccount {
  id: number;
  username: string;
  fullName: string;
  permissionsJson: string;
  allowedStations: string;
  isActive: boolean;
  createdAt: string;
}

const PERMISSION_LABELS: Record<string, string> = {
  addStation: "Add Station",
  editStations: "Edit Stations",
  editCustomers: "Edit Customer Records",
  manageStaff: "Add/Manage Staff",
  adjustPointRates: "Adjust Fuel Point Rates",
  manageRewards: "Manage Rewards",
  canLogout: "Log Out",
};

function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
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

export default function SubaccountsPage() {
  const { isAuthenticated, logout } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { data: stations } = useListStations({});

  const [accounts, setAccounts] = useState<Subaccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Subaccount | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Subaccount | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    username: "",
    accountPassword: "",
    fullName: "",
    permissions: {} as Record<string, boolean>,
    allowedStations: [] as number[],
  });
  const [adminPw, setAdminPw] = useState("");

  useEffect(() => {
    if (!isAuthenticated) { setLocation("/login"); return; }
    fetchAccounts();
  }, [isAuthenticated]);

  async function fetchAccounts() {
    setLoading(true);
    try {
      const r = await fetch("/api/admin/subaccounts");
      setAccounts(await r.json());
    } catch {
      toast({ title: "Error loading accounts", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  function openAdd() {
    setEditing(null);
    setForm({ username: "", accountPassword: "", fullName: "", permissions: {}, allowedStations: [] });
    setAdminPw("");
    setModalOpen(true);
  }

  function openEdit(acc: Subaccount) {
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
    if (!adminPw) { toast({ title: "Admin password required", variant: "destructive" }); return; }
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
    if (!deleteTarget || !adminPw) { toast({ title: "Admin password required", variant: "destructive" }); return; }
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

  function parseAllowedStations(acc: Subaccount): number[] {
    try { return JSON.parse(acc.allowedStations); } catch { return []; }
  }

  function parsePerms(acc: Subaccount): Record<string, boolean> {
    try { return JSON.parse(acc.permissionsJson); } catch { return {}; }
  }

  return (
    <Layout>
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Sub-Account Permission Control</h1>
            <p className="text-muted-foreground mt-1">Create and manage business owner accounts with scoped station access</p>
          </div>
          <div className="flex gap-2">
            <Button onClick={openAdd} className="h-11 rounded-2xl bg-primary text-primary-foreground font-bold">
              <Plus className="w-4 h-4 mr-2" /> New Account
            </Button>
            <Button onClick={logout} variant="outline" className="h-11 rounded-2xl font-bold">
              <LogOut className="w-4 h-4 mr-2" /> Log Out
            </Button>
          </div>
        </div>

        {/* Master admin note */}
        <div className="neumorphic-inset rounded-2xl px-5 py-4 flex items-center gap-3">
          <ShieldCheck className="w-5 h-5 text-primary shrink-0" />
          <p className="text-sm text-foreground"><strong>Master Admin</strong> always has full unrestricted access to all stations and features.</p>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin" /> Loading accounts…</div>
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
              return (
                <div key={acc.id} className={`neumorphic p-5 rounded-3xl ${!acc.isActive ? "opacity-50" : ""}`}>
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <p className="font-bold text-foreground">{acc.fullName}</p>
                      <p className="text-sm text-muted-foreground">@{acc.username}</p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => openEdit(acc)} className="rounded-xl h-9">
                        <Pencil className="w-3.5 h-3.5 mr-1" /> Edit
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => { setDeleteTarget(acc); setAdminPw(""); }} className="rounded-xl h-9 text-destructive hover:bg-destructive/10">
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                  <div className="mt-3 space-y-1.5">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Stations visible</p>
                    <div className="flex flex-wrap gap-1.5">
                      {stationNames.length === 0 ? (
                        <span className="text-xs text-muted-foreground">None assigned</span>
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
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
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

          {/* Station access */}
          <div className="space-y-2">
            <Label className="text-sm font-semibold">Stations this account can see</Label>
            {!stations || stations.length === 0 ? (
              <p className="text-sm text-muted-foreground">No stations found</p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {stations.map((s) => (
                  <label key={s.id} className="flex items-center gap-3 neumorphic-inset rounded-xl px-3 py-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.allowedStations.includes(s.id)}
                      onChange={() => toggleStation(s.id)}
                      className="w-4 h-4 accent-primary"
                    />
                    <span className="text-sm font-medium text-foreground">{s.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Permissions */}
          <div className="space-y-2">
            <Label className="text-sm font-semibold">Permissions</Label>
            <div className="space-y-1.5">
              {Object.entries(PERMISSION_LABELS).map(([key, label]) => (
                <label key={key} className="flex items-center gap-3 neumorphic-inset rounded-xl px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!form.permissions[key]}
                    onChange={() => togglePerm(key)}
                    className="w-4 h-4 accent-primary"
                  />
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

      {/* Delete Modal */}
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
    </Layout>
  );
}
