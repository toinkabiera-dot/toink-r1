//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useRef, useEffect } from "react";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { QRCodeSVG } from "qrcode.react";
import { Layout } from "@/components/layout";
import {
  useListStations,
  getListStationsQueryKey,
  useAdminImportCustomers,
  adminExportCustomers,
} from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { getAdminAccessToken, getAdminToken, useAuth, removeAdminToken } from "@/lib/auth";
import { scopeStations } from "@/lib/station-scope";
import { useLocation } from "wouter";
import {
  UploadCloud,
  Download,
  Info,
  UserCircle,
  X,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  LogOut,
  RefreshCw,
  FileSpreadsheet,
  QrCode,
  Bell,
  Gauge,
  MessageSquare,
  ShieldCheck,
  WifiOff,
} from "lucide-react";

const CHUNK_SIZE = 100;
const ANDROID_APK_MAX_BYTES = 200 * 1024 * 1024;
const ANDROID_APK_CONTENT_TYPE = "application/vnd.android.package-archive";

// ── PH phone normalization ───────────────────────────────────────────────────
// Mirrors the backend normalizePhone — converts to 09XXXXXXXXX format
function normalizePhone(raw: string): string | null {
  let phone = raw.trim().replace(/[\s\-()]/g, "");
  if (phone.startsWith("+63")) phone = "0" + phone.slice(3);
  else if (phone.startsWith("63") && phone.length === 12) phone = "0" + phone.slice(2);
  else if (phone.startsWith("9") && phone.length === 10) phone = "0" + phone;
  if (!/^09\d{9}$/.test(phone)) return null;
  return phone;
}

// ── Types ────────────────────────────────────────────────────────────────────

type PreviewRow = {
  rowNum: number;
  rawPhone: string;
  normalizedPhone: string | null;
  rawName: string;   // empty string → backend will auto-generate Profile X
  points: number | null;
  valid: boolean;
  errorReason?: string;
};

// Rows sent to the API (fullName can be "" → backend auto-generates)
type ImportRow = { fullName: string; phone: string; points: number };

// ── Parse any file into positional rows (A=phone, B=name, C=points) ─────────

function parsePositionalRows(rawRows: string[][]): PreviewRow[] {
  return rawRows
    .filter((cols) => cols.some((c) => c.trim() !== ""))
    .map((cols, idx) => {
      const rowNum = idx + 1;
      const rawPhone = (cols[0] ?? "").trim();
      const rawName  = (cols[1] ?? "").trim();
      const rawPts   = (cols[2] ?? "").trim();

      if (!rawPhone) {
        return { rowNum, rawPhone, normalizedPhone: null, rawName, points: null, valid: false, errorReason: "Missing phone number" };
      }

      const normalizedPhone = normalizePhone(rawPhone);
      if (!normalizedPhone) {
        return { rowNum, rawPhone, normalizedPhone: null, rawName, points: null, valid: false, errorReason: `Invalid PH number: "${rawPhone}"` };
      }

      const points = rawPts === "" ? null : parseFloat(rawPts);
      if (points === null || isNaN(points) || points < 0) {
        return { rowNum, rawPhone, normalizedPhone, rawName, points: null, valid: false, errorReason: `Invalid points: "${rawPts}" (must be ≥ 0)` };
      }

      return { rowNum, rawPhone, normalizedPhone, rawName, points, valid: true };
    });
}

function parseCSVFile(file: File): Promise<PreviewRow[]> {
  return new Promise((resolve, reject) => {
    Papa.parse<string[]>(file, {
      header: false,
      skipEmptyLines: true,
      complete: (result) => resolve(parsePositionalRows(result.data)),
      error: (err) => reject(new Error(`CSV parse error: ${err.message}`)),
    });
  });
}

function parseExcelFile(file: File): Promise<PreviewRow[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target!.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const raw = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, defval: "" }) as string[][];
        resolve(parsePositionalRows(raw));
      } catch (err) {
        reject(new Error(`Excel parse error: ${(err as Error).message}`));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsArrayBuffer(file);
  });
}

// ── UI helpers ───────────────────────────────────────────────────────────────

function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 w-full max-w-2xl neumorphic rounded-3xl p-6 bg-background">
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
    </div>
  );
}

function SectionCard({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="neumorphic p-6 rounded-3xl space-y-4">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-2xl neumorphic-inset flex items-center justify-center text-primary shrink-0">
          {icon}
        </div>
        <div>
          <h2 className="text-lg font-bold text-foreground">{title}</h2>
          <p className="text-sm text-muted-foreground mt-0.5">{description}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

// ── Notification Settings section ────────────────────────────────────────────

interface SmsStatus {
  primaryProvider: string | null;
  primaryConfigured: boolean;
  primarySenderId: string;
  fallbackProvider: string;
  fallbackUrl: string;
  activeProvider: string;
  pinExpireMin: number;
  otpText: string;
}

function NotificationSettingsSection() {
  const [threshold, setThreshold] = useState<string>("");
  const [pushStatus, setPushStatus] = useState<"idle" | "loading" | "enabled" | "denied" | "error">("idle");
  const [tokenCount, setTokenCount] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");
  const [smsStatus, setSmsStatus] = useState<SmsStatus | null>(null);

  useEffect(() => {
    const token = getAdminToken();
    if (!token) return;
    fetch("/api/notifications/settings")
      .then((r) => {
        if (!r.ok) throw new Error(`Notification settings failed (${r.status})`);
        return r.json();
      })
      .then((data: { fuelThreshold: number; tokenCount: number }) => {
        setThreshold(String(data.fuelThreshold));
        setTokenCount(data.tokenCount);
        if (data.tokenCount > 0) setPushStatus("enabled");
      })
      .catch(() => {});

    fetch("/api/admin/sms-status")
      .then((r) => r.json())
      .then((data: SmsStatus) => setSmsStatus(data))
      .catch(() => {});
  }, []);

  const handleEnable = async () => {
    setPushStatus("loading");
    try {
      const { initFCM } = await import("@/lib/fcm");
      const token = await initFCM();
      if (token) {
        setPushStatus("enabled");
        setTokenCount((prev) => (prev ?? 0) + 1);
      } else {
        setPushStatus("denied");
      }
    } catch {
      setPushStatus("error");
    }
  };

  const handleSaveThreshold = async () => {
    const val = parseFloat(threshold);
    if (isNaN(val) || val < 0) { setSaveMsg("Enter a valid number (≥ 0)."); return; }
    setSaving(true);
    try {
      await fetch("/api/notifications/fuel-threshold", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getAdminToken()}`,
        },
        body: JSON.stringify({ threshold: val }),
      }).then((r) => {
        if (!r.ok) throw new Error(`Threshold update failed (${r.status})`);
      });
      setSaveMsg("✓ Threshold saved!");
    } catch {
      setSaveMsg("Failed to save. Try again.");
    } finally {
      setSaving(false);
      setTimeout(() => setSaveMsg(""), 3500);
    }
  };

  return (
    <SectionCard
      icon={<Bell className="w-5 h-5" />}
      title="Push Notifications"
      description="Get instant browser and mobile alerts for key events at your stations."
    >
      {/* Browser push registration */}
      <div className="neumorphic-inset rounded-2xl px-4 py-3 flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-foreground">Browser Push Alerts</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {tokenCount !== null && tokenCount > 0
              ? `${tokenCount} browser${tokenCount > 1 ? "s" : ""} registered`
              : "No browser registered yet"}
          </p>
        </div>
        {pushStatus === "enabled" ? (
          <span className="flex items-center gap-1.5 text-sm font-semibold text-emerald-600 shrink-0">
            <CheckCircle2 className="w-4 h-4" /> Active
          </span>
        ) : (
          <Button
            size="sm"
            onClick={handleEnable}
            disabled={pushStatus === "loading"}
            className="rounded-xl h-9 px-4 font-bold shrink-0"
          >
            {pushStatus === "loading"
              ? <Loader2 className="w-4 h-4 animate-spin" />
              : "Enable Alerts"}
          </Button>
        )}
      </div>

      {pushStatus === "denied" && (
        <p className="text-xs text-destructive font-medium px-1">
          ⚠️ Permission denied — allow notifications in your browser settings, then try again.
        </p>
      )}
      {pushStatus === "error" && (
        <p className="text-xs text-destructive font-medium px-1">
          ⚠️ Setup failed. Check browser notification permission and Firebase configuration.
        </p>
      )}

      {/* Fuel threshold */}
      <div className="space-y-2">
        <Label className="text-sm font-semibold text-foreground flex items-center gap-1.5">
          <Gauge className="w-4 h-4" /> Fuel Low Alert Threshold (litres)
        </Label>
        <div className="flex gap-2">
          <Input
            type="number"
            min="0"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            placeholder="e.g. 500"
            className="h-11 rounded-2xl neumorphic-inset border-none bg-background px-4 text-sm"
          />
          <Button
            onClick={handleSaveThreshold}
            disabled={saving}
            className="h-11 rounded-2xl font-bold px-5 shrink-0"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save"}
          </Button>
        </div>
        {saveMsg && (
          <p className={`text-xs font-semibold px-1 ${saveMsg.startsWith("✓") ? "text-emerald-600" : "text-destructive"}`}>
            {saveMsg}
          </p>
        )}
        <p className="text-xs text-muted-foreground px-1">
          Alert fires when any fuel type's ending level drops below this value.
        </p>
      </div>

      {/* Event triggers guide */}
      <div className="neumorphic-inset rounded-2xl px-4 py-3">
        <p className="text-xs font-semibold text-foreground mb-2">Why am I getting notifications?</p>
        <p className="text-[11px] text-muted-foreground mb-2 leading-relaxed">
          Push alerts fire automatically for these events when Browser Push Alerts is enabled:
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {[
            ["👤", "New customer registered at any station"],
            ["🎁", "Reward points redeemed by a customer"],
            ["⚠️", "Fuel ending level drops below your threshold"],
            ["📱", "A new device logs in to a station for the first time"],
            ["⛽", "A new station is added to the system"],
          ].map(([emoji, label]) => (
            <div key={label} className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <span className="shrink-0">{emoji}</span> {label}
            </div>
          ))}
        </div>
      </div>

      {/* SMS sender status */}
      <div className="neumorphic-inset rounded-2xl px-4 py-3 space-y-2.5">
        <div className="flex items-center gap-1.5 mb-1">
          <MessageSquare className="w-3.5 h-3.5 text-foreground" />
          <p className="text-xs font-semibold text-foreground">SMS OTP Sender Status</p>
        </div>
        {smsStatus == null ? (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 className="w-3 h-3 animate-spin" /> Loading…
          </div>
        ) : (
          <>
            {/* Primary provider */}
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-foreground">Primary — UniSMS</p>
                <p className="text-[11px] text-muted-foreground">unismsapi.com · Sender: {smsStatus.primarySenderId}</p>
              </div>
              {smsStatus.primaryConfigured ? (
                <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-600 shrink-0">
                  <ShieldCheck className="w-3.5 h-3.5" /> Configured
                </span>
              ) : (
                <span className="flex items-center gap-1 text-[11px] font-bold text-amber-600 shrink-0">
                  <AlertTriangle className="w-3.5 h-3.5" /> Key missing
                </span>
              )}
            </div>

            {/* Fallback */}
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-foreground">Fallback — Termux Bridge</p>
                <p className="text-[11px] text-muted-foreground">Auto-activates if UniSMS fails or times out</p>
              </div>
              <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-600 shrink-0">
                <ShieldCheck className="w-3.5 h-3.5" /> Ready
              </span>
            </div>

            {/* Active route */}
            <div className="border-t border-border/40 pt-2 flex items-start gap-1.5">
              {smsStatus.primaryConfigured
                ? <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                : <WifiOff className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />}
              <div>
                <p className="text-[11px] font-semibold text-foreground">{smsStatus.activeProvider}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  OTP expires in {smsStatus.pinExpireMin} min · Message: "{smsStatus.otpText}"
                </p>
              </div>
            </div>
          </>
        )}
      </div>
    </SectionCard>
  );
}

function AndroidAppDownloadSection() {
  const { isMaster } = useAuth();
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [release, setRelease] = useState<{ version: string | null; uploadedAt: string | null } | null>(null);
  const [releaseError, setReleaseError] = useState("");
  const [version, setVersion] = useState("");
  const [selectedApk, setSelectedApk] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState("");
  const apkInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const token = await getAdminAccessToken();
        if (!token) throw new Error("Your admin session has expired. Sign in again.");
        const response = await fetch("/api/admin/app-downloads/android-apk/release", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) throw new Error("Release details are unavailable.");
        const details = await response.json() as { version: string | null; uploadedAt: string | null };
        if (!cancelled) setRelease(details);
      } catch (error) {
        if (!cancelled) {
          setReleaseError(error instanceof Error ? error.message : "Release details are unavailable.");
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const handleDownload = async () => {
    setDownloading(true);
    setDownloadError("");
    try {
      const token = getAdminToken();
      if (!token) throw new Error("Your admin session has expired. Sign in again.");

      const response = await fetch("/api/admin/app-downloads/android-apk", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        throw new Error(response.status === 401 || response.status === 403
          ? "Admin access is required to download this file."
          : "The Android app download is unavailable. Try again later.");
      }

      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = "R1-Loyalty-Admin.apk";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : "Download failed. Try again.");
    } finally {
      setDownloading(false);
    }
  };

  const handleApkUpload = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setUploadMessage("");
    if (!selectedApk) {
      setUploadMessage("Choose an APK file before uploading.");
      return;
    }
    if (!selectedApk.name.toLowerCase().endsWith(".apk") ||
      (selectedApk.type && selectedApk.type !== ANDROID_APK_CONTENT_TYPE)) {
      setUploadMessage("Choose a valid .apk installer file.");
      return;
    }
    if (selectedApk.size <= 0 || selectedApk.size > ANDROID_APK_MAX_BYTES) {
      setUploadMessage("APK files must be larger than 0 bytes and 200 MB or smaller.");
      return;
    }
    if (!version.trim() || version.trim().length > 64) {
      setUploadMessage("Enter a version label up to 64 characters.");
      return;
    }

    setUploading(true);
    try {
      const token = await getAdminAccessToken();
      if (!token) throw new Error("Your admin session has expired. Sign in again.");
      const authHeaders = { Authorization: `Bearer ${token}` };
      const ticketResponse = await fetch("/api/admin/app-downloads/android-apk/upload-ticket", {
        method: "POST",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({
          name: selectedApk.name,
          size: selectedApk.size,
          contentType: ANDROID_APK_CONTENT_TYPE,
          version: version.trim(),
        }),
      });
      if (!ticketResponse.ok) {
        const body = await ticketResponse.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error ?? "Could not prepare the APK upload.");
      }
      const ticket = await ticketResponse.json() as { mediaKey?: string; uploadUrl?: string };
      if (!ticket.mediaKey || !ticket.uploadUrl) {
        throw new Error("Storage returned an invalid upload link. Try again.");
      }

      const putResponse = await fetch(ticket.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": ANDROID_APK_CONTENT_TYPE },
        body: selectedApk,
      });
      if (!putResponse.ok) {
        throw new Error(`Storage rejected the upload (${putResponse.status}). The current APK is unchanged.`);
      }

      const activateResponse = await fetch("/api/admin/app-downloads/android-apk/activate", {
        method: "POST",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ mediaKey: ticket.mediaKey, version: version.trim() }),
      });
      if (!activateResponse.ok) {
        const body = await activateResponse.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error ?? "The new APK could not be activated. The current APK is unchanged.");
      }
      const activated = await activateResponse.json() as { version: string; uploadedAt: string };
      setRelease(activated);
      setUploadMessage(`Version ${activated.version} is now active.`);
      setSelectedApk(null);
      setVersion("");
      if (apkInputRef.current) apkInputRef.current.value = "";
    } catch (error) {
      setUploadMessage(error instanceof Error ? error.message : "The APK upload failed. The current APK is unchanged.");
    } finally {
      setUploading(false);
    }
  };

  const releaseDate = release?.uploadedAt && Number.isFinite(Date.parse(release.uploadedAt))
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(release.uploadedAt))
    : "Date unavailable";

  return (
    <SectionCard
      icon={<Download className="w-5 h-5" />}
      title="Android App Download"
      description="Download the R1 Loyalty Android app package. Admin sign-in is required."
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl neumorphic-inset px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-foreground">R1 Loyalty for Android</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            APK installer · Android may ask you to confirm installation from this source.
          </p>
          {release && (
            <p data-testid="text-android-apk-release" className="text-xs text-muted-foreground mt-1">
              Version: {release.version ?? "Existing release"} · Uploaded: {releaseDate}
            </p>
          )}
          {releaseError && <p role="status" className="text-xs text-muted-foreground mt-1">{releaseError}</p>}
        </div>
        <Button
          onClick={handleDownload}
          disabled={downloading}
          className="rounded-xl h-10 px-4 font-bold shrink-0"
        >
          {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Download className="w-4 h-4 mr-2" /> Download APK</>}
        </Button>
      </div>
      {downloadError && <p role="alert" className="text-xs font-medium text-destructive px-1">{downloadError}</p>}
      {isMaster && (
        <form onSubmit={handleApkUpload} className="space-y-3 rounded-2xl neumorphic-inset p-4">
          <div>
            <p className="text-sm font-semibold text-foreground">Replace Android installer</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Only a verified APK is activated. If the upload or verification fails, the current download stays available.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="android-apk-version">Version label</Label>
              <Input
                id="android-apk-version"
                data-testid="input-android-apk-version"
                value={version}
                onChange={(event) => setVersion(event.target.value)}
                placeholder="e.g. 1.2.3"
                maxLength={64}
                disabled={uploading}
                className="h-10 rounded-xl neumorphic-inset border-none bg-background"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="android-apk-file">APK file (200 MB max)</Label>
              <Input
                ref={apkInputRef}
                id="android-apk-file"
                data-testid="input-android-apk-file"
                type="file"
                accept=".apk,application/vnd.android.package-archive"
                disabled={uploading}
                onChange={(event) => setSelectedApk(event.target.files?.[0] ?? null)}
                className="h-10 rounded-xl neumorphic-inset border-none bg-background text-xs"
              />
            </div>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <Button type="submit" disabled={uploading} className="rounded-xl h-10 px-4 font-bold">
              {uploading
                ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Uploading and verifying…</>
                : <><UploadCloud className="w-4 h-4 mr-2" /> Upload and activate</>}
            </Button>
            {uploadMessage && (
              <p
                data-testid="status-android-apk-upload"
                role="status"
                className={`text-xs font-medium ${uploadMessage.includes("now active") ? "text-emerald-600" : "text-destructive"}`}
              >
                {uploadMessage}
              </p>
            )}
          </div>
        </form>
      )}
    </SectionCard>
  );
}

function PosAndroidApkReleaseSection() {
  const { isMaster } = useAuth();
  const [release, setRelease] = useState<{ version: string; uploadedAt: string | null } | null>(null);
  const [version, setVersion] = useState("");
  const [apk, setApk] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const token = await getAdminAccessToken();
        if (!token) return;
        const response = await fetch("/api/admin/app-downloads/mobile-apk/release", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) return;
        const details = await response.json() as { version: string; uploadedAt: string | null };
        if (!cancelled) setRelease(details);
      } catch {}
    })();
    return () => { cancelled = true; };
  }, []);

  async function activatePosApk(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (!apk || !apk.name.toLowerCase().endsWith(".apk") || apk.size <= 0 || apk.size > ANDROID_APK_MAX_BYTES) {
      setMessage("Choose an APK file up to 200 MB.");
      return;
    }
    if (!version.trim() || version.trim().length > 64) {
      setMessage("Enter the version label that is in the APK.");
      return;
    }
    setBusy(true);
    try {
      const token = await getAdminAccessToken();
      if (!token) throw new Error("Sign in again before uploading.");
      const headers = { Authorization: `Bearer ${token}` };
      const ticketResponse = await fetch("/api/admin/app-downloads/mobile-apk/upload-ticket", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ name: apk.name, size: apk.size, contentType: ANDROID_APK_CONTENT_TYPE, version: version.trim() }),
      });
      const ticket = await ticketResponse.json() as { mediaKey?: string; uploadUrl?: string; error?: string };
      if (!ticketResponse.ok || !ticket.mediaKey || !ticket.uploadUrl) {
        throw new Error(ticket.error ?? "Could not prepare the POS APK upload.");
      }
      const uploadResponse = await fetch(ticket.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": ANDROID_APK_CONTENT_TYPE },
        body: apk,
      });
      if (!uploadResponse.ok) throw new Error("The APK upload failed; the active version is unchanged.");
      const activateResponse = await fetch("/api/admin/app-downloads/mobile-apk/activate", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ mediaKey: ticket.mediaKey, version: version.trim() }),
      });
      const activated = await activateResponse.json() as { version?: string; uploadedAt?: string; error?: string };
      if (!activateResponse.ok || !activated.version) {
        throw new Error(activated.error ?? "The POS APK could not be activated.");
      }
      setRelease({ version: activated.version, uploadedAt: activated.uploadedAt ?? null });
      setMessage(`POS version ${activated.version} is now active.`);
      setVersion("");
      setApk(null);
      if (inputRef.current) inputRef.current.value = "";
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The POS APK could not be activated.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard
      icon={<Download className="w-5 h-5" />}
      title="POS Android App Updates"
      description="Set the APK version offered to signed-in station users in Mobile Web."
    >
      <p className="text-sm text-muted-foreground">
        Active POS version: <span className="font-semibold text-foreground">{release?.version ?? "Loading…"}</span>
      </p>
      {isMaster && (
        <form onSubmit={activatePosApk} className="space-y-3 rounded-2xl neumorphic-inset p-4">
          <p className="text-sm font-semibold text-foreground">Publish a newer POS APK</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pos-apk-version">Version label</Label>
              <Input id="pos-apk-version" value={version} onChange={(event) => setVersion(event.target.value)} placeholder="e.g. 1.0.1" maxLength={64} disabled={busy} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pos-apk-file">POS APK file (200 MB max)</Label>
              <Input ref={inputRef} id="pos-apk-file" type="file" accept=".apk,application/vnd.android.package-archive" disabled={busy} onChange={(event) => setApk(event.target.files?.[0] ?? null)} />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={busy || !isMaster} className="rounded-xl h-10 px-4 font-bold">
              {busy ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Publishing…</> : <><UploadCloud className="w-4 h-4 mr-2" /> Publish POS update</>}
            </Button>
            {message && <p role="status" className="text-xs text-muted-foreground">{message}</p>}
          </div>
        </form>
      )}
    </SectionCard>
  );
}

// ── Excel Importer (4-column: A=Phone | B=Name | C=Pts1 | D=Pts2) ───────────

type XlRow = {
  rowNum: number;
  rawPhone: string;
  phone: string | null;
  name: string;
  pts1: number;
  pts2: number;
  total: number;
  valid: boolean;
  error?: string;
};

/** Normalize a Philippine mobile number to +63XXXXXXXXX format */
function normalizeTo63(raw: string): string | null {
  // Defensive: accept any input type and convert to string first
  let s = String(raw ?? "").trim().replace(/[\s\-()]/g, "");
  if (!s) return null;
  if (s.startsWith("+63")) {
    // already country-code prefixed — validate length below
  } else if (s.startsWith("63") && s.length === 12) {
    s = "+" + s;
  } else if (s.startsWith("09") && s.length === 11) {
    s = "+63" + s.slice(1);
  } else if (s.startsWith("9") && s.length === 10) {
    s = "+63" + s;
  }
  // Must match +639XXXXXXXXX (13 chars total)
  return /^\+639\d{9}$/.test(s) ? s : null;
}

/**
 * Read a single cell from a worksheet by row/col index.
 * Prefers the formatted text (.w) so that phone numbers stored as
 * numbers in Excel still come out with their leading zeros preserved.
 * Completely avoids sheet_to_json to prevent "c.trim is not a function"
 * errors caused by formula-error or object-type cells.
 */
function getCellText(ws: ReturnType<typeof XLSX.read>["Sheets"][string], row: number, col: number): string {
  const addr = XLSX.utils.encode_cell({ r: row, c: col });
  const cell = ws[addr];
  if (cell == null) return "";
  // .w = formatted text (preserves leading zeros for numeric cells)
  // .v = raw value (fallback)
  const val = cell.w !== undefined ? cell.w : cell.v;
  return String(val ?? "").trim();
}

function parseXlFile(file: File): Promise<XlRow[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target!.result as ArrayBuffer);
        // cellText:true ensures SheetJS populates .w (formatted string) for
        // every cell type including numbers, so getCellText can always use .w.
        const wb = XLSX.read(data, { type: "array", cellText: true });
        const ws = wb.Sheets[wb.SheetNames[0]];

        // Determine the used range; bail out early if the sheet is empty.
        const ref = ws["!ref"];
        if (!ref) { resolve([]); return; }
        const range = XLSX.utils.decode_range(ref);

        let profileCounter = 0;
        const rows: XlRow[] = [];

        for (let r = range.s.r; r <= range.e.r; r++) {
          const rawPhone = getCellText(ws, r, 0); // Col A
          const rawName  = getCellText(ws, r, 1); // Col B
          const rawPts1  = getCellText(ws, r, 2); // Col C
          const rawPts2  = getCellText(ws, r, 3); // Col D

          // Skip rows that are completely empty across all 4 columns
          if (!rawPhone && !rawName && !rawPts1 && !rawPts2) continue;

          const rowNum = r + 1;

          // Skip rows with no phone (but other data present — e.g. header row)
          if (!rawPhone) continue;

          const phone = normalizeTo63(rawPhone);
          if (!phone) {
            rows.push({ rowNum, rawPhone, phone: null, name: rawName || "—", pts1: 0, pts2: 0, total: 0, valid: false, error: `Invalid PH number: "${rawPhone}"` });
            continue;
          }

          // Col C: first points (blank → 0)
          const pts1Raw = rawPts1.replace(/,/g, ""); // strip thousands separators
          const pts1 = pts1Raw === "" ? 0 : parseFloat(pts1Raw);
          if (!isFinite(pts1) || pts1 < 0) {
            rows.push({ rowNum, rawPhone, phone, name: rawName || "—", pts1: 0, pts2: 0, total: 0, valid: false, error: `Invalid Col C points: "${rawPts1}"` });
            continue;
          }

          // Col D: second points (blank → 0)
          const pts2Raw = rawPts2.replace(/,/g, "");
          const pts2 = pts2Raw === "" ? 0 : parseFloat(pts2Raw);
          if (!isFinite(pts2) || pts2 < 0) {
            rows.push({ rowNum, rawPhone, phone, name: rawName || "—", pts1, pts2: 0, total: 0, valid: false, error: `Invalid Col D points: "${rawPts2}"` });
            continue;
          }

          // Auto-generate name if blank
          profileCounter++;
          const name  = rawName || `Profile ${profileCounter}`;
          const total = Math.round((pts1 + pts2) * 1e10) / 1e10; // avoid floating-point drift

          rows.push({ rowNum, rawPhone, phone, name, pts1, pts2, total, valid: true });
        }

        resolve(rows);
      } catch (err) {
        reject(new Error(`Excel parse error: ${(err as Error).message}`));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsArrayBuffer(file);
  });
}

function ExcelImporterSection() {
  const { data: allStationsXl } = useListStations({
    query: { queryKey: getListStationsQueryKey() },
  });
  const stations = scopeStations(allStationsXl);
  const importMutation = useAdminImportCustomers();

  const xlFileRef = useRef<HTMLInputElement>(null);
  const [xlStation, setXlStation]       = useState("");
  const [xlFileName, setXlFileName]     = useState("");
  const [xlRows, setXlRows]             = useState<XlRow[]>([]);
  const [xlParsing, setXlParsing]       = useState(false);
  const [xlParseErr, setXlParseErr]     = useState("");
  const [xlShowPreview, setXlShowPreview] = useState(false);
  const [xlPassword, setXlPassword]     = useState("");
  const [xlShowPassword, setXlShowPassword] = useState(false);
  const [xlProgress, setXlProgress]     = useState<{ done: number; total: number } | null>(null);
  const [xlResult, setXlResult]         = useState<{ imported: number; updated: number; skipped: number; errors: string[] } | null>(null);

  const xlValid   = xlRows.filter((r) => r.valid);
  const xlInvalid = xlRows.filter((r) => !r.valid);

  const handleXlFile = async (file: File) => {
    setXlFileName(file.name);
    setXlParseErr("");
    setXlResult(null);
    setXlRows([]);
    setXlShowPreview(false);
    setXlParsing(true);
    try {
      const rows = await parseXlFile(file);
      if (rows.length === 0) {
        setXlParseErr("No data rows found — check the file has content in columns A–D.");
      } else {
        setXlRows(rows);
        setXlShowPreview(true);
      }
    } catch (err) {
      setXlParseErr((err as Error).message);
    } finally {
      setXlParsing(false);
    }
  };

  const handleXlSave = async () => {
    setXlParseErr("");
    if (!xlStation)          { setXlParseErr("Select a station first.");         return; }
    if (!xlPassword.trim())  { setXlParseErr("Enter the HQ admin password.");    return; }
    if (xlValid.length === 0) { setXlParseErr("No valid rows to import.");        return; }

    const stationId = parseInt(xlStation, 10);
    const CHUNK = 100;
    const chunks: { fullName: string; phone: string; points: number }[][] = [];
    for (let i = 0; i < xlValid.length; i += CHUNK) {
      chunks.push(
        xlValid.slice(i, i + CHUNK).map((r) => ({
          fullName: r.name,
          phone:    r.phone!,
          points:   r.total,
        })),
      );
    }

    let imported = 0, updated = 0, skipped = 0;
    const errors: string[] = [];
    setXlProgress({ done: 0, total: chunks.length });

    for (let i = 0; i < chunks.length; i++) {
      try {
        const res = await importMutation.mutateAsync({
          data: { stationId, rows: chunks[i], password: xlPassword },
        }) as { imported: number; updated?: number; skipped: number; errors: string[] };
        imported += res.imported;
        updated  += res.updated ?? 0;
        skipped  += res.skipped;
        errors.push(...res.errors);
      } catch (err: unknown) {
        // Extract the real reason from the API response body when available
        let reason = "unknown error";
        try {
          const e = err as Record<string, unknown>;
          // TanStack Query / orval wraps the response — try common shapes
          const body =
            (e?.response as Record<string, unknown>)?.data ??
            (e?.response as Record<string, unknown>) ??
            e?.data ??
            e;
          const bodyAny = body as Record<string, unknown>;
          if (typeof bodyAny?.error === "string") reason = bodyAny.error;
          else if (typeof bodyAny?.message === "string") reason = bodyAny.message;
          else if (typeof (e as { message?: string })?.message === "string")
            reason = (e as { message: string }).message;
        } catch { /* ignore extraction errors */ }
        errors.push(`Batch ${i + 1} failed: ${reason}`);
        skipped += chunks[i].length;
      }
      setXlProgress({ done: i + 1, total: chunks.length });
    }

    setXlResult({ imported, updated, skipped, errors });
    setXlProgress(null);
    setXlRows([]);
    setXlShowPreview(false);
    setXlFileName("");
    setXlPassword("");
    if (xlFileRef.current) xlFileRef.current.value = "";
  };

  const handleXlReset = () => {
    setXlRows([]); setXlShowPreview(false); setXlFileName("");
    setXlParseErr(""); setXlResult(null); setXlPassword("");
    if (xlFileRef.current) xlFileRef.current.value = "";
  };

  return (
    <SectionCard
      icon={<FileSpreadsheet className="w-5 h-5" />}
      title="Excel Import (Auto Total)"
      description="Upload an Excel file with 4 fixed columns — no header row required. Total points = Col C + Col D."
    >
      {/* Instructions */}
      <div className="neumorphic-inset rounded-2xl px-4 py-3 space-y-2">
        <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5 shrink-0" /> How to prepare your Excel file
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-xs text-muted-foreground">
          {[
            ["A", "Philippine mobile number (09xxxxxxxxx or +639xxxxxxxxx)"],
            ["B", "Customer full name — leave blank to auto-generate (Profile 1, 2…)"],
            ["C", "First points amount — leave blank to treat as 0"],
            ["D", "Second points amount — leave blank to treat as 0"],
          ].map(([col, desc]) => (
            <div key={col} className="flex gap-2">
              <span className="font-bold text-primary w-4 shrink-0">{col}</span>
              <span>{desc}</span>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground pt-1">
          • <strong>Total points</strong> is always calculated as Col C + Col D, even if D is empty.<br />
          • Rows with no phone number are skipped automatically.<br />
          • No header row needed — the importer always reads by fixed column position.
        </p>
      </div>

      {/* Station + file picker */}
      {!xlShowPreview && (
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="space-y-1.5 flex-1">
            <Label className="text-sm font-semibold text-foreground">Assign to Station</Label>
            <select
              value={xlStation}
              onChange={(e) => setXlStation(e.target.value)}
              className="w-full h-12 rounded-2xl neumorphic-inset border-none bg-background px-4 text-sm font-semibold text-foreground"
            >
              <option value="">Select a station…</option>
              {stations?.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5 flex-1">
            <Label className="text-sm font-semibold text-foreground">Excel File (.xlsx / .xls)</Label>
            <input
              ref={xlFileRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={(e) => e.target.files?.[0] && handleXlFile(e.target.files[0])}
              className="w-full h-12 rounded-2xl neumorphic-inset border-none bg-background px-3 text-sm file:mr-3 file:h-8 file:px-3 file:rounded-xl file:border-0 file:bg-primary file:text-primary-foreground file:font-semibold file:text-xs file:mt-2"
            />
          </div>
        </div>
      )}

      {xlParsing && (
        <div className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Parsing Excel file…
        </div>
      )}

      {xlParseErr && (
        <div className="text-sm font-semibold text-destructive bg-destructive/10 border border-destructive/20 px-4 py-2.5 rounded-xl flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {xlParseErr}
        </div>
      )}

      {/* Preview table */}
      {xlShowPreview && xlRows.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 text-sm font-semibold">
            <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-3 py-1 rounded-xl">
              ✓ {xlValid.length} valid row{xlValid.length !== 1 ? "s" : ""}
            </span>
            {xlInvalid.length > 0 && (
              <span className="bg-destructive/10 text-destructive border border-destructive/20 px-3 py-1 rounded-xl">
                ✗ {xlInvalid.length} invalid (will be skipped)
              </span>
            )}
            <span className="text-xs text-muted-foreground self-center">— {xlFileName}</span>
          </div>

          <div className="overflow-x-auto rounded-2xl neumorphic-inset max-h-72 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-background/95 backdrop-blur-sm">
                <tr className="border-b border-border/40">
                  <th className="text-left px-3 py-2 font-bold text-muted-foreground">#</th>
                  <th className="text-left px-3 py-2 font-bold text-muted-foreground">Phone (+63)</th>
                  <th className="text-left px-3 py-2 font-bold text-muted-foreground">Name</th>
                  <th className="text-right px-3 py-2 font-bold text-muted-foreground">Col C</th>
                  <th className="text-right px-3 py-2 font-bold text-muted-foreground">Col D</th>
                  <th className="text-right px-3 py-2 font-bold text-muted-foreground">Total</th>
                  <th className="text-left px-3 py-2 font-bold text-muted-foreground">Status</th>
                </tr>
              </thead>
              <tbody>
                {xlRows.map((row) => (
                  <tr
                    key={row.rowNum}
                    className={`border-b border-border/20 ${row.valid ? "" : "bg-destructive/5"}`}
                  >
                    <td className="px-3 py-1.5 text-muted-foreground">{row.rowNum}</td>
                    <td className="px-3 py-1.5 font-mono">
                      {row.phone ?? (
                        <span className="text-destructive">{row.rawPhone || "(empty)"}</span>
                      )}
                    </td>
                    <td className="px-3 py-1.5">{row.name}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{row.valid ? row.pts1 : "—"}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{row.valid ? row.pts2 : "—"}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums font-bold">{row.valid ? row.total : "—"}</td>
                    <td className="px-3 py-1.5">
                      {row.valid
                        ? <span className="text-emerald-600 font-semibold">✓ Valid</span>
                        : <span className="text-destructive font-semibold" title={row.error}>✗ {row.error}</span>
                      }
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {xlValid.length > 0 && (
            <div className="space-y-3 pt-1">
              <div className="flex flex-col sm:flex-row gap-4">
                <div className="space-y-1.5 flex-1">
                  <Label className="text-sm font-semibold text-foreground">Assign to Station</Label>
                  <select
                    value={xlStation}
                    onChange={(e) => setXlStation(e.target.value)}
                    className="w-full h-12 rounded-2xl neumorphic-inset border-none bg-background px-4 text-sm font-semibold text-foreground"
                  >
                    <option value="">Select a station…</option>
                    {stations?.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5 flex-1">
                  <Label className="text-sm font-semibold text-foreground">HQ Admin Password</Label>
                  <Input
                    type={xlShowPassword ? "text" : "password"}
                    value={xlPassword}
                    onChange={(e) => setXlPassword(e.target.value)}
                    placeholder="Required to confirm import"
                    className="h-12 rounded-2xl neumorphic-inset border-none bg-background px-4 text-sm w-full"
                  />
                  <label className="flex items-center gap-2 cursor-pointer w-fit mt-1">
                    <input
                      type="checkbox"
                      checked={xlShowPassword}
                      onChange={(e) => setXlShowPassword(e.target.checked)}
                      className="w-4 h-4 rounded accent-primary cursor-pointer"
                    />
                    <span className="text-sm text-muted-foreground select-none">Show password</span>
                  </label>
                </div>
              </div>
              <div className="flex gap-3 flex-wrap">
                <Button
                  onClick={handleXlSave}
                  disabled={!!xlProgress}
                  className="h-11 rounded-2xl bg-primary text-primary-foreground font-bold w-fit"
                >
                  {xlProgress
                    ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Saving {xlProgress.done}/{xlProgress.total}…</>
                    : <><CheckCircle2 className="w-4 h-4 mr-2" />Confirm &amp; Save ({xlValid.length} rows)</>
                  }
                </Button>
                <Button variant="outline" onClick={handleXlReset} disabled={!!xlProgress} className="h-11 rounded-2xl font-semibold">
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {xlValid.length === 0 && (
            <Button variant="outline" onClick={handleXlReset} className="h-11 rounded-2xl font-semibold">
              Choose a different file
            </Button>
          )}
        </div>
      )}

      {/* Result */}
      {xlResult && (
        <div className="text-sm bg-background/60 border border-border/50 rounded-xl px-4 py-3 space-y-1">
          <p className="font-bold text-foreground">
            ✓ {xlResult.imported} new
            {xlResult.updated > 0 && ` · ${xlResult.updated} updated`}
            {xlResult.skipped > 0 && ` · ${xlResult.skipped} skipped`}
          </p>
          {xlResult.errors.length > 0 && (
            <ul className="text-xs text-destructive list-disc pl-5 max-h-32 overflow-y-auto">
              {xlResult.errors.map((e, i) => <li key={i}>{e}</li>)}
            </ul>
          )}
        </div>
      )}

      {!xlShowPreview && !xlParsing && xlRows.length === 0 && !xlResult && (
        <Button disabled className="h-11 rounded-2xl bg-primary text-primary-foreground font-bold w-fit opacity-50 cursor-default">
          <UploadCloud className="w-4 h-4 mr-2" /> Choose Excel File to Begin
        </Button>
      )}
    </SectionCard>
  );
}

// ── QR Code Access section ───────────────────────────────────────────────────

function QrAccessSection() {
  const origin = window.location.origin;
  const portals = [
    {
      label: "Admin Panel",
      url: `${origin}/admin/`,
      emoji: "🛠️",
    },
    {
      label: "Mobile Web",
      url: `${origin}/mobile/`,
      emoji: "📱",
    },
    {
      label: "Customer Web",
      url: `${origin}/customer/`,
      emoji: "🙋",
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      {portals.map(({ label, url, emoji }) => (
        <div key={label} className="neumorphic-inset rounded-2xl p-5 flex flex-col items-center gap-3">
          <p className="text-sm font-bold text-foreground flex items-center gap-1.5">
            <span>{emoji}</span>
            {label}
          </p>
          <div className="bg-white p-3 rounded-xl shadow-sm">
            <QRCodeSVG
              value={url}
              size={140}
              bgColor="#ffffff"
              fgColor="#1a1a2e"
              level="M"
            />
          </div>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] text-primary font-mono break-all text-center hover:underline leading-relaxed"
          >
            {url}
          </a>
        </div>
      ))}
    </div>
  );
}

// ── Main component ───────────────────────────────────────────────────────────

export default function Settings() {
  const { logout } = useAuth();
  const [, setLocation] = useLocation();

  const { data: allStationsSet } = useListStations({
    query: { queryKey: getListStationsQueryKey() },
  });
  const stations = scopeStations(allStationsSet);

  // ── Import state ─────────────────────────────────────────────────────────
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importStationId, setImportStationId] = useState<string>("");
  const [fileName, setFileName] = useState("");
  const [parseError, setParseError] = useState("");
  const [parsing, setParsing] = useState(false);

  // Preview step
  const [previewRows, setPreviewRows] = useState<PreviewRow[]>([]);
  const [showPreview, setShowPreview] = useState(false);

  // Confirm step
  const [importPassword, setImportPassword] = useState("");
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);
  const [importResult, setImportResult] = useState<{ imported: number; updated: number; skipped: number; errors: string[] } | null>(null);

  const importMutation = useAdminImportCustomers();

  const validRows   = previewRows.filter((r) => r.valid);
  const invalidRows = previewRows.filter((r) => !r.valid);

  const handleFileSelect = async (file: File) => {
    setFileName(file.name);
    setParseError("");
    setImportResult(null);
    setPreviewRows([]);
    setShowPreview(false);
    setParsing(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      let rows: PreviewRow[];
      if (ext === "xlsx" || ext === "xls") {
        rows = await parseExcelFile(file);
      } else {
        rows = await parseCSVFile(file);
      }
      if (rows.length === 0) {
        setParseError("No data rows found. Check the file has content.");
      } else {
        setPreviewRows(rows);
        setShowPreview(true);
      }
    } catch (err) {
      setParseError((err as Error).message);
    } finally {
      setParsing(false);
    }
  };

  const handleImport = async () => {
    setParseError("");
    if (!importStationId) { setParseError("Select a station first."); return; }
    if (!importPassword.trim()) { setParseError("Enter the HQ admin password."); return; }
    if (validRows.length === 0) { setParseError("No valid rows to import."); return; }

    const stationId = parseInt(importStationId, 10);
    const allImportRows: ImportRow[] = validRows.map((r) => ({
      fullName: r.rawName, // "" → backend auto-generates Profile X
      phone: r.normalizedPhone!,
      points: r.points!,
    }));

    const chunks: ImportRow[][] = [];
    for (let i = 0; i < allImportRows.length; i += CHUNK_SIZE) {
      chunks.push(allImportRows.slice(i, i + CHUNK_SIZE));
    }

    let imported = 0;
    let updated = 0;
    let skipped = 0;
    const errors: string[] = [];
    setImportProgress({ done: 0, total: chunks.length });

    for (let i = 0; i < chunks.length; i++) {
      try {
        const res = await importMutation.mutateAsync({
          data: { stationId, rows: chunks[i], password: importPassword },
        }) as { imported: number; updated?: number; skipped: number; errors: string[] };
        imported += res.imported;
        updated  += res.updated ?? 0;
        skipped  += res.skipped;
        errors.push(...res.errors);
      } catch {
        errors.push(`Batch ${i + 1} failed to import.`);
      }
      setImportProgress({ done: i + 1, total: chunks.length });
    }

    setImportResult({ imported, updated, skipped, errors });
    setImportProgress(null);
    setPreviewRows([]);
    setShowPreview(false);
    setFileName("");
    setImportPassword("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleReset = () => {
    setPreviewRows([]);
    setShowPreview(false);
    setFileName("");
    setParseError("");
    setImportResult(null);
    setImportPassword("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // ── Export state ─────────────────────────────────────────────────────────
  const [exportStationId, setExportStationId] = useState<string>("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  const fetchExportRows = async () => {
    return adminExportCustomers(
      exportStationId ? { stationId: parseInt(exportStationId, 10) } : undefined,
    );
  };

  const handleExportCSV = async () => {
    setExportError("");
    setExporting(true);
    try {
      const rows = await fetchExportRows();
      // Fixed column order: Phone | Name | Points
      const csvData = rows.map((r) => ({
        "Phone Number": r.phone,
        "Customer Name": r.fullName,
        "Current Points": r.points,
      }));
      const csv = Papa.unparse(csvData);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `r1-loyalty-customers-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      setExportError("Failed to export customers. Try again.");
    } finally {
      setExporting(false);
    }
  };

  const handleExportExcel = async () => {
    setExportError("");
    setExporting(true);
    try {
      const rows = await fetchExportRows();
      // Fixed column order: A=Phone, B=Name, C=Points
      const aoa = [
        ["Phone Number", "Customer Name", "Current Points"],
        ...rows.map((r) => [r.phone, r.fullName, r.points]),
      ];
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      // Set column widths
      ws["!cols"] = [{ wch: 16 }, { wch: 28 }, { wch: 14 }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Customers");
      XLSX.writeFile(wb, `r1-loyalty-customers-${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch {
      setExportError("Failed to export customers. Try again.");
    } finally {
      setExporting(false);
    }
  };

  // ── Account popup ─────────────────────────────────────────────────────────
  const [accountOpen, setAccountOpen] = useState(false);

  const handleLogout = () => { setAccountOpen(false); logout(); };
  const handleChangeAccount = () => { setAccountOpen(false); removeAdminToken(); setLocation("/login"); };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <Layout>
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Settings</h1>
          <p className="text-muted-foreground mt-1">Data management, app info, and account</p>
        </div>

        {/* ── Push Notifications ── */}
        <NotificationSettingsSection />

        {/* ── Android app download ── */}
        <AndroidAppDownloadSection />
        <PosAndroidApkReleaseSection />

        {/* ── Import CSV / Excel ── */}
        <SectionCard
          icon={<UploadCloud className="w-5 h-5" />}
          title="Import CSV / Excel"
          description="Bulk-add/update customers from CSV or Excel (.xlsx/.xls). Required column order: A = Phone Number, B = Customer Name, C = Points"
        >
          {/* Station + file picker */}
          {!showPreview && (
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="space-y-1.5 flex-1">
                <Label className="text-sm font-semibold text-foreground">Assign to Station</Label>
                <select
                  value={importStationId}
                  onChange={(e) => setImportStationId(e.target.value)}
                  className="w-full h-12 rounded-2xl neumorphic-inset border-none bg-background px-4 text-sm font-semibold text-foreground"
                >
                  <option value="">Select a station...</option>
                  {stations?.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5 flex-1">
                <Label className="text-sm font-semibold text-foreground">CSV / Excel File</Label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls,text/csv"
                  onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
                  className="w-full h-12 rounded-2xl neumorphic-inset border-none bg-background px-3 text-sm file:mr-3 file:h-8 file:px-3 file:rounded-xl file:border-0 file:bg-primary file:text-primary-foreground file:font-semibold file:text-xs file:mt-2"
                />
              </div>
            </div>
          )}

          {parsing && (
            <div className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Parsing file...
            </div>
          )}

          {parseError && (
            <div className="text-sm font-semibold text-destructive bg-destructive/10 border border-destructive/20 px-4 py-2.5 rounded-xl flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {parseError}
            </div>
          )}

          {/* ── Preview table ── */}
          {showPreview && previewRows.length > 0 && (
            <div className="space-y-3">
              {/* Summary badges */}
              <div className="flex flex-wrap gap-2 text-sm font-semibold">
                <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-3 py-1 rounded-xl">
                  ✓ {validRows.length} valid row{validRows.length !== 1 ? "s" : ""} to import
                </span>
                {invalidRows.length > 0 && (
                  <span className="bg-destructive/10 text-destructive border border-destructive/20 px-3 py-1 rounded-xl">
                    ✗ {invalidRows.length} invalid row{invalidRows.length !== 1 ? "s" : ""} (will be skipped)
                  </span>
                )}
                <span className="text-xs text-muted-foreground self-center">— from {fileName}</span>
              </div>

              {/* Table */}
              <div className="overflow-x-auto rounded-2xl neumorphic-inset max-h-72 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-background/95 backdrop-blur-sm">
                    <tr className="border-b border-border/40">
                      <th className="text-left px-3 py-2 font-bold text-muted-foreground">#</th>
                      <th className="text-left px-3 py-2 font-bold text-muted-foreground">Phone</th>
                      <th className="text-left px-3 py-2 font-bold text-muted-foreground">Name</th>
                      <th className="text-left px-3 py-2 font-bold text-muted-foreground">Points</th>
                      <th className="text-left px-3 py-2 font-bold text-muted-foreground">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.map((row) => (
                      <tr
                        key={row.rowNum}
                        className={`border-b border-border/20 ${row.valid ? "" : "bg-destructive/5"}`}
                      >
                        <td className="px-3 py-1.5 text-muted-foreground">{row.rowNum}</td>
                        <td className="px-3 py-1.5 font-mono">
                          {row.normalizedPhone ?? (
                            <span className="text-destructive">{row.rawPhone || "(empty)"}</span>
                          )}
                        </td>
                        <td className="px-3 py-1.5">
                          {row.rawName || (
                            row.valid
                              ? <span className="italic text-muted-foreground">auto-name</span>
                              : <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-3 py-1.5">
                          {row.points !== null ? row.points : (
                            <span className="text-destructive">{(previewRows[row.rowNum - 1] as any)?.rawPts ?? "—"}</span>
                          )}
                        </td>
                        <td className="px-3 py-1.5">
                          {row.valid ? (
                            <span className="text-emerald-600 font-semibold">✓ Valid</span>
                          ) : (
                            <span className="text-destructive font-semibold" title={row.errorReason}>✗ {row.errorReason}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Password + action buttons */}
              {validRows.length > 0 && (
                <div className="space-y-3 pt-1">
                  <div className="space-y-1.5">
                    <Label className="text-sm font-semibold text-foreground">HQ Admin Password</Label>
                    <Input
                      type="password"
                      value={importPassword}
                      onChange={(e) => setImportPassword(e.target.value)}
                      className="h-12 rounded-2xl neumorphic-inset border-none bg-background px-4 text-sm max-w-xs"
                      placeholder="Required to confirm import"
                    />
                  </div>
                  <div className="flex gap-3 flex-wrap">
                    <Button
                      onClick={handleImport}
                      disabled={!!importProgress}
                      className="h-11 rounded-2xl bg-primary text-primary-foreground font-bold w-fit"
                    >
                      {importProgress
                        ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Importing {importProgress.done}/{importProgress.total}...</>
                        : <><UploadCloud className="w-4 h-4 mr-2" />Confirm Import ({validRows.length} rows)</>
                      }
                    </Button>
                    <Button
                      variant="outline"
                      onClick={handleReset}
                      disabled={!!importProgress}
                      className="h-11 rounded-2xl font-semibold"
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              {validRows.length === 0 && (
                <div className="flex gap-3">
                  <Button variant="outline" onClick={handleReset} className="h-11 rounded-2xl font-semibold">
                    Choose a different file
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Import result */}
          {importResult && (
            <div className="text-sm bg-background/60 border border-border/50 rounded-xl px-4 py-3 space-y-1">
              <div className="flex flex-wrap gap-3">
                <p className="font-bold text-foreground">
                  ✓ {importResult.imported} new
                  {importResult.updated > 0 && ` · ${importResult.updated} updated`}
                  {importResult.skipped > 0 && ` · ${importResult.skipped} skipped`}
                </p>
              </div>
              {importResult.errors.length > 0 && (
                <ul className="text-xs text-destructive list-disc pl-5 max-h-32 overflow-y-auto">
                  {importResult.errors.map((e, i) => <li key={i}>{e}</li>)}
                </ul>
              )}
            </div>
          )}

          {/* Initial "Import Customers" button — shown before file is chosen */}
          {!showPreview && !parsing && previewRows.length === 0 && (
            <Button
              disabled
              className="h-11 rounded-2xl bg-primary text-primary-foreground font-bold w-fit opacity-50 cursor-default"
            >
              <UploadCloud className="w-4 h-4 mr-2" />
              Import Customers
            </Button>
          )}
        </SectionCard>

        {/* ── Excel Import (4-column auto-total) ── */}
        <ExcelImporterSection />

        {/* ── Export CSV / Excel ── */}
        <SectionCard
          icon={<Download className="w-5 h-5" />}
          title="Export CSV / Excel"
          description="Download all customers (filtered by station) as CSV or Excel. Column order: Phone Number | Customer Name | Current Points"
        >
          <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-end">
            <div className="space-y-1.5 flex-1 max-w-xs">
              <Label className="text-sm font-semibold text-foreground">Station Filter</Label>
              <select
                value={exportStationId}
                onChange={(e) => setExportStationId(e.target.value)}
                className="w-full h-12 rounded-2xl neumorphic-inset border-none bg-background px-4 text-sm font-semibold text-foreground"
              >
                <option value="">All Stations</option>
                {stations?.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div className="flex gap-3 flex-wrap">
              <Button
                onClick={handleExportCSV}
                disabled={exporting}
                className="h-12 rounded-2xl bg-primary text-primary-foreground font-bold"
              >
                {exporting
                  ? <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  : <Download className="w-4 h-4 mr-2" />
                }
                Export CSV
              </Button>
              <Button
                onClick={handleExportExcel}
                disabled={exporting}
                className="h-12 rounded-2xl bg-primary text-primary-foreground font-bold"
              >
                {exporting
                  ? <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  : <FileSpreadsheet className="w-4 h-4 mr-2" />
                }
                Export Excel
              </Button>
            </div>
          </div>
          {exportError && <p className="text-sm text-destructive font-medium">{exportError}</p>}
        </SectionCard>

        {/* ── QR Code Access ── */}
        <SectionCard
          icon={<QrCode className="w-5 h-5" />}
          title="QR Code Access"
          description="Scan or share these QR codes to open each portal directly on any device"
        >
          <QrAccessSection />
        </SectionCard>

        {/* About */}
        <SectionCard
          icon={<Info className="w-5 h-5" />}
          title="About"
          description="R1 Loyalty fuel-station rewards system"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="neumorphic-inset rounded-2xl px-4 py-3">
              <p className="text-muted-foreground font-semibold">App</p>
              <p className="text-foreground font-bold">R1 Loyalty — HQ Admin</p>
            </div>
            <div className="neumorphic-inset rounded-2xl px-4 py-3">
              <p className="text-muted-foreground font-semibold">Points Rule</p>
              <p className="text-foreground font-bold">Unleaded ×1 · Diesel ×1 · Premium ×2</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Manage stations, staff, and customer loyalty points across the R1 fuel network.
          </p>
        </SectionCard>

        {/* Account */}
        <SectionCard
          icon={<UserCircle className="w-5 h-5" />}
          title="Account"
          description="Sign out or switch to a different admin account"
        >
          <Button
            variant="outline"
            onClick={() => setAccountOpen(true)}
            className="h-11 rounded-2xl font-semibold w-fit"
          >
            <UserCircle className="w-4 h-4 mr-2" />
            Account Options
          </Button>
        </SectionCard>
      </div>

      {/* Account popup */}
      <Modal open={accountOpen} onClose={() => setAccountOpen(false)} title="Account">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Logout to end this session, or change account to sign in as someone else.
          </p>
          <div className="flex flex-col gap-3">
            <Button
              onClick={handleLogout}
              className="h-12 rounded-2xl bg-destructive hover:bg-destructive/90 text-white font-bold justify-center"
            >
              <LogOut className="w-4 h-4 mr-2" />
              Logout
            </Button>
            <Button
              variant="outline"
              onClick={handleChangeAccount}
              className="h-12 rounded-2xl font-bold justify-center"
            >
              <RefreshCw className="w-4 h-4 mr-2" />
              Change Account
            </Button>
          </div>
        </div>
      </Modal>
    </Layout>
  );
}
