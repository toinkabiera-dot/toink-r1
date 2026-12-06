import { useState } from "react";
import { AlertTriangle, Database, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getAdminToken } from "@/lib/auth";

export function DatabaseExportSection() {
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleExport = async () => {
    setExporting(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch("/api/admin/database-export", {
        headers: { Authorization: `Bearer ${getAdminToken() ?? ""}` },
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error ?? "Could not export database data.");
      }

      const blob = await response.blob();
      const filename = response.headers
        .get("content-disposition")
        ?.match(/filename="([^"]+)"/)?.[1]
        ?? `r1-loyalty-data-export-${new Date().toISOString().slice(0, 10)}.json`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);

      const sizeMb = blob.size / (1024 * 1024);
      setSuccess(`Download ready (${sizeMb.toFixed(2)} MB). This is a data export, not a restorable backup.`);
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "Could not export database data.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <section className="neumorphic p-6 rounded-3xl space-y-4">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-2xl neumorphic-inset flex items-center justify-center text-primary shrink-0">
          <Database className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-lg font-bold text-foreground">One-time Database Data Export</h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Download current application table data in one JSON file, grouped by table.
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-2">
        <p className="flex items-center gap-2 text-sm font-bold text-amber-800">
          <AlertTriangle className="w-4 h-4 shrink-0" /> Keep this file private
        </p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          It can contain customer information, password hashes, session records, and audit history. Legacy station passwords and staff PINs may be stored as plain text. Keep the file private. This is a download-only data export, not a backup that can be restored from here. Replit Secrets and files stored outside PostgreSQL are not included.
        </p>
      </div>

      <Button
        onClick={() => void handleExport()}
        disabled={exporting}
        className="h-11 rounded-2xl bg-primary text-primary-foreground font-bold"
      >
        {exporting
          ? <Loader2 className="w-4 h-4 mr-2 animate-spin" />
          : <Download className="w-4 h-4 mr-2" />}
        {exporting ? "Preparing export…" : "Download all table data"}
      </Button>

      {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
      {success && <p role="status" className="text-sm font-medium text-emerald-700">{success}</p>}
    </section>
  );
}
