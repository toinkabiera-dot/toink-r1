//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useEffect } from "react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Zap, Save } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useLocation } from "wouter";

interface PointRate {
  id: number;
  fuelType: string;
  multiplier: number;
  updatedAt: string;
}

function SectionCard({ icon, title, description, children }: {
  icon: React.ReactNode; title: string; description: string; children: React.ReactNode;
}) {
  return (
    <div className="neumorphic p-6 rounded-3xl space-y-4">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-2xl neumorphic-inset flex items-center justify-center text-primary shrink-0">
          {icon}
        </div>
        <div>
          <h2 className="font-bold text-foreground text-[16px]">{title}</h2>
          <p className="text-sm text-muted-foreground mt-0.5">{description}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

export default function PointRates() {
  const { isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const [rates, setRates] = useState<PointRate[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [password, setPassword] = useState("");
  const [edits, setEdits] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!isAuthenticated) { setLocation("/login"); return; }
    fetchRates();
  }, [isAuthenticated]);

  async function fetchRates() {
    setLoading(true);
    try {
      const r = await fetch("/api/point-rates");
      const data: PointRate[] = await r.json();
      setRates(data);
      const init: Record<string, number> = {};
      for (const rate of data) init[rate.fuelType] = rate.multiplier;
      setEdits(init);
    } catch {
      toast({ title: "Error", description: "Failed to load rates", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    if (!password) { toast({ title: "Password required", variant: "destructive" }); return; }
    setSaving(true);
    try {
      const rateArray = Object.entries(edits).map(([fuelType, multiplier]) => ({ fuelType, multiplier }));
      const r = await fetch("/api/point-rates", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, rates: rateArray }),
      });
      if (!r.ok) { const d = await r.json(); throw new Error(d.error); }
      toast({ title: "Rates updated successfully" });
      setPassword("");
      fetchRates();
    } catch (e: any) {
      toast({ title: "Failed to save", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  const fuelLabels: Record<string, string> = {
    unleaded: "Unleaded Multiplier",
    diesel: "Diesel Multiplier",
    premium: "Premium Multiplier",
  };

  return (
    <Layout>
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="font-bold text-foreground text-[24px]">Point Rate Settings</h1>
          <p className="text-muted-foreground mt-1">Adjust fuel-to-points multipliers — changes sync instantly to all stations and the Customer Web</p>
        </div>

        <SectionCard icon={<Zap className="w-5 h-5" />} title="Fuel Multipliers" description="1 litre × multiplier = points earned">
          {loading ? (
            <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" /> Loading rates…</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {["unleaded", "diesel", "premium"].map((ft) => (
                <div key={ft} className="space-y-1.5">
                  <Label className="text-sm font-semibold text-foreground">{fuelLabels[ft] ?? ft}</Label>
                  <Input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={edits[ft] ?? 1}
                    onChange={(e) => setEdits((prev) => ({ ...prev, [ft]: parseFloat(e.target.value) || 1 }))}
                    className="h-12 rounded-2xl neumorphic-inset border-none bg-background px-4 text-base font-semibold"
                  />
                  <p className="text-xs text-muted-foreground px-1">Current: ×{rates.find((r) => r.fuelType === ft)?.multiplier ?? "–"}</p>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-1.5 max-w-xs">
            <Label className="text-sm font-semibold text-foreground">HQ Admin Password</Label>
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Required to save"
              className="h-11 rounded-2xl neumorphic-inset border-none bg-background px-4 text-sm"
            />
          </div>

          <Button onClick={handleSave} disabled={saving || loading} className="h-11 rounded-2xl bg-primary text-primary-foreground font-bold w-fit">
            {saving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
            Save Rates
          </Button>
        </SectionCard>

        {/* Current rates display */}
        <SectionCard icon={<Zap className="w-5 h-5" />} title="Current Live Rates" description="What customers see right now">
          {loading ? (
            <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {["unleaded", "diesel", "premium"].map((ft) => {
                const rate = rates.find((r) => r.fuelType === ft);
                return (
                  <div key={ft} className="neumorphic-inset rounded-2xl px-4 py-3">
                    <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wide">{ft}</p>
                    <p className="text-2xl font-bold text-primary">×{rate?.multiplier ?? "–"}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">per litre</p>
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>
      </div>
    </Layout>
  );
}
