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
  return <>{formatPoints(v)}</>;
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
type NetStatus = 'bad' | 'good' | 'veryGood';

function useNetworkStatus(): NetStatus {
  const getStatus = (): NetStatus => {
    if (!navigator.onLine) return 'bad';
    // Network Information API (Chrome/Android; graceful no-op on Safari)
    const conn = (navigator as any).connection ?? (navigator as any).mozConnection ?? (navigator as any).webkitConnection;
    if (conn) {
      const rtt = typeof conn.rtt === 'number' ? conn.rtt : undefined;
      const downlink = typeof conn.downlink === 'number' ? conn.downlink : undefined;
      const poorNetworkType = conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g';
      const highLatency = rtt !== undefined && rtt >= 400;
      const veryLowBandwidth = downlink !== undefined && downlink < 0.5;
      if (poorNetworkType || highLatency || veryLowBandwidth) return 'bad';

      const fastNetworkType = conn.effectiveType === '4g';
      const lowLatency = rtt === undefined || rtt <= 150;
      const highBandwidth = downlink === undefined || downlink >= 5;
      if (fastNetworkType && lowLatency && highBandwidth) return 'veryGood';
    }
    // Online browsers without speed information are shown as good, not assumed very good.
    return 'good';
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
import { formatPoints } from '@/lib/points';
import { useListCustomers, ListCustomersSortBy, ListCustomersSortDir, getListCustomersQueryKey } from '@workspace/api-client-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Search, UserPlus, QrCode, ArrowUpDown, Loader2, ChevronRight, History, Gauge, BarChart3, Wifi } from 'lucide-react';
import { cacheCustomers, getCachedCustomers, getOfflineActions, type OfflineAction } from '@/lib/offline-store';

export default function Dashboard() {
  const station = getStationSession();
  const [, setLocation] = useLocation();
  const netStatus = useNetworkStatus();

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortBy, setSortBy] = useState<ListCustomersSortBy>('points');
  const [sortDir, setSortDir] = useState<ListCustomersSortDir>('desc');
  const [cachedCustomers, setCachedCustomers] = useState<any[]>([]);
  const [offlineActions, setOfflineActions] = useState<OfflineAction[]>([]);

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

  useEffect(() => {
    if (!station?.stationId) return;
    void getCachedCustomers(station.stationId).then(setCachedCustomers).catch(() => {});
    const refreshOfflineActions = () => {
      void getOfflineActions(station.stationId).then(setOfflineActions).catch(() => {});
    };
    refreshOfflineActions();
    window.addEventListener('offline-queue-updated', refreshOfflineActions);
    return () => window.removeEventListener('offline-queue-updated', refreshOfflineActions);
  }, [station?.stationId]);

  useEffect(() => {
    if (!station?.stationId || !customers?.length) return;
    void cacheCustomers(customers as any, station.stationId).then(() => getCachedCustomers(station.stationId)).then(setCachedCustomers).catch(() => {});
  }, [customers, station?.stationId]);

  const offlineMatches = cachedCustomers
    .filter((customer) => {
      const term = debouncedSearch.trim().toLowerCase();
      return !term || customer.fullName.toLowerCase().includes(term) || customer.phone.includes(term);
    })
    .sort((a, b) => sortBy === 'name'
      ? (a.fullName.localeCompare(b.fullName) * (sortDir === 'asc' ? 1 : -1))
      : sortBy === 'phone'
        ? (a.phone.localeCompare(b.phone) * (sortDir === 'asc' ? 1 : -1))
        : ((Number(a.points) - Number(b.points)) * (sortDir === 'asc' ? 1 : -1)));
  const visibleCustomers = navigator.onLine ? (customers ?? offlineMatches) : offlineMatches;

  return (
    <div className="dashboard-page min-h-[100dvh] flex flex-col bg-background">
      {/* ── Sticky top bar (Facebook-style) ── */}
      <div className="dashboard-topbar sticky top-0 z-10 px-4 pt-4 pb-3 flex items-center justify-between bg-background rounded-b-[26px]">
        <div>
          <p className="dashboard-section-label text-[10px] font-extrabold uppercase tracking-[0.2em] text-primary">R1 Station</p>
          <p className="text-[21px] font-black text-foreground leading-tight mt-0.5">{station?.stationName || 'Loading...'}</p>
        </div>
        <div className="flex items-center gap-2">
          <div
            className="dashboard-network-indicator w-10 h-10 rounded-2xl flex items-center justify-center border border-white/40 bg-card transition-colors duration-500 shadow-xs"
            role="status"
            aria-label={
              netStatus === 'bad'
                ? navigator.onLine ? 'Bad internet connection' : 'No internet connection'
                : netStatus === 'good' ? 'Good internet connection' : 'Very good internet connection'
            }
            title={
              netStatus === 'bad'
                ? navigator.onLine ? 'Bad internet connection' : 'No internet connection'
                : netStatus === 'good' ? 'Good internet connection' : 'Very good internet connection'
            }
          >
            <Wifi
              className={`w-5 h-5 ${
                netStatus === 'bad'
                  ? 'text-red-600'
                  : netStatus === 'good'
                    ? 'text-yellow-600'
                    : 'text-emerald-600'
              }`}
              aria-hidden="true"
            />
          </div>
          <div
            className="neumorphic w-12 h-12 rounded-full flex items-center justify-center overflow-hidden cursor-pointer select-none border border-white/80"
            onClick={handleLogoTap}
            role="button"
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                handleLogoTap();
              }
            }}
          >
              <img src={`${import.meta.env.BASE_URL}r1-mobile-header-logo.png`} alt="R1 Loyalty" className="soft-icon-shadow w-9 h-9 object-contain" />
          </div>
        </div>
      </div>
      {/* ── Hero: Find / Scan card ── */}
      <div className="px-4 pt-5 pb-4">
        <div className="dashboard-main-action rounded-[28px] p-5 flex flex-col items-center gap-3.5">
          <p className="dashboard-section-label text-[10px] font-extrabold uppercase tracking-[0.18em] text-muted-foreground">Main Action</p>
          <Link href="/scan" className="dashboard-scan-link focus-visible:outline-primary">
            <div
              className="dashboard-scan-orb rounded-full flex flex-col items-center justify-center gap-1.5 transition-transform cursor-pointer"
            >
              <QrCode
                className="dashboard-scan-icon w-12 h-12 text-primary"
              />
              <span className="text-sm font-extrabold tracking-wide text-foreground">
                Find / Scan
              </span>
            </div>
          </Link>
        </div>
      </div>
      {/* ── Shortcuts card (4 actions) — pure neumorphic / soft UI icons ── */}
      <div className="px-4 pb-4">
        <div className="dashboard-shortcuts rounded-[26px] px-2 py-3 grid grid-cols-4 gap-1">
          {([
            {
              href: '/customers/new',
              icon: <UserPlus
                className="soft-icon-shadow w-5 h-5"
                style={{ color: 'var(--muted-foreground)', opacity: 0.78 }}
              />,
              label: 'Add\nCustomer',
            },
            {
              href: '/transactions',
              icon: <History
                className="soft-icon-shadow w-5 h-5"
                style={{ color: 'var(--muted-foreground)', opacity: 0.78 }}
              />,
              label: 'History',
            },
            {
              href: '/fuel-level',
              icon: <Gauge
                className="soft-icon-shadow w-5 h-5"
                style={{ color: 'var(--muted-foreground)', opacity: 0.78 }}
              />,
              label: 'Fuel\nLevel',
            },
            {
              href: '/performance',
              icon: <BarChart3
                className="soft-icon-shadow w-5 h-5"
                style={{ color: 'var(--muted-foreground)', opacity: 0.78 }}
              />,
              label: 'Performance',
            },
          ]).map((item) => (
            <Link key={item.href} href={item.href}>
              <div className="dashboard-shortcut flex flex-col items-center justify-center gap-1.5 py-2 px-1 active:opacity-80 transition-opacity cursor-pointer">
                {/* Raised neumorphic pad — same surface as background, lifted by dual shadows */}
                <div className="dashboard-shortcut-pad rounded-[17px] flex items-center justify-center">
                  {item.icon}
                </div>
                <span className="text-[10px] font-extrabold text-foreground text-center leading-tight whitespace-pre-line">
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
      <div className="dashboard-search-wrap px-4 pb-3 relative">
        <Search className="absolute left-8 top-1/2 -translate-y-1/2 w-5 h-5 text-primary z-[1]" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="dashboard-search-input w-full h-[52px] pl-12 pr-4 rounded-full neumorphic-inset border-none bg-background text-sm font-semibold placeholder:text-muted-foreground/70"
          placeholder="Search name or phone..."
        />
      </div>
      {/* ── Customers section ── */}
      <div className="flex-1 flex flex-col px-4">
        {!navigator.onLine && (
          <p className="mb-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
            Offline: showing only customers previously loaded on this device. Their displayed point balances may be out of date.
          </p>
        )}
        {offlineActions.length > 0 && (
          <div className="neumorphic mb-3 rounded-2xl p-4" role="status">
            <p className="font-bold text-foreground">
              {offlineActions.length} offline earn{offlineActions.length === 1 ? '' : 's'}
              {offlineActions.some(action => action.kind === 'earn' && action.status === 'needs_attention') ? ' need attention' : ''}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Pending earns sync automatically when the connection returns. Points are not added until the server confirms them.
            </p>
            <ul className="mt-2 space-y-2">
              {offlineActions.map(action => (
                <li key={action.id} className="border-t border-border/60 pt-2 text-xs">
                  <span className={action.status === 'needs_attention' ? 'font-semibold text-destructive' : 'font-semibold text-foreground'}>
                    {action.status === 'needs_attention' ? 'Needs attention' : 'Waiting to sync'}
                  </span>
                  {action.lastError && <p className="mt-1 text-destructive">{action.lastError}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex justify-between items-center py-2.5">
          <h3 className="font-black text-lg text-foreground">Customers</h3>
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
          {isLoading && navigator.onLine && !cachedCustomers.length ? (
            <>
              {Array.from({ length: 6 }).map((_, i) => <CustomerSkeleton key={i} />)}
            </>
          ) : visibleCustomers.length === 0 ? (
            <div className="text-center p-8 text-muted-foreground">
              {navigator.onLine ? 'No customers found.' : 'No previously loaded customers are available offline.'}
            </div>
          ) : (
            visibleCustomers.map((c: any) => (
              <Link key={c.id} href={`/customers/${c.id}`}>
                <div className="dashboard-customer-row rounded-[21px] px-4 py-3.5 flex items-center justify-between active:neumorphic-inset transition-all cursor-pointer">
                  <div className="flex items-center gap-3">
                    {/* Avatar with gradient circle */}
                    <div className="dashboard-customer-avatar w-12 h-12 rounded-full bg-primary flex items-center justify-center shrink-0 primary-glow">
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
                      <div className="dashboard-points-well text-right">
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
