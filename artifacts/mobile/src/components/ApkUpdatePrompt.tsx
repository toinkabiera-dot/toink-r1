import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { getStationAccessToken } from "@/lib/session";

type Release = { version: string };

function compareVersions(latest: string, current: string): number {
  const parse = (value: string) => value.replace(/^v/i, "").split(".").map((part) => {
    const match = part.match(/^\d+/);
    return match ? Number(match[0]) : NaN;
  });
  const a = parse(latest);
  const b = parse(current);
  if (a.some(Number.isNaN) || b.some(Number.isNaN)) return latest === current ? 0 : 1;
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

export function ApkUpdatePrompt() {
  const [location] = useLocation();
  const hasChecked = useRef(false);
  const [release, setRelease] = useState<Release | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const match = navigator.userAgent.match(/R1LoyaltyApp\/mobile\/([^\s]+)/);
    const webView = /Android/i.test(navigator.userAgent) && /;\s*wv\)|Version\/4\.0/i.test(navigator.userAgent);
    if (!match && !webView) return;
    const currentVersion = match?.[1] ?? "1.0.0";
    let cancelled = false;
    void (async () => {
      try {
        const token = await getStationAccessToken();
        if (!token || hasChecked.current) return;
        hasChecked.current = true;
        const response = await fetch("/api/stations/app-downloads/android-apk/release", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) return;
        const info = await response.json() as { version?: string };
        if (!info.version || compareVersions(info.version, currentVersion) <= 0) return;
        const dismissedAt = Number(localStorage.getItem(`r1-apk-update-dismissed:mobile:${info.version}`) ?? 0);
        if (Date.now() - dismissedAt < 24 * 60 * 60 * 1000) return;
        if (!cancelled) setRelease({ version: info.version });
      } catch {
        // Update checks are best-effort; the app remains usable offline.
      }
    })();
    return () => { cancelled = true; };
  }, [location]);

  const visibleRelease = release;
  if (!visibleRelease) return null;

  async function installUpdate() {
    setBusy(true);
    setError("");
    try {
      const token = await getStationAccessToken();
      if (!token) throw new Error("Sign in again before downloading the update.");
      const response = await fetch("/api/stations/app-downloads/android-apk/update-ticket", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("The update download is unavailable. Try again later.");
      const ticket = await response.json() as { downloadUrl?: string };
      if (!ticket.downloadUrl) throw new Error("Could not prepare the update download.");
      window.location.assign(ticket.downloadUrl);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not start the update.");
      setBusy(false);
    }
  }

  function later() {
    if (!release) return;
    localStorage.setItem(`r1-apk-update-dismissed:mobile:${release.version}`, String(Date.now()));
    setRelease(null);
  }

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="mobile-apk-update-title" className="w-full max-w-sm rounded-2xl bg-background p-6 shadow-2xl">
        <h2 id="mobile-apk-update-title" className="text-lg font-bold text-foreground">POS app update available</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Version {visibleRelease.version} is ready. Choose Update to download it, then open the Android notification and confirm Install.
        </p>
        {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
        <div className="mt-5 flex gap-3">
          <button type="button" onClick={later} disabled={busy} className="flex-1 rounded-xl border border-border px-4 py-3 text-sm font-semibold disabled:opacity-50">Later</button>
          <button type="button" onClick={() => void installUpdate()} disabled={busy} className="flex-1 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            {busy ? "Preparing…" : "Update now"}
          </button>
        </div>
      </section>
    </div>
  );
}
