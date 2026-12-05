//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState } from 'react';
import { useLocation } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { getStationSession } from '@/lib/session';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ArrowLeft, TrendingUp, TrendingDown, Minus, Loader2, BarChart3, CalendarDays, Users, User } from 'lucide-react';

interface PerformanceSummary {
  totalPointsGiven: number;
  totalPointsRedeemed: number;
  netPoints: number;
  totalTransactions: number;
  earnCount: number;
  redeemCount: number;
}

interface PeriodRow {
  pointsGiven: number;
  pointsRedeemed: number;
  netPoints: number;
  transactionCount: number;
}

interface DailyRow extends PeriodRow { date: string; }
interface MonthlyRow extends PeriodRow { month: string; }

interface PerformanceData {
  stationId: number;
  filters: { dateFrom: string | null; dateTo: string | null; staffId: number | null; customerId: number | null };
  summary: PerformanceSummary;
  daily: DailyRow[];
  monthly: MonthlyRow[];
}

async function fetchPerformance(
  stationId: number,
  token: string,
  params: { dateFrom?: string; dateTo?: string }
): Promise<PerformanceData> {
  const qs = new URLSearchParams();
  if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
  if (params.dateTo) qs.set('dateTo', params.dateTo);

  const res = await fetch(`/api/stations/${stationId}/performance?${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('Failed to load performance data');
  const data: unknown = await res.json();
  if (
    !data ||
    typeof data !== 'object' ||
    !('summary' in data) ||
    !data.summary ||
    typeof data.summary !== 'object' ||
    !('daily' in data) ||
    !Array.isArray(data.daily) ||
    !('monthly' in data) ||
    !Array.isArray(data.monthly)
  ) {
    throw new Error('Invalid performance response');
  }
  return data as PerformanceData;
}

function StatCard({ label, value, icon: Icon, accent }: {
  label: string;
  value: number | string;
  icon: React.ElementType;
  accent?: 'green' | 'red' | 'neutral';
}) {
  const colorClass =
    accent === 'green' ? 'text-primary' :
    accent === 'red' ? 'text-destructive' :
    'text-foreground';

  return (
    <div className="neumorphic rounded-2xl p-4 flex flex-col gap-1">
      <div className="flex items-center gap-2 text-muted-foreground text-xs font-semibold uppercase tracking-wider">
        <Icon className="w-4 h-4" />
        {label}
      </div>
      <div className={`text-2xl font-black ${colorClass}`}>{typeof value === 'number' ? value.toLocaleString() : value}</div>
    </div>
  );
}

function fmt(dateStr: string) {
  return new Date(dateStr).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
}
function fmtMonth(dateStr: string) {
  return new Date(dateStr).toLocaleDateString('en-PH', { month: 'long', year: 'numeric' });
}

export default function StationPerformance() {
  const [, setLocation] = useLocation();
  const station = getStationSession();

  const today = new Date().toISOString().slice(0, 10);
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const [dateFrom, setDateFrom] = useState(thirtyDaysAgo);
  const [dateTo, setDateTo] = useState(today);
  const [activeTab, setActiveTab] = useState<'daily' | 'monthly'>('daily');

  const { data, isLoading, error } = useQuery<PerformanceData>({
    queryKey: ['performance', station?.stationId, dateFrom, dateTo],
    queryFn: () => fetchPerformance(station!.stationId, station!.token, { dateFrom, dateTo }),
    enabled: !!station,
  });

  if (!station) {
    setLocation('/login');
    return null;
  }

  return (
    <div className="min-h-[100dvh] flex flex-col p-4">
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
          <h1 className="text-xl font-bold text-foreground">Station Performance</h1>
          <p className="text-sm text-muted-foreground">{station.stationName}</p>
        </div>
      </div>

      {/* Date filters */}
      <div className="neumorphic rounded-2xl p-4 mb-6 space-y-3">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
          <CalendarDays className="w-4 h-4" /> Date Range
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">From</label>
            <Input
              type="date"
              value={dateFrom}
              onChange={e => setDateFrom(e.target.value)}
              className="h-11 rounded-xl neumorphic-inset border-none bg-background text-sm"
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">To</label>
            <Input
              type="date"
              value={dateTo}
              onChange={e => setDateTo(e.target.value)}
              className="h-11 rounded-xl neumorphic-inset border-none bg-background text-sm"
            />
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-10 h-10 animate-spin text-primary" />
        </div>
      ) : error ? (
        <div className="flex-1 flex items-center justify-center text-muted-foreground text-center p-8">
          Could not load performance data. Please try again.
        </div>
      ) : data ? (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 gap-4 mb-6">
            <StatCard label="Points Given" value={data.summary.totalPointsGiven} icon={TrendingUp} accent="green" />
            <StatCard label="Points Redeemed" value={data.summary.totalPointsRedeemed} icon={TrendingDown} accent="red" />
            <StatCard label="Net Points" value={data.summary.netPoints} icon={Minus} accent={data.summary.netPoints >= 0 ? 'green' : 'red'} />
            <StatCard label="Transactions" value={data.summary.totalTransactions} icon={BarChart3} />
          </div>

          <div className="grid grid-cols-2 gap-4 mb-6">
            <StatCard label="Earn Txns" value={data.summary.earnCount} icon={TrendingUp} accent="green" />
            <StatCard label="Redeem Txns" value={data.summary.redeemCount} icon={TrendingDown} accent="red" />
          </div>

          {/* Tab toggle */}
          <div className="grid grid-cols-2 gap-2 mb-4">
            {(['daily', 'monthly'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`h-11 rounded-2xl font-semibold capitalize transition-all ${
                  activeTab === tab
                    ? 'bg-primary text-primary-foreground primary-glow'
                    : 'neumorphic text-muted-foreground'
                }`}
              >
                {tab === 'daily' ? 'Daily' : 'Monthly'}
              </button>
            ))}
          </div>

          {/* Breakdown table */}
          <div className="space-y-3 pb-8">
            {activeTab === 'daily' ? (
              data.daily.length === 0 ? (
                <div className="text-center text-muted-foreground p-8">No transactions in this period.</div>
              ) : (
                [...data.daily].reverse().map((row, i) => (
                  <div key={i} className="neumorphic rounded-2xl p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-bold text-foreground text-sm">{fmt(row.date)}</span>
                      <span className="text-xs text-muted-foreground">{row.transactionCount} txns</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div>
                        <div className="text-primary font-bold">+{row.pointsGiven}</div>
                        <div className="text-xs text-muted-foreground">Given</div>
                      </div>
                      <div>
                        <div className="text-destructive font-bold">-{row.pointsRedeemed}</div>
                        <div className="text-xs text-muted-foreground">Redeemed</div>
                      </div>
                      <div>
                        <div className={`font-bold ${row.netPoints >= 0 ? 'text-primary' : 'text-destructive'}`}>
                          {row.netPoints >= 0 ? '+' : ''}{row.netPoints}
                        </div>
                        <div className="text-xs text-muted-foreground">Net</div>
                      </div>
                    </div>
                  </div>
                ))
              )
            ) : (
              data.monthly.length === 0 ? (
                <div className="text-center text-muted-foreground p-8">No transactions in this period.</div>
              ) : (
                [...data.monthly].reverse().map((row, i) => (
                  <div key={i} className="neumorphic rounded-2xl p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-bold text-foreground text-sm">{fmtMonth(row.month)}</span>
                      <span className="text-xs text-muted-foreground">{row.transactionCount} txns</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div>
                        <div className="text-primary font-bold">+{row.pointsGiven}</div>
                        <div className="text-xs text-muted-foreground">Given</div>
                      </div>
                      <div>
                        <div className="text-destructive font-bold">-{row.pointsRedeemed}</div>
                        <div className="text-xs text-muted-foreground">Redeemed</div>
                      </div>
                      <div>
                        <div className={`font-bold ${row.netPoints >= 0 ? 'text-primary' : 'text-destructive'}`}>
                          {row.netPoints >= 0 ? '+' : ''}{row.netPoints}
                        </div>
                        <div className="text-xs text-muted-foreground">Net</div>
                      </div>
                    </div>
                  </div>
                ))
              )
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
