import { useState, useEffect } from "react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Smartphone, LogOut, RefreshCw, Settings } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useLocation } from "wouter";
import { useListStations } from "@workspace/api-client-react";

interface Device {
  id: number;
  stationId: number;
  stationName: string;
  deviceId: string;
  brandModel: string | null;
  lastActive: string;
  isActive: boolean;
}

interface StationSetting {
  id: number;
  stationId: number;
  stationName: string;
  maxDevices: number;
  activeDeviceCount: number;
}

export default function DevicesPage() {
  const { isAuthenticated, isMaster, allowedStations: allowedStationIds } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const { data: allStations } = useListStations({});
  // Sub-accounts only see their assigned stations
  const stations = allStations && !isMaster && allowedStationIds.length > 0
    ? allStations.filter(s => allowedStationIds.includes(s.id))
    : allStations;
  const [selectedStation, setSelectedStation] = useState<string>("");
  const [devices, setDevices] = useState<Device[]>([]);
  const [settings, setSettings] = useState<StationSetting[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [limitEdits, setLimitEdits] = useState<Record<number, number>>({});

  useEffect(() => {
    if (!isAuthenticated) { setLocation("/login"); return; }
    fetchAll();
  }, [isAuthenticated]);

  useEffect(() => {
    fetchDevices();
  }, [selectedStation]);

  async function fetchAll() {
    await Promise.all([fetchDevices(), fetchSettings()]);
  }

  async function fetchDevices() {
    setLoading(true);
    try {
      const url = selectedStation ? `/api/admin/devices?stationId=${selectedStation}` : "/api/admin/devices";
      const r = await fetch(url);
      setDevices(await r.json());
    } catch {
      toast({ title: "Error loading devices", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  async function fetchSettings() {
    try {
      const r = await fetch("/api/admin/station-settings");
      const data: StationSetting[] = await r.json();
      setSettings(data);
      const edits: Record<number, number> = {};
      for (const s of data) edits[s.stationId] = s.maxDevices;
      setLimitEdits(edits);
    } catch {}
  }

  async function forceLogout(stationId: number, deviceId?: string) {
    const pw = prompt("Enter HQ Admin Password:");
    if (!pw) return;
    setSaving(true);
    try {
      const body: Record<string, unknown> = { password: pw, stationId };
      if (deviceId) body.deviceId = deviceId;
      const r = await fetch("/api/admin/devices/force-logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      toast({ title: `Logged out ${d.loggedOut} device(s)` });
      fetchDevices();
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function saveDeviceLimit(stationId: number) {
    const pw = prompt("Enter HQ Admin Password:");
    if (!pw) return;
    setSaving(true);
    try {
      const r = await fetch(`/api/admin/stations/${stationId}/device-settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: pw, maxDevices: limitEdits[stationId] }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      toast({ title: "Device limit updated" });
      fetchSettings();
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  function formatTime(ts: string) {
    return new Date(ts).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });
  }

  const activeDevices = devices.filter((d) => d.isActive);

  return (
    <Layout>
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Station Device Management</h1>
            <p className="text-muted-foreground mt-1">View and control devices logged in at each station</p>
          </div>
          <Button variant="outline" onClick={fetchAll} className="h-10 rounded-2xl">
            <RefreshCw className="w-4 h-4 mr-2" /> Refresh
          </Button>
        </div>

        {/* Station filter */}
        <div className="neumorphic p-5 rounded-3xl">
          <label className="text-sm font-semibold text-foreground block mb-2">Filter by Station</label>
          <select
            value={selectedStation}
            onChange={(e) => setSelectedStation(e.target.value)}
            className="w-full max-w-xs h-11 rounded-2xl neumorphic-inset border-none bg-background px-4 text-sm font-semibold text-foreground"
          >
            <option value="">All Stations</option>
            {stations?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>

        {/* Device list */}
        <div className="neumorphic p-6 rounded-3xl space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <Smartphone className="w-5 h-5 text-primary" />
              Active Devices ({activeDevices.length})
            </h2>
          </div>

          {loading ? (
            <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</div>
          ) : activeDevices.length === 0 ? (
            <p className="text-muted-foreground text-sm">No active devices found.</p>
          ) : (
            <div className="space-y-3">
              {activeDevices.map((device) => (
                <div key={device.id} className="neumorphic-inset rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-foreground text-sm">{device.brandModel ?? "Unknown Device"}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {device.stationName} · Last active: {formatTime(device.lastActive)}
                    </p>
                    <p className="text-xs text-muted-foreground font-mono mt-0.5 truncate max-w-xs">{device.deviceId}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => forceLogout(device.stationId, device.deviceId)}
                    disabled={saving}
                    className="rounded-xl h-9 text-destructive hover:bg-destructive/10 shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5 mr-1" /> Force Logout
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Force logout all per station */}
        {stations && stations.length > 0 && (
          <div className="neumorphic p-6 rounded-3xl space-y-3">
            <h2 className="text-lg font-bold text-foreground">Force Logout All — by Station</h2>
            <div className="space-y-2">
              {stations.map((s) => (
                <div key={s.id} className="neumorphic-inset rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
                  <span className="font-semibold text-foreground text-sm">{s.name}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => forceLogout(s.id)}
                    disabled={saving}
                    className="rounded-xl h-9 text-destructive hover:bg-destructive/10"
                  >
                    <LogOut className="w-3.5 h-3.5 mr-1" /> Logout All
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Device limit settings */}
        <div className="neumorphic p-6 rounded-3xl space-y-4">
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Settings className="w-5 h-5 text-primary" /> Device Limit per Station
          </h2>
          <p className="text-sm text-muted-foreground">Set how many devices can be logged in simultaneously per station (1–10)</p>
          {settings.length === 0 ? (
            <p className="text-muted-foreground text-sm">No stations found.</p>
          ) : (
            <div className="space-y-3">
              {settings.map((s) => (
                <div key={s.stationId} className="neumorphic-inset rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-foreground text-sm">{s.stationName}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{s.activeDeviceCount} / {s.maxDevices} devices active</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={limitEdits[s.stationId] ?? s.maxDevices}
                      onChange={(e) => setLimitEdits((prev) => ({ ...prev, [s.stationId]: parseInt(e.target.value) || 3 }))}
                      className="w-16 h-9 rounded-xl neumorphic-inset border-none bg-background px-3 text-sm font-bold text-center"
                    />
                    <Button
                      size="sm"
                      onClick={() => saveDeviceLimit(s.stationId)}
                      disabled={saving}
                      className="h-9 rounded-xl bg-primary text-primary-foreground font-bold"
                    >
                      Save
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
