import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { Layout } from "@/components/layout";
import { useAuth } from "@/lib/auth";
import { 
  useListStations, 
  getListStationsQueryKey,
  useGetStationsSummary,
  getGetStationsSummaryQueryKey,
  useCreateStation,
  useUpdateStation,
  useDeleteStation,
  Station,
  StationInput
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { Plus, Search, Edit2, Trash2, ChevronRight, Store } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export default function Stations() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const { isMaster, permissions, allowedStations: allowedStationIds } = useAuth();
  
  // Modals state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [selectedStation, setSelectedStation] = useState<Station | null>(null);

  // Form states
  const [formData, setFormData] = useState<StationInput>({ name: "", username: "", password: "" });

  const { data: allStations, isLoading: loadingStations } = useListStations({
    query: { queryKey: getListStationsQueryKey() }
  });

  // Sub-accounts only see their assigned stations
  const stations = useMemo(() =>
    !isMaster && allowedStationIds.length > 0
      ? (allStations ?? []).filter(s => allowedStationIds.includes(s.id))
      : allStations,
    [allStations, isMaster, allowedStationIds],
  );

  const { data: summaries } = useGetStationsSummary({
    query: { queryKey: getGetStationsSummaryQueryKey() }
  });

  const createMutation = useCreateStation();
  const updateMutation = useUpdateStation();
  const deleteMutation = useDeleteStation();

  const filteredStations = stations?.filter(s => 
    s.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
    s.username.toLowerCase().includes(searchTerm.toLowerCase())
  ) || [];

  const handleCreate = () => {
    createMutation.mutate({ data: formData }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListStationsQueryKey() });
        setIsCreateOpen(false);
        setFormData({ name: "", username: "", password: "" });
        toast({ title: "Station created successfully" });
      },
      onError: () => toast({ title: "Failed to create station", variant: "destructive" })
    });
  };

  const handleEdit = () => {
    if (!selectedStation) return;
    // Don't send password if empty
    const updateData: any = { name: formData.name, username: formData.username };
    if (formData.password) updateData.password = formData.password;
    
    updateMutation.mutate({ id: selectedStation.id, data: updateData }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListStationsQueryKey() });
        setIsEditOpen(false);
        setSelectedStation(null);
        toast({ title: "Station updated successfully" });
      },
      onError: () => toast({ title: "Failed to update station", variant: "destructive" })
    });
  };

  const handleDelete = () => {
    if (!selectedStation) return;
    deleteMutation.mutate({ id: selectedStation.id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListStationsQueryKey() });
        setIsDeleteOpen(false);
        setSelectedStation(null);
        toast({ title: "Station deleted successfully" });
      },
      onError: () => toast({ title: "Failed to delete station", variant: "destructive" })
    });
  };

  const openEdit = (station: Station, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedStation(station);
    setFormData({ name: station.name, username: station.username, password: "" });
    setIsEditOpen(true);
  };

  const openDelete = (station: Station, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedStation(station);
    setIsDeleteOpen(true);
  };

  return (
    <Layout>
      <div className="flex flex-col gap-8">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Stations</h1>
            <p className="text-muted-foreground mt-1">Manage network locations</p>
          </div>
          {(isMaster || permissions.addStation) && (
            <Button 
              onClick={() => {
                setFormData({ name: "", username: "", password: "" });
                setIsCreateOpen(true);
              }}
              className="h-12 rounded-2xl bg-primary hover:bg-primary/90 text-white font-bold px-6 shadow-[0_4px_10px_rgba(245,56,56,0.3)]"
            >
              <Plus className="mr-2 h-5 w-5" /> Add Station
            </Button>
          )}
        </div>

        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground w-5 h-5" />
          <Input 
            placeholder="Search stations..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="neumorphic-inset border-none h-14 pl-12 rounded-2xl bg-background"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {loadingStations ? (
            Array(4).fill(0).map((_, i) => <Skeleton key={i} className="h-40 neumorphic rounded-3xl" />)
          ) : filteredStations.length === 0 ? (
            <div className="col-span-full py-12 text-center text-muted-foreground">
              <Store className="w-12 h-12 mx-auto mb-4 opacity-20" />
              <p>No stations found</p>
            </div>
          ) : (
            filteredStations.map(station => {
              const summary = summaries?.find(s => s.stationId === station.id);
              return (
                <div 
                  key={station.id} 
                  className="neumorphic p-6 flex flex-col cursor-pointer hover:-translate-y-1 transition-transform group relative overflow-hidden"
                  onClick={() => setLocation(`/stations/${station.id}`)}
                >
                  <div className="flex justify-between items-start mb-6 z-10 relative">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 rounded-2xl neumorphic-inset flex items-center justify-center text-primary font-bold text-lg">
                        {station.name.charAt(0)}
                      </div>
                      <div>
                        <h3 className="text-lg font-bold text-foreground">{station.name}</h3>
                        <p className="text-sm text-muted-foreground">@{station.username}</p>
                      </div>
                    </div>
                    {(isMaster || permissions.editStations) && (
                      <div className="flex opacity-0 group-hover:opacity-100 transition-opacity gap-2 bg-card p-1 rounded-xl">
                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg hover:text-primary hover:bg-primary/10" onClick={(e) => openEdit(station, e)}>
                          <Edit2 className="w-4 h-4" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg hover:text-destructive hover:bg-destructive/10" onClick={(e) => openDelete(station, e)}>
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    )}
                  </div>
                  
                  <div className="grid grid-cols-3 gap-4 mt-auto border-t border-badge-outline pt-4 z-10 relative">
                    <div>
                      <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider">Customers</p>
                      <p className="text-lg font-bold">{summary?.totalCustomers || 0}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider">Tx Today</p>
                      <p className="text-lg font-bold">{summary?.transactionsToday || 0}</p>
                    </div>
                    <div className="flex items-end justify-end">
                      <div className="flex items-center text-primary text-sm font-bold">
                        Details <ChevronRight className="w-4 h-4 ml-1" />
                      </div>
                    </div>
                  </div>
                  
                  <Store className="absolute -right-6 -bottom-6 w-32 h-32 opacity-[0.02] text-primary" />
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Create Dialog */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="neumorphic border-none sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Add New Station</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium ml-1">Station Name</label>
              <Input 
                value={formData.name}
                onChange={e => setFormData({...formData, name: e.target.value})}
                placeholder="e.g. Makati Branch"
                className="neumorphic-inset border-none bg-background rounded-xl h-12"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium ml-1">Username</label>
              <Input 
                value={formData.username}
                onChange={e => setFormData({...formData, username: e.target.value})}
                placeholder="makati_admin"
                className="neumorphic-inset border-none bg-background rounded-xl h-12"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium ml-1">Staff Member</label>
              <div className="flex flex-wrap gap-2">
                {["lui", "miguel", "joma", "tonton"].map(name => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setFormData({...formData, password: name})}
                    className={`px-4 py-2 rounded-xl text-sm font-semibold capitalize transition-all ${
                      formData.password === name
                        ? "bg-primary text-white"
                        : "neumorphic text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsCreateOpen(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleCreate} disabled={createMutation.isPending || !formData.name || !formData.username || !formData.password} className="rounded-xl bg-primary text-white hover:bg-primary/90">
              {createMutation.isPending ? "Creating..." : "Create Station"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="neumorphic border-none sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Edit Station</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium ml-1">Station Name</label>
              <Input 
                value={formData.name}
                onChange={e => setFormData({...formData, name: e.target.value})}
                className="neumorphic-inset border-none bg-background rounded-xl h-12"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium ml-1">Username</label>
              <Input 
                value={formData.username}
                onChange={e => setFormData({...formData, username: e.target.value})}
                className="neumorphic-inset border-none bg-background rounded-xl h-12"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium ml-1">Staff Member (optional — change login)</label>
              <div className="flex flex-wrap gap-2">
                {["lui", "miguel", "joma", "tonton"].map(name => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setFormData({...formData, password: formData.password === name ? "" : name})}
                    className={`px-4 py-2 rounded-xl text-sm font-semibold capitalize transition-all ${
                      formData.password === name
                        ? "bg-primary text-white"
                        : "neumorphic text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {name}
                  </button>
                ))}
              </div>
              {!formData.password && (
                <p className="text-xs text-muted-foreground ml-1">No selection = keep current login</p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsEditOpen(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleEdit} disabled={updateMutation.isPending || !formData.name || !formData.username} className="rounded-xl bg-primary text-white hover:bg-primary/90">
              {updateMutation.isPending ? "Updating..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Alert */}
      <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <AlertDialogContent className="neumorphic border-none">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Station?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete <strong>{selectedStation?.name}</strong>. This action cannot be undone and will affect associated staff.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl border-none hover:bg-secondary">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90 rounded-xl">
              {deleteMutation.isPending ? "Deleting..." : "Delete Station"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Layout>
  );
}
