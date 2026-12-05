//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useEffect } from "react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  Loader2, Smartphone, LogOut, RefreshCw, Settings,
  ShieldCheck, ShieldOff, Clock, Wifi, WifiOff,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useLocation } from "wouter";
import { useListStations } from "@workspace/api-client-react";

const ONLINE_WINDOW_MS = 5 * 60 * 1000;

function isOnline(lastActive: string, now: number) {
  const age = now - new Date(lastActive).getTime();
  return Number.isFinite(age) && age >= 0 && age <= ONLINE_WINDOW_MS;
}

interface Device {
  id: number;
  stationId: number;
  stationName: string;
  deviceId: string;
  brandModel: string | null;
  lastActive: string;
  isActive: boolean;
  /** Whether this device has a valid (non-revoked, non-expired) refresh-token session */
  hasActiveSession: boolean;
  /** ISO timestamp of the last token refresh, or null if no session */
  sessionLastUsed: string | null;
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
  const stations =
    allStations && !isMaster && allowedStationIds.length > 0
      ? allStations.filter((s) => allowedStationIds.includes(s.id))
      : allStations;

  const [selectedStation, setSelectedStation] = useState<string>("");
  const [devices, setDevices] = useState<Device[]>([]);
  const [settings, setSettings] = useState<StationSetting[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [limitEdits, setLimitEdits] = useState<Record<number, number>>({});
  const [clock, setClock] = useState(Date.now());

  useEffect(() => {
    if (!isAuthenticated) { setLocation("/login"); return; }
    fetchAll();
  }, [isAuthenticated]);

  useEffect(() => {
    void fetchDevices();
    const interval = window.setInterval(() => void fetchDevices(true), 60_000);
    return () => window.clearInterval(interval);
  }, [selectedStation]);

  useEffect(() => {
    const interval = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  async function fetchAll() {
    await Promise.all([fetchDevices(), fetchSettings()]);
  }

  async function fetchDevices(quiet = false) {
    if (!quiet) setLoading(true);
    try {
      const url = selectedStation
        ? `/api/admin/devices?stationId=${selectedStation}`
        : "/api/admin/devices";
      const r = await fetch(url);
      setDevices(await r.json());
    } catch {
      if (!quiet) toast({ title: "Error loading devices", variant: "destructive" });
    } finally {
      if (!quiet) setLoading(false);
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
    const pw = prompt("Enter Admin / Sub-Account Password:");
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
      toast({
        title: `Logged out ${d.loggedOut} device(s)`,
        description: "Session token revoked — device will be redirected to login on next app open.",
      });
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

  function timeAgo(ts: string) {
    const diff = Date.now() - new Date(ts).getTime();
    const m = Math.floor(diff / 60000);
    if (m < 1) return "just now";
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    return `${Math.floor(h / 24)}d ago`;
  }

  const activeDevices = devices.filter((d) => d.isActive);
  const onlineDevices = activeDevices.filter((d) => isOnline(d.lastActive, clock));

  return (
    <Layout>
      <div className="flex flex-col gap-6">
        {/* ── Header ── */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Device & Session Manager</h1>
            <p className="text-muted-foreground mt-1">
              View active devices and their login sessions — force-logout immediately revokes access
            </p>
          </div>
          <Button variant="outline" onClick={fetchAll} className="h-10 rounded-2xl">
            <RefreshCw className="w-4 h-4 mr-2" /> Refresh
          </Button>
        </div>

        {/* ── Session legend ── */}
        <div className="neumorphic p-4 rounded-3xl flex flex-wrap gap-4 text-sm">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-green-500" />
            <span className="text-foreground font-semibold">Active session</span>
            <span className="text-muted-foreground">— refresh token is valid; force-logout kicks immediately</span>
          </div>
          <div className="flex items-center gap-2">
            <ShieldOff className="w-4 h-4 text-muted-foreground" />
            <span className="text-foreground font-semibold">No session</span>
            <span className="text-muted-foreground">— device logged in via old token or already logged out</span>
          </div>
        </div>

        {/* ── Station filter ── */}
        <div className="neumorphic p-5 rounded-3xl">
          <label className="text-sm font-semibold text-foreground block mb-2">Filter by Station</label>
          <select
            value={selectedStation}
            onChange={(e) => setSelectedStation(e.target.value)}
            className="w-full max-w-xs h-11 rounded-2xl neumorphic-inset border-none bg-background px-4 text-sm font-semibold text-foreground"
          >
            <option value="">All Stations</option>
            {stations?.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>

        {/* ── Device list ── */}
        <div className="neumorphic p-6 rounded-3xl space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-primary" />
                Devices ({activeDevices.length})
              </h2>
              <p className="text-xs text-muted-foreground mt-1">
                {onlineDevices.length} online now · Online means a ping within 5 minutes; sessions may remain active while offline.
              </p>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading…
            </div>
          ) : activeDevices.length === 0 ? (
            <p className="text-muted-foreground text-sm">No active devices found.</p>
          ) : (
            <div className="space-y-3">
              {activeDevices.map((device) => (
                <div
                  key={device.id}
                  className="neumorphic-inset rounded-2xl px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    {/* Session status icon */}
                    <div className={`mt-0.5 w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      device.hasActiveSession ? "bg-green-100" : "bg-muted"
                    }`}>
                      {device.hasActiveSession
                        ? <ShieldCheck className="w-4 h-4 text-green-600" />
                        : <ShieldOff className="w-4 h-4 text-muted-foreground" />
                      }
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-foreground text-sm">
                          {device.brandModel ?? "Unknown Device"}
                        </p>
                        {isOnline(device.lastActive, clock) ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-700 inline-flex items-center gap-1">
                            <Wifi className="w-3 h-3" /> ONLINE
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-muted text-muted-foreground inline-flex items-center gap-1">
                            <WifiOff className="w-3 h-3" /> OFFLINE
                          </span>
                        )}
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          device.hasActiveSession
                            ? "bg-green-100 text-green-700"
                            : "bg-muted text-muted-foreground"
                        }`}>
                          {device.hasActiveSession ? "SESSION ACTIVE" : "NO SESSION"}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {device.stationName} · Last ping: {formatTime(device.lastActive)}
                      </p>
                      {device.hasActiveSession && device.sessionLastUsed && (
                        <p className="text-xs text-green-600 mt-0.5 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          Session refreshed {timeAgo(device.sessionLastUsed)}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground font-mono mt-0.5 truncate max-w-xs">
                        {device.deviceId}
                      </p>
                    </div>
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

        {/* ── Force logout all per station ── */}
        {stations && stations.length > 0 && (
          <div className="neumorphic p-6 rounded-3xl space-y-3">
            <div>
              <h2 className="text-lg font-bold text-foreground">Force Logout All — by Station</h2>
              <p className="text-sm text-muted-foreground mt-0.5">
                Revokes all sessions for a station. Every device will be kicked to the login screen on next app open.
              </p>
            </div>
            <div className="space-y-2">
              {stations.map((s) => (
                <div
                  key={s.id}
                  className="neumorphic-inset rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div>
                    <span className="font-semibold text-foreground text-sm">{s.name}</span>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {devices.filter(d => d.stationId === s.id && d.isActive && d.hasActiveSession).length} active session(s)
                    </p>
                  </div>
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

        {/* ── Device limit settings — master admin only ── */}
        {isMaster && (
          <div className="neumorphic p-6 rounded-3xl space-y-4">
            <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
              <Settings className="w-5 h-5 text-primary" /> Device Limit per Station
            </h2>
            <p className="text-sm text-muted-foreground">
              Set how many devices can be logged in simultaneously per station (1–10)
            </p>
            {settings.length === 0 ? (
              <p className="text-muted-foreground text-sm">No stations found.</p>
            ) : (
              <div className="space-y-3">
                {settings.map((s) => (
                  <div
                    key={s.stationId}
                    className="neumorphic-inset rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-semibold text-foreground text-sm">{s.stationName}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {s.activeDeviceCount} / {s.maxDevices} devices active
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={limitEdits[s.stationId] ?? s.maxDevices}
                        onChange={(e) =>
                          setLimitEdits((prev) => ({
                            ...prev,
                            [s.stationId]: parseInt(e.target.value) || 3,
                          }))
                        }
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
        )}
      </div>
    </Layout>
  );
}
