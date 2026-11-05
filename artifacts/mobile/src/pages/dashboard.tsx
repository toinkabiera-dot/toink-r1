//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useEffect, useRef, useCallback } from 'react';

// ── Animated point counter ────────────────────────────────────────────────────
function useCountUp(target: number, duration = 1100) {
  // Start at target so there's no 0-flash before data loads
  const [value, setValue] = useState(target);
  const rafRef  = useRef<number | null>(null);
  const startTs = useRef<number | null>(null);
  const fromVal = useRef<number>(target);

  useEffect(() => {
    const from = fromVal.current;
    if (from === target) return;

    // Cancel any in-flight animation
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    startTs.current = null;

    const animate = (now: number) => {
      if (!startTs.current) startTs.current = now;
      const t = Math.min((now - startTs.current) / duration, 1);
      // Quintic ease-out — much smoother deceleration than cubic
      const eased = 1 - Math.pow(1 - t, 5);
      setValue(from + (target - from) * eased);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(animate);
      } else {
        // Land on the exact value to avoid floating-point drift
        fromVal.current = target;
        setValue(target);
      }
    };

    rafRef.current = requestAnimationFrame(animate);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [target, duration]);

  return value;
}

function AnimatedPoints({ pts }: { pts: number }) {
  const v = useCountUp(pts);
  return <>{v.toFixed(3)}</>;
}

// ── Customer card skeleton (shown while loading) ───────────────────────────────
function CustomerSkeleton() {
  return (
    <div className="neumorphic rounded-2xl px-4 py-3.5 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-full bg-primary/20 animate-pulse shrink-0" />
        <div className="space-y-2">
          <div className="h-3.5 w-28 rounded-full bg-muted animate-pulse" />
          <div className="h-3 w-20 rounded-full bg-muted animate-pulse" />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <div className="text-right space-y-1.5">
          <div className="h-4 w-14 rounded-full bg-primary/20 animate-pulse ml-auto" />
          <div className="h-2.5 w-6 rounded-full bg-muted animate-pulse ml-auto" />
        </div>
        <div className="w-4 h-4 rounded-full bg-muted animate-pulse" />
      </div>
    </div>
  );
}

// ── Network status hook ──────────────────────────────────────────────────────
type NetStatus = 'online' | 'poor' | 'offline';

function useNetworkStatus(): NetStatus {
  const getStatus = (): NetStatus => {
    if (!navigator.onLine) return 'offline';
    // Network Information API (Chrome/Android; graceful no-op on Safari)
    const conn = (navigator as any).connection ?? (navigator as any).mozConnection ?? (navigator as any).webkitConnection;
    if (conn) {
      const poor2g = conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g';
      const highRtt = typeof conn.rtt === 'number' && conn.rtt > 400;
      if (poor2g || highRtt) return 'poor';
    }
    return 'online';
  };

  const [status, setStatus] = useState<NetStatus>(getStatus);

  useEffect(() => {
    const update = () => setStatus(getStatus());
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    const conn = (navigator as any).connection ?? (navigator as any).mozConnection ?? (navigator as any).webkitConnection;
    conn?.addEventListener('change', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      conn?.removeEventListener('change', update);
    };
  }, []);

  return status;
}
import { Link, useLocation } from 'wouter';
import { getStationSession } from '@/lib/session';
import { useListCustomers, ListCustomersSortBy, ListCustomersSortDir, getListCustomersQueryKey, useGetStationDuplicateAlerts } from '@workspace/api-client-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Search, UserPlus, QrCode, ArrowUpDown, Loader2, ChevronRight, History, BarChart3, Wifi, Bell } from 'lucide-react';

export default function Dashboard() {
  const station = getStationSession();
  const [, setLocation] = useLocation();
  const netStatus = useNetworkStatus();

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortBy, setSortBy] = useState<ListCustomersSortBy>('points');
  const [sortDir, setSortDir] = useState<ListCustomersSortDir>('desc');

  // Triple-tap logo → Settings
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleLogoTap = useCallback(() => {
    tapCountRef.current += 1;
    if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    tapTimerRef.current = setTimeout(() => { tapCountRef.current = 0; }, 600);
    if (tapCountRef.current >= 3) {
      tapCountRef.current = 0;
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      setLocation('/settings');
    }
  }, [setLocation]);

  useEffect(() => {
    const handler = setTimeout(() => setDebouncedSearch(search), 500);
    return () => clearTimeout(handler);
  }, [search]);

  const { data: customers, isLoading } = useListCustomers(
    station?.stationId ?? 0,
    { search: debouncedSearch, sortBy, sortDir } as any,
    { query: { enabled: !!station?.stationId, queryKey: getListCustomersQueryKey ? getListCustomersQueryKey(station?.stationId ?? 0, { search: debouncedSearch, sortBy, sortDir } as any) : undefined } as any }
  );
  const { data: duplicateAlerts } = useGetStationDuplicateAlerts({
    query: {
      queryKey: ['station-duplicate-alerts', station?.stationId],
      enabled: !!station?.stationId,
      refetchInterval: 5000,
    },
  });
  const pendingDuplicateCount = duplicateAlerts?.filter(alert => alert.status === 'pending').length ?? 0;

  return (
    <div className="min-h-[100dvh] flex flex-col bg-background">

      {/* ── Sticky top bar (Facebook-style) ── */}
      <div className="sticky top-0 z-10 px-4 pt-4 pb-3 flex items-center justify-between bg-background neumorphic rounded-none" style={{ borderRadius: 0 }}>
        <div className="flex min-w-0 items-center gap-2">
          <div
            className="neumorphic w-10 h-10 shrink-0 rounded-full flex items-center justify-center overflow-hidden cursor-pointer select-none"
            onClick={handleLogoTap}
          >
            <img src="/r1-logo.png?v=20261104-logo" alt="R1 Loyalty" className="w-8 h-8 object-contain" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Station</p>
            <p className="max-w-[58vw] truncate text-xl font-black text-foreground leading-tight">{station?.stationName || 'Loading...'}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors duration-500 ${
              netStatus === 'offline' ? 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]'
              : netStatus === 'poor'  ? 'bg-yellow-400 shadow-[0_0_8px_rgba(250,204,21,0.6)]'
              :                         'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]'
            }`}
            title={netStatus === 'offline' ? 'No internet connection' : netStatus === 'poor' ? 'Poor connection' : 'Connected'}
          >
            <Wifi className="w-4 h-4 text-white" />
          </div>
        </div>
      </div>

      {/* ── Hero: Find / Scan card ── */}
      <div className="px-4 pt-4 pb-3">
        <div className="neumorphic rounded-3xl p-5 flex flex-col items-center gap-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">Main Action</p>
          <Link href="/scan">
            {/* Raised neumorphic circle — same surface as background, lifted by dual shadows */}
            <div
              className="w-32 h-32 rounded-full flex flex-col items-center justify-center gap-1.5 active:scale-95 transition-transform cursor-pointer"
              style={{
                background: 'var(--background)',
                boxShadow:
                  '-6px -6px 14px rgba(255,255,255,0.9), 6px 6px 14px rgba(0,0,0,0.13)',
              }}
            >
              <QrCode
                className="w-12 h-12 text-primary"
                style={{
                  filter:
                    'drop-shadow(-1.5px -1.5px 2px rgba(255,255,255,0.95)) drop-shadow(1.5px 2px 3px rgba(0,0,0,0.25))',
                }}
              />
              <span
                className="text-sm font-black tracking-wide"
                style={{ color: 'var(--muted-foreground)', opacity: 0.45 }}
              >
                Find / Scan
              </span>
            </div>
          </Link>
        </div>
      </div>

      {/* ── Shortcuts card (4 actions) — pure neumorphic / soft UI icons ── */}
      <div className="px-4 pb-3">
        <div className="neumorphic rounded-3xl px-2 py-3 grid grid-cols-4">
          {([
            {
              href: '/customers/new',
              icon: <UserPlus
                className="w-5 h-5"
                style={{
                  color: 'var(--muted-foreground)',
                  opacity: 0.45,
                  filter:
                    'drop-shadow(-1px -1px 1.5px rgba(255,255,255,0.95)) drop-shadow(1px 1.5px 2.5px rgba(0,0,0,0.18))',
                }}
              />,
              label: 'Add\nCustomer',
            },
            {
              href: '/transactions',
              icon: <History
                className="w-5 h-5"
                style={{
                  color: 'var(--muted-foreground)',
                  opacity: 0.45,
                  filter:
                    'drop-shadow(-1px -1px 1.5px rgba(255,255,255,0.95)) drop-shadow(1px 1.5px 2.5px rgba(0,0,0,0.18))',
                }}
              />,
              label: 'History',
            },
            {
              href: '/performance',
              icon: <BarChart3
                className="w-5 h-5"
                style={{
                  color: 'var(--muted-foreground)',
                  opacity: 0.45,
                  filter:
                    'drop-shadow(-1px -1px 1.5px rgba(255,255,255,0.95)) drop-shadow(1px 1.5px 2.5px rgba(0,0,0,0.18))',
                }}
              />,
              label: 'Performance',
            },
            {
              href: '/notifications',
              icon: <Bell className="w-5 h-5" style={{ color: 'var(--muted-foreground)', opacity: 0.55 }} />,
              label: 'Notifications',
            },
          ]).map((item) => (
            <Link key={item.href} href={item.href}>
              <div className="flex flex-col items-center gap-1.5 py-1.5 px-1 active:opacity-60 transition-opacity cursor-pointer">
                {/* Raised neumorphic pad — same surface as background, lifted by dual shadows */}
                <div
                  className="relative w-11 h-11 rounded-2xl flex items-center justify-center"
                  style={{
                    background: 'var(--background)',
                    boxShadow:
                      '-3px -3px 7px rgba(255,255,255,0.85), 3px 3px 7px rgba(0,0,0,0.12)',
                  }}
                >
                  {item.icon}
                  {item.href === '/notifications' && pendingDuplicateCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-black flex items-center justify-center">
                      {pendingDuplicateCount > 9 ? '9+' : pendingDuplicateCount}
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-bold text-foreground text-center leading-tight whitespace-pre-line">
                  {item.label}
                </span>
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* ── Divider ── */}
      <div className="mx-4 mb-3 h-px bg-gradient-to-r from-transparent via-border to-transparent" />

      {/* ── Search bar ── */}
      <div className="px-4 pb-2 relative">
        <Search className="absolute left-8 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full h-11 pl-10 pr-4 rounded-full neumorphic-inset border-none bg-background text-sm placeholder:text-muted-foreground/50"
          placeholder="Search name or phone..."
        />
      </div>

      {/* ── Customers section ── */}
      <div className="flex-1 flex flex-col px-4">
        <div className="flex justify-between items-center py-2">
          <h3 className="font-black text-base text-foreground">Customers</h3>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground h-8 px-2"
            onClick={() => setSortDir(d => d === 'asc' ? 'desc' : 'asc')}
          >
            <ArrowUpDown className="w-3.5 h-3.5 mr-1.5" />
            Sort
          </Button>
        </div>

        <div className="space-y-3 pb-8">
          {isLoading ? (
            <>
              {Array.from({ length: 6 }).map((_, i) => <CustomerSkeleton key={i} />)}
            </>
          ) : customers?.length === 0 ? (
            <div className="text-center p-8 text-muted-foreground">No customers found.</div>
          ) : (
            customers?.map((c: any) => (
              <Link key={c.id} href={`/customers/${c.id}`} className="block">
                <div className="neumorphic rounded-2xl px-4 py-3.5 flex items-center justify-between active:neumorphic-inset transition-all cursor-pointer">
                  <div className="flex items-center gap-3">
                    {/* Avatar with gradient circle */}
                    <div className="w-11 h-11 rounded-full bg-primary flex items-center justify-center shrink-0 primary-glow">
                      <span className="text-primary-foreground font-black text-base">
                        {(c.fullName?.[0] ?? '?').toUpperCase()}
                      </span>
                    </div>
                    <div>
                      <div className="font-bold text-foreground text-sm leading-tight">{c.fullName}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">{c.phone}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-right">
                      <div className="font-black text-primary text-base leading-tight"><AnimatedPoints pts={Number(c.points)} /></div>
                      <div className="text-[9px] font-bold text-muted-foreground uppercase tracking-widest">pts</div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted-foreground" />
                  </div>
                </div>
              </Link>
            ))
          )}
        </div>
      </div>

    </div>
  );
}
