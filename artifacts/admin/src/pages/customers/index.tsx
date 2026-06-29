import { useState } from "react";
import { Layout } from "@/components/layout";
import { 
  useListCustomers, 
  getListCustomersQueryKey,
  ListCustomersSortBy,
  ListCustomersSortDir,
  useListStations,
  getListStationsQueryKey
} from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Search, Users, ArrowDownAZ, ArrowUpZA, ArrowDown10, ArrowUp01, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export default function Customers() {
  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState<ListCustomersSortBy>("points");
  const [sortDir, setSortDir] = useState<ListCustomersSortDir>("desc");

  // Debounced search could be added here, but for now we'll pass it directly
  // The API spec doesn't require search parameter, but we have it in ListCustomersParams
  const { data: customers, isLoading: loadingCustomers } = useListCustomers({
    query: { 
      queryKey: [{...getListCustomersQueryKey(), search: searchTerm, sortBy, sortDir}]
    }
  });

  const { data: stations } = useListStations({
    query: { queryKey: getListStationsQueryKey() }
  });

  const toggleSort = (column: ListCustomersSortBy) => {
    if (sortBy === column) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortBy(column);
      setSortDir("desc"); // Default to desc when switching to points, asc for others ideally
    }
  };

  const getStationName = (stationId: number) => {
    return stations?.find(s => s.id === stationId)?.name || `Station ${stationId}`;
  };

  return (
    <Layout>
      <div className="flex flex-col gap-8">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Customers</h1>
          <p className="text-muted-foreground mt-1">Network-wide member directory</p>
        </div>

        <div className="neumorphic p-6 flex flex-col gap-6">
          <div className="relative max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground w-5 h-5" />
            <Input 
              placeholder="Search by name or phone number..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="neumorphic-inset border-none h-14 pl-12 rounded-2xl bg-background"
            />
          </div>

          <div className="overflow-x-auto pb-4">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-muted-foreground uppercase tracking-wider bg-background/50 rounded-xl">
                <tr>
                  <th className="px-6 py-4 rounded-l-xl">
                    <Button variant="ghost" onClick={() => toggleSort("name")} className="font-bold -ml-4 hover:bg-background h-8">
                      Customer 
                      {sortBy === "name" && (sortDir === "asc" ? <ArrowDownAZ className="ml-2 w-4 h-4" /> : <ArrowUpZA className="ml-2 w-4 h-4" />)}
                    </Button>
                  </th>
                  <th className="px-6 py-4">Contact</th>
                  <th className="px-6 py-4">Home Station</th>
                  <th className="px-6 py-4">
                    <Button variant="ghost" onClick={() => toggleSort("points")} className="font-bold -ml-4 hover:bg-background h-8">
                      Loyalty Points
                      {sortBy === "points" && (sortDir === "desc" ? <ArrowDown10 className="ml-2 w-4 h-4" /> : <ArrowUp01 className="ml-2 w-4 h-4" />)}
                    </Button>
                  </th>
                  <th className="px-6 py-4 rounded-r-xl text-right">Registered</th>
                </tr>
              </thead>
              <tbody>
                {loadingCustomers ? (
                  Array(8).fill(0).map((_, i) => (
                    <tr key={i} className="border-b border-badge-outline"><td colSpan={5} className="p-4"><Skeleton className="h-10 w-full" /></td></tr>
                  ))
                ) : customers?.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-16 text-center text-muted-foreground">
                      <Users className="w-12 h-12 mx-auto mb-4 opacity-20" />
                      <p className="text-lg">No customers found</p>
                      {searchTerm && <p className="text-sm mt-1">Try adjusting your search criteria</p>}
                    </td>
                  </tr>
                ) : (
                  customers?.map(customer => (
                    <tr key={customer.id} className="border-b border-badge-outline last:border-0 hover:bg-background/40 transition-colors">
                      <td className="px-6 py-5">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full neumorphic-inset flex items-center justify-center text-primary font-bold">
                            {customer.fullName.charAt(0).toUpperCase()}
                          </div>
                          <p className="font-bold text-foreground text-base">{customer.fullName}</p>
                        </div>
                      </td>
                      <td className="px-6 py-5">
                        <p className="font-mono text-muted-foreground">{customer.phone}</p>
                      </td>
                      <td className="px-6 py-5">
                        <Badge variant="outline" className="border-badge-outline bg-background">
                          {getStationName(customer.stationId)}
                        </Badge>
                      </td>
                      <td className="px-6 py-5">
                        <div className="flex items-center gap-2">
                          <span className="text-lg font-bold text-primary">{customer.points.toLocaleString()}</span>
                          <span className="text-xs text-muted-foreground font-semibold">PTS</span>
                        </div>
                      </td>
                      <td className="px-6 py-5 text-right text-muted-foreground">
                        {new Date(customer.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
                        <QrCode className="w-4 h-4 ml-3 inline-block text-primary/50" />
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
