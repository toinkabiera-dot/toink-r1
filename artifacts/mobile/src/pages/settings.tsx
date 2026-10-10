//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState } from 'react';
import { useLocation, Link } from 'wouter';
import {
  ArrowLeft, LogOut, Info, Shield, Smartphone, ChevronRight,
  Building2, Star, Phone, Download, Loader2,
} from 'lucide-react';
import { getStationAccessToken, getStationSession, logoutStation } from '@/lib/session';
import { useToast } from '@/hooks/use-toast';

export default function Settings() {
  const session = getStationSession();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [loggingOut, setLoggingOut] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [downloadingApk, setDownloadingApk] = useState(false);
  const [apkDownloadError, setApkDownloadError] = useState('');

  async function handleLogout() {
    setLoggingOut(true);
    await logoutStation();
    toast({ title: 'Logged out', description: 'You have been signed out.' });
    setLocation('/login');
  }

  async function handleDownloadApk() {
    setDownloadingApk(true);
    setApkDownloadError('');
    try {
      const token = await getStationAccessToken();
      if (!token) throw new Error('Your station session has expired. Sign in again.');

      const response = await fetch('/api/stations/app-downloads/android-apk', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        throw new Error(response.status === 401
          ? 'Your station session has expired. Sign in again.'
          : 'The POS app download is unavailable. Try again later.');
      }

      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = 'R1-POS.apk';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch (error) {
      setApkDownloadError(error instanceof Error ? error.message : 'Download failed. Try again.');
    } finally {
      setDownloadingApk(false);
    }
  }

  const initial = session?.stationName?.[0]?.toUpperCase() ?? 'S';

  return (
    <div className="min-h-[100dvh] flex flex-col bg-background pb-8">
      {/* ── Header ── */}
      <div className="sticky top-0 z-10 px-4 pt-4 pb-3 bg-background neumorphic"
           style={{ borderRadius: 0 }}>
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard"
            aria-label="Back to dashboard"
            className="w-12 h-12 rounded-2xl neumorphic flex items-center justify-center active:neumorphic-inset transition-all shrink-0"
          >
            <ArrowLeft className="w-5 h-5 text-foreground" />
          </Link>
          <h1 className="text-lg font-black text-foreground">Settings</h1>
        </div>
      </div>
      <div className="flex-1 px-4 pt-5 space-y-4">

        {/* ── Station info card ── */}
        <div className="neumorphic rounded-3xl p-5">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-primary primary-glow flex items-center justify-center shrink-0">
              <span className="text-2xl font-black text-primary-foreground">{initial}</span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Active Station</p>
              <p className="text-lg font-black text-foreground leading-tight truncate">
                {session?.stationName ?? '—'}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                <Shield className="w-3 h-3" /> Session active
              </p>
            </div>
          </div>
        </div>

        {/* ── Account section ── */}
        <div className="neumorphic rounded-3xl overflow-hidden">
          <div className="px-5 pt-4 pb-2">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Account</p>
          </div>

          {/* Device info */}
          <div className="px-5 py-3 flex items-center gap-3 border-t border-border/40">
            <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-foreground">Device ID</p>
              <p className="text-xs text-muted-foreground font-mono truncate">
                {session?.deviceId ?? 'Unknown'}
              </p>
            </div>
          </div>

          {/* Download the POS Android installer */}
          <div className="px-5 py-3 border-t border-border/40">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                <Download className="w-4 h-4 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-foreground">POS Android App</p>
                <p className="text-xs text-muted-foreground">Download the APK installer</p>
              </div>
              <button
                type="button"
                onClick={handleDownloadApk}
                disabled={downloadingApk}
                className="shrink-0 min-h-10 rounded-xl bg-primary px-3 text-xs font-bold text-primary-foreground flex items-center gap-2 disabled:opacity-60"
              >
                {downloadingApk
                  ? <Loader2 className="w-4 h-4 animate-spin" />
                  : <Download className="w-4 h-4" />}
                {downloadingApk ? 'Preparing…' : 'Download'}
              </button>
            </div>
            {apkDownloadError && (
              <p role="alert" className="mt-2 pl-12 text-xs font-medium text-destructive">
                {apkDownloadError}
              </p>
            )}
          </div>

          {/* Log out row */}
          <button
            className="w-full px-5 py-3 flex items-center gap-3 border-t border-border/40 active:bg-destructive/5 transition-colors"
            onClick={() => setShowLogoutConfirm(true)}
          >
            <div className="w-9 h-9 rounded-xl bg-destructive/10 flex items-center justify-center shrink-0">
              <LogOut className="w-4 h-4 text-destructive" />
            </div>
            <div className="flex-1 text-left">
              <p className="text-sm font-semibold text-destructive">Log Out</p>
              <p className="text-xs text-muted-foreground">Sign out and invalidate this session</p>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
          </button>
        </div>

        {/* ── About section ── */}
        <div className="neumorphic rounded-3xl overflow-hidden">
          <div className="px-5 pt-4 pb-2">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">About</p>
          </div>

          <div className="px-5 py-4 border-t border-border/40 flex items-center gap-4">
            <img
              src={`${import.meta.env.BASE_URL}r1-mobile-header-logo.png`}
              alt="R1 Loyalty"
              className="soft-icon-shadow w-12 h-12 object-contain shrink-0"
            />
            <div>
              <p className="font-black text-foreground text-base">R1 Loyalty</p>
              <p className="text-xs text-muted-foreground">Station Management Portal</p>
              <p className="text-xs text-muted-foreground mt-0.5 font-mono">Version 1.0</p>
            </div>
          </div>

          <div className="px-5 py-3 flex items-center gap-3 border-t border-border/40">
            <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4 text-primary" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">Developer</p>
              <p className="text-xs text-muted-foreground">CLVRK BLVNK</p>
            </div>
          </div>

          <div className="px-5 py-3 flex items-center gap-3 border-t border-border/40">
            <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <Star className="w-4 h-4 text-primary" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">Program</p>
              <p className="text-xs text-muted-foreground">R1 Fuel Station Loyalty System</p>
            </div>
          </div>

          <div className="px-5 py-3 flex items-center gap-3 border-t border-border/40">
            <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <Info className="w-4 h-4 text-primary" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">Support</p>
              <p className="text-xs text-muted-foreground">Contact your HQ administrator</p>
            </div>
          </div>
        </div>

        {/* ── Copyright ── */}
        <p className="text-center text-[11px] text-muted-foreground pb-2">
          © {new Date().getFullYear()} Ndf and Sons Corp. · All rights reserved.
        </p>

      </div>
      {/* ── Logout confirmation overlay ── */}
      {showLogoutConfirm && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="w-full max-w-sm neumorphic rounded-3xl p-6 space-y-4">
            <div className="text-center space-y-2">
              <div className="w-14 h-14 rounded-full bg-destructive/10 flex items-center justify-center mx-auto">
                <LogOut className="w-6 h-6 text-destructive" />
              </div>
              <h2 className="text-lg font-black text-foreground">Log Out?</h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                You'll be signed out of <strong>{session?.stationName}</strong> on this device.
                Your session will be invalidated immediately.
              </p>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setShowLogoutConfirm(false)}
                className="flex-1 h-12 rounded-2xl neumorphic text-sm font-bold text-foreground"
              >
                Cancel
              </button>
              <button
                onClick={handleLogout}
                disabled={loggingOut}
                className="flex-1 h-12 rounded-2xl bg-destructive text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {loggingOut
                  ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  : <><LogOut className="w-4 h-4" /> Log Out</>
                }
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
