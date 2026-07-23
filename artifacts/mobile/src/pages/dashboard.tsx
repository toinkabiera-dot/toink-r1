import { useState, useEffect } from 'react';
import { Link, useLocation } from 'wouter';
import { getStationSession } from '@/lib/session';
import { useListCustomers, ListCustomersSortBy, ListCustomersSortDir, getListCustomersQueryKey } from '@workspace/api-client-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Search, UserPlus, QrCode, ArrowUpDown, Loader2, ChevronRight, History, Gauge, BarChart3 } from 'lucide-react';

export default function Dashboard() {
  const station = getStationSession();
  const [, setLocation] = useLocation();
  
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortBy, setSortBy] = useState<ListCustomersSortBy>('points');
  const [sortDir, setSortDir] = useState<ListCustomersSortDir>('desc');

  useEffect(() => {
    const handler = setTimeout(() => setDebouncedSearch(search), 500);
    return () => clearTimeout(handler);
  }, [search]);

  const { data: customers, isLoading } = useListCustomers(
    station?.stationId ?? 0,
    { search: debouncedSearch, sortBy, sortDir } as any,
    { query: { enabled: !!station?.stationId, queryKey: getListCustomersQueryKey ? getListCustomersQueryKey(station?.stationId ?? 0, { search: debouncedSearch, sortBy, sortDir } as any) : undefined } as any }
  );

  // We should pass params correctly:
  // The hook signature: useListCustomers(stationId, { params: { search, sortBy, sortDir }, query: ... })
  // Let's rely on the generated hook signature.
  // Assuming it is `useListCustomers(stationId, { search, sortBy, sortDir }, options?)` or similar
  // Let's use the standard Orval pattern which is usually `useListCustomers(id, params, queryOptions)`
  
  return (
    <div className="min-h-[100dvh] flex flex-col p-4 space-y-6">
      <div className="flex items-center justify-between mt-4">
        <div>
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">STATION</h2>
          <h1 className="text-2xl font-bold text-foreground">{station?.stationName || 'Loading...'}</h1>
        </div>
        <img src="/r1-logo.png" alt="R1 Loyalty" className="w-12 h-12 object-contain drop-shadow-md" />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Link href="/customers/new" className="flex flex-col items-center justify-center p-6 neumorphic text-foreground active:neumorphic-inset transition-all">
          <UserPlus className="w-8 h-8 mb-2 text-primary" />
          <span className="font-semibold text-sm">Add Customer</span>
        </Link>
        <Link href="/scan" className="flex flex-col items-center justify-center p-6 neumorphic text-foreground active:neumorphic-inset transition-all">
          <QrCode className="w-8 h-8 mb-2 text-primary" />
          <span className="font-semibold text-sm">Find / Scan</span>
        </Link>
        <Link href="/transactions" className="col-span-2 flex items-center justify-center gap-3 p-5 neumorphic text-foreground active:neumorphic-inset transition-all">
          <History className="w-7 h-7 text-primary" />
          <span className="font-semibold text-base">Transaction History</span>
        </Link>
        <Link href="/fuel-level" className="col-span-2 flex items-center justify-center gap-3 p-5 neumorphic text-foreground active:neumorphic-inset transition-all">
          <Gauge className="w-7 h-7 text-primary" />
          <span className="font-semibold text-base">Fuel Level</span>
        </Link>
        <Link href="/performance" className="col-span-2 flex items-center justify-center gap-3 p-5 neumorphic text-foreground active:neumorphic-inset transition-all">
          <BarChart3 className="w-7 h-7 text-primary" />
          <span className="font-semibold text-base">Station Performance</span>
        </Link>
      </div>
      <div className="flex-1 flex flex-col space-y-4">
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
          <Input 
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-14 pl-12 pr-4 rounded-2xl neumorphic-inset border-none bg-background text-lg placeholder:text-muted-foreground/50"
            placeholder="Search name or phone..."
          />
        </div>

        <div className="flex justify-between items-center px-2">
          <h3 className="font-bold text-lg text-foreground">Customers</h3>
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setSortDir(d => d === 'asc' ? 'desc' : 'asc')}>
            <ArrowUpDown className="w-4 h-4 mr-2" />
            Sort
          </Button>
        </div>

        <div className="space-y-4 pb-8">
          {isLoading ? (
            <div className="flex justify-center p-8">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : customers?.length === 0 ? (
            <div className="text-center p-8 text-muted-foreground">No customers found.</div>
          ) : (
            customers?.map((c: any) => (
              <Link 
                key={c.id} 
                href={`/customers/${c.id}`}
                className="flex items-center justify-between p-5 neumorphic active:neumorphic-inset transition-all"
              >
                <div>
                  <div className="font-bold text-foreground text-lg">{c.fullName}</div>
                  <div className="text-sm text-muted-foreground">{c.phone}</div>
                </div>
                <div className="flex items-center">
                  <div className="text-right mr-4">
                    <div className="font-bold text-primary text-xl">{c.points}</div>
                    <div className="text-xs text-muted-foreground uppercase font-semibold">PTS</div>
                  </div>
                  <ChevronRight className="w-6 h-6 text-muted-foreground" />
                </div>
              </Link>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
