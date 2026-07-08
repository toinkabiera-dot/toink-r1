import { useState, useRef } from "react";
import Papa from "papaparse";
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
import { useAuth, removeAdminToken } from "@/lib/auth";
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
} from "lucide-react";

const CHUNK_SIZE = 100;

type ParsedRow = { fullName: string; phone: string; points: number };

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
      <div className="relative z-10 w-full max-w-md neumorphic rounded-3xl p-6 bg-background">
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

export default function Settings() {
  const { logout } = useAuth();
  const [, setLocation] = useLocation();

  const { data: stations } = useListStations({
    query: { queryKey: getListStationsQueryKey() },
  });

  // ── Import CSV state ────────────────────────────────────────────────────
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importStationId, setImportStationId] = useState<string>("");
  const [parsedRows, setParsedRows] = useState<ParsedRow[]>([]);
  const [parseError, setParseError] = useState("");
  const [fileName, setFileName] = useState("");
  const [importPassword, setImportPassword] = useState("");
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);
  const [importResult, setImportResult] = useState<{ imported: number; skipped: number; errors: string[] } | null>(null);
  const importMutation = useAdminImportCustomers();

  const handleFileSelect = (file: File) => {
    setFileName(file.name);
    setParseError("");
    setImportResult(null);
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (result) => {
        const rows: ParsedRow[] = [];
        for (const row of result.data) {
          const fullName = (row.fullName ?? row.name ?? row.FullName ?? "").trim();
          const phone = (row.phone ?? row.Phone ?? "").trim();
          const pointsRaw = row.points ?? row.Points ?? "0";
          const points = parseFloat(pointsRaw);
          if (!fullName || !phone) continue;
          rows.push({ fullName, phone, points: isNaN(points) ? 0 : points });
        }
        if (rows.length === 0) {
          setParseError("No valid rows found. Expected columns: fullName, phone, points.");
        }
        setParsedRows(rows);
      },
      error: (err) => {
        setParseError(`Failed to parse CSV: ${err.message}`);
        setParsedRows([]);
      },
    });
  };

  const handleImport = async () => {
    setParseError("");
    if (!importStationId) {
      setParseError("Select a station to assign these customers to.");
      return;
    }
    if (!importPassword.trim()) {
      setParseError("Enter the HQ admin password.");
      return;
    }
    if (parsedRows.length === 0) {
      setParseError("No rows to import.");
      return;
    }

    const stationId = parseInt(importStationId, 10);
    const chunks: ParsedRow[][] = [];
    for (let i = 0; i < parsedRows.length; i += CHUNK_SIZE) {
      chunks.push(parsedRows.slice(i, i + CHUNK_SIZE));
    }

    let imported = 0;
    let skipped = 0;
    const errors: string[] = [];
    setImportProgress({ done: 0, total: chunks.length });

    for (let i = 0; i < chunks.length; i++) {
      try {
        const res = await importMutation.mutateAsync({
          data: { stationId, rows: chunks[i], password: importPassword },
        });
        imported += res.imported;
        skipped += res.skipped;
        errors.push(...res.errors);
      } catch {
        errors.push(`Batch ${i + 1} failed to import.`);
      }
      setImportProgress({ done: i + 1, total: chunks.length });
    }

    setImportResult({ imported, skipped, errors });
    setImportProgress(null);
    setParsedRows([]);
    setFileName("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // ── Export CSV state ────────────────────────────────────────────────────
  const [exportStationId, setExportStationId] = useState<string>("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  const handleExport = async () => {
    setExportError("");
    setExporting(true);
    try {
      const rows = await adminExportCustomers(
        exportStationId ? { stationId: parseInt(exportStationId, 10) } : undefined
      );
      const csv = Papa.unparse(rows);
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

  // ── Account popup ───────────────────────────────────────────────────────
  const [accountOpen, setAccountOpen] = useState(false);

  const handleLogout = () => {
    setAccountOpen(false);
    logout();
  };

  const handleChangeAccount = () => {
    setAccountOpen(false);
    removeAdminToken();
    setLocation("/login");
  };

  return (
    <Layout>
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Settings</h1>
          <p className="text-muted-foreground mt-1">Data management, app info, and account</p>
        </div>

        {/* Import CSV */}
        <SectionCard
          icon={<UploadCloud className="w-5 h-5" />}
          title="Import CSV"
          description="Bulk-add customers from a CSV file (columns: fullName, phone, points)"
        >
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
              <Label className="text-sm font-semibold text-foreground">CSV File</Label>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
                className="w-full h-12 rounded-2xl neumorphic-inset border-none bg-background px-3 text-sm file:mr-3 file:h-8 file:px-3 file:rounded-xl file:border-0 file:bg-primary file:text-primary-foreground file:font-semibold file:text-xs"
              />
            </div>
          </div>

          {fileName && !parseError && parsedRows.length > 0 && (
            <div className="text-sm font-semibold text-emerald-600 bg-emerald-50 border border-emerald-200 px-4 py-2.5 rounded-xl flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {fileName}: {parsedRows.length} row{parsedRows.length !== 1 ? "s" : ""} ready to import
            </div>
          )}
          {parseError && (
            <div className="text-sm font-semibold text-destructive bg-destructive/10 border border-destructive/20 px-4 py-2.5 rounded-xl flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {parseError}
            </div>
          )}

          {parsedRows.length > 0 && (
            <div className="space-y-1.5">
              <Label className="text-sm font-semibold text-foreground">HQ Admin Password</Label>
              <Input
                type="password"
                value={importPassword}
                onChange={(e) => setImportPassword(e.target.value)}
                className="h-12 rounded-2xl neumorphic-inset border-none bg-background px-4 text-sm max-w-xs"
                placeholder="Required to import"
              />
            </div>
          )}

          {importProgress && (
            <div className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Importing batch {importProgress.done} of {importProgress.total}...
            </div>
          )}

          {importResult && (
            <div className="text-sm bg-background/60 border border-border/50 rounded-xl px-4 py-3 space-y-1">
              <p className="font-bold text-foreground">
                Imported {importResult.imported}, skipped {importResult.skipped}
              </p>
              {importResult.errors.length > 0 && (
                <ul className="text-xs text-destructive list-disc pl-5 max-h-32 overflow-y-auto">
                  {importResult.errors.map((e, i) => <li key={i}>{e}</li>)}
                </ul>
              )}
            </div>
          )}

          <Button
            onClick={handleImport}
            disabled={parsedRows.length === 0 || !!importProgress}
            className="h-11 rounded-2xl bg-primary text-primary-foreground font-bold w-fit"
          >
            {importProgress ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <UploadCloud className="w-4 h-4 mr-2" />}
            Import Customers
          </Button>
        </SectionCard>

        {/* Export CSV */}
        <SectionCard
          icon={<Download className="w-5 h-5" />}
          title="Export CSV"
          description="Download all customers, optionally filtered by station"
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
            <Button
              onClick={handleExport}
              disabled={exporting}
              className="h-12 rounded-2xl bg-primary text-primary-foreground font-bold"
            >
              {exporting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Download className="w-4 h-4 mr-2" />}
              Export CSV
            </Button>
          </div>
          {exportError && <p className="text-sm text-destructive font-medium">{exportError}</p>}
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
