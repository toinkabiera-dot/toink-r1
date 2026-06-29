import { useState, useMemo } from "react";
import { Layout } from "@/components/layout";
import {
  useListAdminCustomers,
  getListAdminCustomersQueryKey,
  useListStations,
  getListStationsQueryKey,
  ListAdminCustomersSortBy,
  ListAdminCustomersSortDir,
} from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Search,
  Users,
  ArrowDownAZ,
  ArrowUpZA,
  ArrowDown10,
  ArrowUp01,
  ChevronDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export default function Customers() {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedStationId, setSelectedStationId] = useState<number | undefined>(undefined);
  const [sortBy, setSortBy] = useState<ListAdminCustomersSortBy>("name");
  const [sortDir, setSortDir] = useState<ListAdminCustomersSortDir>("asc");
  const [stationDropdownOpen, setStationDropdownOpen] = useState(false);

  const params = useMemo(() => ({
    ...(selectedStationId !== undefined ? { stationId: selectedStationId } : {}),
    ...(searchTerm ? { search: searchTerm } : {}),
    sortBy,
    sortDir,
  }), [selectedStationId, searchTerm, sortBy, sortDir]);

  const { data: customers, isLoading } = useListAdminCustomers(params, {
    query: {
      queryKey: getListAdminCustomersQueryKey(params),
      refetchInterval: 30000,
    },
  });

  const { data: stations } = useListStations({
    query: { queryKey: getListStationsQueryKey() },
  });

  const selectedStation = stations?.find(s => s.id === selectedStationId);

  const toggleSort = (col: ListAdminCustomersSortBy) => {
    if (sortBy === col) {
      setSortDir(d => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir(col === "points" ? "desc" : "asc");
    }
  };

  const SortIcon = ({ col }: { col: ListAdminCustomersSortBy }) => {
    if (sortBy !== col) return null;
    if (col === "points") {
      return sortDir === "desc"
        ? <ArrowDown10 className="ml-1 w-3.5 h-3.5 inline text-primary" />
        : <ArrowUp01 className="ml-1 w-3.5 h-3.5 inline text-primary" />;
    }
    return sortDir === "asc"
      ? <ArrowDownAZ className="ml-1 w-3.5 h-3.5 inline text-primary" />
      : <ArrowUpZA className="ml-1 w-3.5 h-3.5 inline text-primary" />;
  };

  const thClass = "px-4 py-3 text-xs font-bold text-muted-foreground uppercase tracking-wider whitespace-nowrap";
  const tdClass = "px-4 py-4 whitespace-nowrap";

  return (
    <Layout>
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Customers</h1>
          <p className="text-muted-foreground mt-1">Network-wide member directory</p>
        </div>

        {/* Filters */}
        <div className="neumorphic p-5 flex flex-col sm:flex-row gap-4 items-start sm:items-center">
          {/* Station filter */}
          <div className="relative">
            <button
              onClick={() => setStationDropdownOpen(o => !o)}
              className="flex items-center gap-2 h-12 px-5 rounded-2xl neumorphic text-sm font-semibold text-foreground min-w-[180px] justify-between"
            >
              <span>{selectedStation ? selectedStation.name : "All Stations"}</span>
              <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${stationDropdownOpen ? "rotate-180" : ""}`} />
            </button>
            {stationDropdownOpen && (
              <div className="absolute top-14 left-0 z-50 neumorphic rounded-2xl overflow-hidden min-w-[200px] py-2 bg-background">
                <button
                  onClick={() => { setSelectedStationId(undefined); setStationDropdownOpen(false); }}
                  className={`w-full text-left px-5 py-3 text-sm font-semibold hover:bg-primary/10 transition-colors ${selectedStationId === undefined ? "text-primary" : "text-foreground"}`}
                >
                  All Stations
                </button>
                {stations?.map(station => (
                  <button
                    key={station.id}
                    onClick={() => { setSelectedStationId(station.id); setStationDropdownOpen(false); }}
                    className={`w-full text-left px-5 py-3 text-sm font-semibold hover:bg-primary/10 transition-colors ${selectedStationId === station.id ? "text-primary" : "text-foreground"}`}
                  >
                    {station.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Search */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground w-4 h-4" />
            <Input
              placeholder="Search name, phone, QR ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="neumorphic-inset border-none h-12 pl-11 rounded-2xl bg-background text-sm"
            />
          </div>

          {/* Count badge */}
          {!isLoading && customers && (
            <span className="text-sm font-semibold text-muted-foreground ml-auto">
              {customers.length} member{customers.length !== 1 ? "s" : ""}
            </span>
          )}
        </div>

        {/* Table */}
        <div className="neumorphic p-0 overflow-hidden rounded-3xl">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-border/50">
                <tr className="bg-background/40">
                  <th className={`${thClass} rounded-tl-3xl`}>QR ID</th>
                  <th className={thClass}>
                    <button onClick={() => toggleSort("phone")} className="flex items-center gap-1 hover:text-foreground transition-colors">
                      Phone Number <SortIcon col="phone" />
                    </button>
                  </th>
                  <th className={thClass}>
                    <button onClick={() => toggleSort("name")} className="flex items-center gap-1 hover:text-foreground transition-colors">
                      Customer Name <SortIcon col="name" />
                    </button>
                  </th>
                  <th className={thClass}>
                    <button onClick={() => toggleSort("points")} className="flex items-center gap-1 hover:text-foreground transition-colors">
                      Total Points <SortIcon col="points" />
                    </button>
                  </th>
                  <th className={thClass}>Points Added Today</th>
                  <th className={thClass}>Staff (Today)</th>
                  <th className={`${thClass} rounded-tr-3xl`}>Station</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  Array(6).fill(0).map((_, i) => (
                    <tr key={i} className="border-b border-border/30">
                      {Array(7).fill(0).map((_, j) => (
                        <td key={j} className={tdClass}>
                          <Skeleton className="h-5 w-full max-w-[120px]" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : customers?.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-20 text-center">
                      <Users className="w-10 h-10 mx-auto mb-3 text-muted-foreground/30" />
                      <p className="text-muted-foreground font-semibold">No customers found</p>
                      {(searchTerm || selectedStationId !== undefined) && (
                        <p className="text-xs text-muted-foreground mt-1">Try adjusting your filters</p>
                      )}
                    </td>
                  </tr>
                ) : (
                  customers?.map((customer, idx) => (
                    <tr
                      key={customer.id}
                      className={`border-b border-border/30 last:border-0 hover:bg-primary/5 transition-colors ${idx % 2 === 0 ? "" : "bg-background/20"}`}
                    >
                      {/* QR ID */}
                      <td className={tdClass}>
                        <span className="font-mono text-xs bg-background px-2 py-1 rounded-lg text-muted-foreground border border-border/50">
                          {customer.qrCode}
                        </span>
                      </td>

                      {/* Phone */}
                      <td className={tdClass}>
                        <span className="font-mono text-sm text-foreground">{customer.phone}</span>
                      </td>

                      {/* Customer Name */}
                      <td className={tdClass}>
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full neumorphic-inset flex items-center justify-center text-primary font-bold text-sm shrink-0">
                            {customer.fullName.charAt(0).toUpperCase()}
                          </div>
                          <span className="font-semibold text-foreground">{customer.fullName}</span>
                        </div>
                      </td>

                      {/* Total Points */}
                      <td className={tdClass}>
                        <div className="flex items-baseline gap-1">
                          <span className="text-lg font-black text-primary">{customer.points.toLocaleString()}</span>
                          <span className="text-xs text-muted-foreground font-semibold">pts</span>
                        </div>
                      </td>

                      {/* Points Added Today */}
                      <td className={tdClass}>
                        {customer.pointsAddedToday > 0 ? (
                          <span className="inline-flex items-center gap-1 text-sm font-bold text-emerald-600 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                            +{customer.pointsAddedToday}
                          </span>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </td>

                      {/* Staff Today */}
                      <td className={tdClass}>
                        {customer.staffToday ? (
                          <span className="text-sm font-medium text-foreground">{customer.staffToday}</span>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </td>

                      {/* Station */}
                      <td className={tdClass}>
                        <Badge variant="outline" className="border-border bg-background text-xs font-semibold">
                          {customer.stationName}
                        </Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Layout>
  );
}
