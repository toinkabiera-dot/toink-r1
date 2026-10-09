//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useEffect, useRef } from "react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Gift, Plus, Pencil, Trash2, X, Eye, EyeOff } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useLocation } from "wouter";

interface Reward {
  id: number;
  name: string;
  imageUrl: string | null;
  pointsRequired: number;
  description: string | null;
  isActive: boolean;
  createdAt: string;
}

const ADMIN_PASSWORD_KEY = "r1_admin_pw_cache";

function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md neumorphic rounded-3xl p-6 bg-background max-h-[90vh] overflow-y-auto">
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

export default function RewardsPage() {
  const { isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const [rewards, setRewards] = useState<Reward[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Reward | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Reward | null>(null);
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({ name: "", pointsRequired: "", description: "", imageUrl: "", isActive: true });

  useEffect(() => {
    if (!isAuthenticated) { setLocation("/login"); return; }
    fetchRewards();
  }, [isAuthenticated]);

  async function fetchRewards() {
    setLoading(true);
    try {
      const r = await fetch("/api/rewards");
      setRewards(await r.json());
    } catch {
      toast({ title: "Error loading rewards", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  function openAdd() {
    setEditing(null);
    setForm({ name: "", pointsRequired: "", description: "", imageUrl: "", isActive: true });
    setPassword("");
    setModalOpen(true);
  }

  function openEdit(r: Reward) {
    setEditing(r);
    setForm({ name: r.name, pointsRequired: String(r.pointsRequired), description: r.description ?? "", imageUrl: r.imageUrl ?? "", isActive: r.isActive });
    setPassword("");
    setModalOpen(true);
  }

  function handleImageFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setForm((f) => ({ ...f, imageUrl: ev.target?.result as string }));
    reader.readAsDataURL(file);
  }

  async function handleSave() {
    if (!password) { toast({ title: "Password required", variant: "destructive" }); return; }
    if (!form.name || !form.pointsRequired) { toast({ title: "Name and points required", variant: "destructive" }); return; }
    setSaving(true);
    try {
      const body = {
        password,
        name: form.name,
        imageUrl: form.imageUrl || null,
        pointsRequired: parseFloat(form.pointsRequired),
        description: form.description || null,
        isActive: form.isActive,
      };
      const url = editing ? `/api/rewards/${editing.id}` : "/api/rewards";
      const method = editing ? "PUT" : "POST";
      const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!r.ok) { const d = await r.json(); throw new Error(d.error); }
      toast({ title: editing ? "Reward updated" : "Reward added" });
      setModalOpen(false);
      fetchRewards();
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    if (!password) { toast({ title: "Password required", variant: "destructive" }); return; }
    setSaving(true);
    try {
      const r = await fetch(`/api/rewards/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!r.ok) { const d = await r.json(); throw new Error(d.error); }
      toast({ title: "Reward deleted" });
      setDeleteTarget(null);
      setPassword("");
      fetchRewards();
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(reward: Reward, pw: string) {
    try {
      const r = await fetch(`/api/rewards/${reward.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: pw, isActive: !reward.isActive }),
      });
      if (!r.ok) { const d = await r.json(); throw new Error(d.error); }
      fetchRewards();
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    }
  }

  return (
    <Layout>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-bold text-foreground text-[24px]">Rewards Management</h1>
            <p className="text-muted-foreground mt-1 text-[12px]">Add, edit, and manage loyalty rewards visible to customers</p>
          </div>
          <Button
            onClick={openAdd}
            data-testid="button-add-reward"
            aria-label="Add reward"
            title="Add Reward"
            className="h-11 w-11 shrink-0 self-end rounded-2xl bg-primary p-0 font-bold sm:w-auto sm:self-auto sm:px-4"
          >
            <Plus className="h-4 w-4 sm:mr-2" />
            <span className="hidden sm:inline">Add Reward</span>
          </Button>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin" /> Loading rewards…</div>
        ) : rewards.length === 0 ? (
          <div className="neumorphic p-10 rounded-3xl text-center text-muted-foreground">
            <Gift className="w-10 h-10 mx-auto mb-3 opacity-40" />
            <p className="font-semibold">No rewards yet</p>
            <p className="text-sm mt-1">Click "Add Reward" to create the first one</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {rewards.map((reward) => (
              <div key={reward.id} className={`neumorphic p-5 rounded-3xl flex flex-col gap-3 ${!reward.isActive ? "opacity-50" : ""}`}>
                {reward.imageUrl && (
                  <img
                    src={reward.imageUrl}
                    alt={reward.name}
                    data-testid={`img-reward-${reward.id}`}
                    className="block w-full h-auto max-h-60 object-contain rounded-2xl"
                  />
                )}
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-foreground text-base">{reward.name}</h3>
                    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${reward.isActive ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-500"}`}>
                      {reward.isActive ? "Active" : "Inactive"}
                    </span>
                  </div>
                  <p className="text-primary font-bold text-lg mt-0.5">{reward.pointsRequired.toLocaleString()} pts</p>
                  {reward.description && <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{reward.description}</p>}
                </div>
                <div className="flex gap-2 pt-1">
                  <Button size="sm" variant="outline" onClick={() => openEdit(reward)} className="rounded-xl h-9 flex-1">
                    <Pencil className="w-3.5 h-3.5 mr-1" /> Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const pw = prompt("Enter HQ Admin Password to toggle status:");
                      if (pw) toggleActive(reward, pw);
                    }}
                    className="rounded-xl h-9 px-3"
                  >
                    {reward.isActive ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => { setDeleteTarget(reward); setPassword(""); }}
                    className="rounded-xl h-9 px-3 text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {/* Add/Edit Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? "Edit Reward" : "Add New Reward"}>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-sm font-semibold">Reward Name *</Label>
            <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Free Coffee" className="h-11 rounded-2xl neumorphic-inset border-none bg-background px-4" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-sm font-semibold">Points Required *</Label>
            <Input type="number" value={form.pointsRequired} onChange={(e) => setForm((f) => ({ ...f, pointsRequired: e.target.value }))} placeholder="e.g. 500" className="h-11 rounded-2xl neumorphic-inset border-none bg-background px-4" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-sm font-semibold">Description</Label>
            <textarea value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="Short description..." rows={3} className="w-full rounded-2xl neumorphic-inset border-none bg-background px-4 py-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-sm font-semibold">Image (upload or URL)</Label>
            <input ref={fileRef} type="file" accept="image/*" onChange={handleImageFile} className="hidden" />
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => fileRef.current?.click()} className="h-10 rounded-xl text-sm flex-1">Upload Image</Button>
              <Input value={form.imageUrl} onChange={(e) => setForm((f) => ({ ...f, imageUrl: e.target.value }))} placeholder="or paste URL" className="h-10 rounded-xl neumorphic-inset border-none bg-background px-3 text-sm flex-1" />
            </div>
            {form.imageUrl && <img src={form.imageUrl} alt="Preview" className="w-full h-28 object-cover rounded-2xl mt-1" />}
          </div>
          <div className="space-y-1.5">
            <Label className="text-sm font-semibold">Admin / Sub-Account Password *</Label>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Required" className="h-11 rounded-2xl neumorphic-inset border-none bg-background px-4" />
          </div>
          <Button onClick={handleSave} disabled={saving} className="w-full h-11 rounded-2xl bg-primary text-primary-foreground font-bold">
            {saving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
            {editing ? "Save Changes" : "Add Reward"}
          </Button>
        </div>
      </Modal>
      {/* Delete Confirm Modal */}
      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Delete Reward">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Delete <strong>{deleteTarget?.name}</strong>? This cannot be undone.</p>
          <div className="space-y-1.5">
            <Label className="text-sm font-semibold">Admin / Sub-Account Password</Label>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Required" className="h-11 rounded-2xl neumorphic-inset border-none bg-background px-4" />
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
