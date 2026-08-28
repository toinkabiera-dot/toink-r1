//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useMemo } from 'react';
import { useLocation } from 'wouter';
import { getStationSession } from '@/lib/session';
import { useGetStationTransactions, getGetStationTransactionsQueryKey } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Loader2, History, ChevronDown } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { formatPoints } from '@/lib/points';

type QuickRange = 'today' | 'yesterday' | '7days' | 'custom';

function toISODate(d: Date): string {
  return d.toISOString().split('T')[0];
}

function formatDateTime(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  const date = d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
  const time = d.toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit', hour12: true });
  return { date, time };
}

export default function TransactionHistory() {
  const [, setLocation] = useLocation();
  const station = getStationSession();

  const today = new Date();
  const defaultFrom = new Date(today);
  defaultFrom.setDate(today.getDate() - 6);

  const [quickRange, setQuickRange] = useState<QuickRange>('7days');
  const [customFrom, setCustomFrom] = useState(toISODate(defaultFrom));
  const [customTo, setCustomTo] = useState(toISODate(today));
  const [showDropdown, setShowDropdown] = useState(false);

  const { dateFrom, dateTo } = useMemo(() => {
    const t = new Date();
    const yesterday = new Date(t);
    yesterday.setDate(t.getDate() - 1);
    const sevenDaysAgo = new Date(t);
    sevenDaysAgo.setDate(t.getDate() - 6);

    if (quickRange === 'today') {
      return { dateFrom: toISODate(t), dateTo: toISODate(t) };
    } else if (quickRange === 'yesterday') {
      return { dateFrom: toISODate(yesterday), dateTo: toISODate(yesterday) };
    } else if (quickRange === '7days') {
      return { dateFrom: toISODate(sevenDaysAgo), dateTo: toISODate(t) };
    } else {
      return { dateFrom: customFrom, dateTo: customTo };
    }
  }, [quickRange, customFrom, customTo]);

  const params = useMemo(() => ({
    limit: 500,
    dateFrom,
    dateTo,
  }), [dateFrom, dateTo]);

  const { data: transactions, isLoading } = useGetStationTransactions(
    station?.stationId ?? 0,
    params,
    {
      query: {
        enabled: !!station?.stationId,
        queryKey: getGetStationTransactionsQueryKey(station?.stationId ?? 0, params),
        refetchInterval: 30000,
      },
    }
  );

  const quickLabels: Record<QuickRange, string> = {
    today: 'Today',
    yesterday: 'Yesterday',
    '7days': 'Last 7 Days',
    custom: 'Custom Range',
  };

  return (
    <div className="min-h-[100dvh] flex flex-col p-4 pb-8">
      {/* Header */}
      <div className="flex items-center mb-6 mt-4">
        <Button
          variant="ghost"
          onClick={() => setLocation('/dashboard')}
          className="mr-4 w-12 h-12 rounded-full neumorphic text-foreground active:neumorphic-inset"
        >
          <ArrowLeft className="w-6 h-6" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold text-foreground">Transaction History</h1>
          <p className="text-xs text-muted-foreground">{station?.stationName}</p>
        </div>
      </div>

      {/* Date filter */}
      <div className="neumorphic rounded-2xl p-4 mb-5 space-y-3">
        {/* Quick range dropdown */}
        <div className="relative">
          <button
            onClick={() => setShowDropdown(o => !o)}
            className="w-full flex items-center justify-between h-12 px-5 rounded-xl neumorphic text-sm font-semibold text-foreground"
          >
            <span>{quickLabels[quickRange]}</span>
            <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${showDropdown ? 'rotate-180' : ''}`} />
          </button>
          {showDropdown && (
            <div className="absolute top-14 left-0 right-0 z-50 neumorphic rounded-2xl overflow-hidden py-2 bg-background">
              {(['today', 'yesterday', '7days', 'custom'] as QuickRange[]).map(r => (
                <button
                  key={r}
                  onClick={() => { setQuickRange(r); setShowDropdown(false); }}
                  className={`w-full text-left px-5 py-3 text-sm font-semibold hover:bg-primary/10 transition-colors ${quickRange === r ? 'text-primary' : 'text-foreground'}`}
                >
                  {quickLabels[r]}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Custom date inputs */}
        {quickRange === 'custom' && (
          <div className="flex gap-3">
            <div className="flex-1">
              <label className="text-xs text-muted-foreground font-semibold mb-1 block px-1">From</label>
              <input
                type="date"
                value={customFrom}
                onChange={e => setCustomFrom(e.target.value)}
                className="w-full h-11 rounded-xl neumorphic-inset border-none bg-background px-4 text-sm text-foreground font-medium focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div className="flex-1">
              <label className="text-xs text-muted-foreground font-semibold mb-1 block px-1">To</label>
              <input
                type="date"
                value={customTo}
                onChange={e => setCustomTo(e.target.value)}
                className="w-full h-11 rounded-xl neumorphic-inset border-none bg-background px-4 text-sm text-foreground font-medium focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>
        )}

        {/* Count summary */}
        {!isLoading && transactions && (
          <p className="text-xs text-muted-foreground text-right font-semibold px-1">
            {transactions.length} transaction{transactions.length !== 1 ? 's' : ''}
          </p>
        )}
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="space-y-3">
          {Array(5).fill(0).map((_, i) => (
            <div key={i} className="neumorphic rounded-2xl p-4 space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </div>
      ) : transactions?.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 py-16">
          <History className="w-12 h-12 text-muted-foreground/30" />
          <p className="text-muted-foreground font-semibold">No transactions in this period</p>
        </div>
      ) : (
        <div className="space-y-3">
          {transactions?.map(tx => {
            const isEarn = tx.type === 'earn';
            const pts = tx.pointsEarned;
            const { date, time } = formatDateTime(tx.createdAt);
            return (
              <div
                key={tx.id}
                className="neumorphic rounded-2xl p-4 flex items-start justify-between gap-3"
              >
                {/* Left: customer info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="font-bold text-foreground text-base leading-tight truncate">
                      {tx.customerName ?? '—'}
                    </span>
                    <span
                      className={`shrink-0 text-sm font-black ${isEarn ? 'text-emerald-600' : 'text-destructive'}`}
                    >
                      {isEarn ? `+${formatPoints(pts)}` : formatPoints(pts)}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    <span className="font-mono">{tx.customerPhone ?? '—'}</span>
                    {tx.customerQrCode && (
                      <span className="font-mono opacity-70">{tx.customerQrCode}</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 mt-1.5 text-xs text-muted-foreground">
                    <span className="font-semibold">
                      Staff: <span className="text-foreground">{tx.staffName ?? '—'}</span>
                    </span>
                    <span className="opacity-40">·</span>
                    <span>{date}</span>
                    <span className="opacity-40">·</span>
                    <span>{time}</span>
                  </div>
                </div>

                {/* Right: type badge */}
                <div className="shrink-0">
                  <span
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold uppercase tracking-wide ${
                      isEarn
                        ? 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                        : 'bg-red-50 text-red-600 border border-red-200'
                    }`}
                  >
                    {isEarn ? 'Earn' : 'Redeem'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
