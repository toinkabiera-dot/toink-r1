//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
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
import { Plus, Search, Edit2, Trash2, ChevronRight, Store, Ticket, KeyRound } from "lucide-react";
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
  const { isMaster, permissions, allowedStations: allowedStationIds, token: authToken } = useAuth();
  
  // Modals state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isTokenEditOpen, setIsTokenEditOpen] = useState(false);
  const [isPasswordResetOpen, setIsPasswordResetOpen] = useState(false);
  const [passwordResetInput, setPasswordResetInput] = useState("");
  const [passwordResetSaving, setPasswordResetSaving] = useState(false);
  const [selectedStation, setSelectedStation] = useState<Station | null>(null);

  // Form states
  const [formData, setFormData] = useState<StationInput>({ name: "", username: "", password: "" });

  // Token edit state (master only)
  const [tokenInput, setTokenInput] = useState("");
  const [tokenSaving, setTokenSaving] = useState(false);

  const openTokenEdit = (station: Station, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedStation(station);
    setTokenInput(String(station.tokens ?? 365));
    setIsTokenEditOpen(true);
  };

  const openPasswordReset = (station: Station, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedStation(station);
    setPasswordResetInput("");
    setIsPasswordResetOpen(true);
  };

  const handlePasswordReset = async () => {
    if (!selectedStation || passwordResetInput.length < 6) {
      toast({ title: "Enter a password with at least 6 characters", variant: "destructive" });
      return;
    }
    setPasswordResetSaving(true);
    try {
      const response = await fetch(`/api/accounts/stations/${selectedStation.id}/reset-password`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ newPassword: passwordResetInput }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error ?? "Could not reset station password");
      }
      setIsPasswordResetOpen(false);
      setPasswordResetInput("");
      toast({ title: `${selectedStation.name} password updated` });
    } catch (error) {
      toast({ title: error instanceof Error ? error.message : "Could not reset station password", variant: "destructive" });
    } finally {
      setPasswordResetSaving(false);
    }
  };

  const handleTokenSave = async () => {
    if (!selectedStation) return;
    const newTokens = parseInt(tokenInput, 10);
    if (isNaN(newTokens) || newTokens < 0) {
      toast({ title: "Please enter a valid number (0 or more)", variant: "destructive" });
      return;
    }
    setTokenSaving(true);
    try {
      const res = await fetch(`/api/admin/stations/${selectedStation.id}/tokens`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}) },
        body: JSON.stringify({ tokens: newTokens }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as any).error ?? "Failed to update tokens");
      }
      queryClient.invalidateQueries({ queryKey: getListStationsQueryKey() });
      setIsTokenEditOpen(false);
      setSelectedStation(null);
      toast({ title: "Tokens updated successfully" });
    } catch (err: any) {
      toast({ title: err?.message ?? "Failed to update tokens", variant: "destructive" });
    } finally {
      setTokenSaving(false);
    }
  };

  const { data: allStations, isLoading: loadingStations } = useListStations({
    query: { queryKey: getListStationsQueryKey() }
  });

  // Subaccounts receive all-station access.
  const stations = useMemo(() =>
    !isMaster && allowedStationIds.length > 0
      ? (allStations ?? []).filter(s => allowedStationIds.includes(s.id))
      : allStations,
    [allStations, isMaster, allowedStationIds],
  );

  const { data: summaries } = useGetStationsSummary({
    query: { queryKey: getGetStationsSummaryQueryKey() }
  });

  const adminRequest: RequestInit = {
    headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
  };
  const createMutation = useCreateStation({ request: adminRequest });
  const updateMutation = useUpdateStation({ request: adminRequest });
  const deleteMutation = useDeleteStation({ request: adminRequest });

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
        <div className="flex flex-row justify-between items-start sm:items-center gap-3 sm:gap-4">
          <div className="min-w-0">
            <h1 className="font-bold text-foreground text-[24px]">Stations</h1>
            <p className="text-muted-foreground mt-1 text-[12px]">Manage network locations</p>
          </div>
          {(isMaster || permissions.addStation) && (
            <Button 
              onClick={() => {
                setFormData({ name: "", username: "", password: "" });
                setIsCreateOpen(true);
              }}
              data-testid="button-add-station"
              aria-label="Add station"
              title="Add Station"
              className="h-12 w-12 shrink-0 rounded-2xl bg-primary p-0 font-bold text-white shadow-[0_4px_10px_rgba(245,56,56,0.3)] hover:bg-primary/90 sm:w-auto sm:px-6"
            >
              <Plus className="h-5 w-5 sm:mr-2" />
              <span className="hidden sm:inline">Add Station</span>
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
                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg" title="Reset station password" onClick={(e) => openPasswordReset(station, e)}>
                          <KeyRound className="w-4 h-4" />
                        </Button>
                        {isMaster && (
                          <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg hover:text-destructive hover:bg-destructive/10" onClick={(e) => openDelete(station, e)}>
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                  
                  <div className="grid grid-cols-3 gap-4 mt-auto border-t border-badge-outline pt-4 z-10 relative">
                    <div>
                      <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider">Customers</p>
                      <p className="text-lg font-bold">{summary?.totalCustomers || 0}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wider">Tokens</p>
                      <div className="flex items-center gap-1.5">
                        <Ticket className={`w-3.5 h-3.5 shrink-0 ${(station.tokens ?? 0) === 0 ? "text-destructive" : (station.tokens ?? 0) <= 30 ? "text-amber-500" : "text-emerald-500"}`} />
                        <p className={`text-lg font-bold ${(station.tokens ?? 0) === 0 ? "text-destructive" : (station.tokens ?? 0) <= 30 ? "text-amber-500" : ""}`}>
                          {station.tokens ?? 0}
                        </p>
                        {isMaster && (
                          <button
                            onClick={(e) => openTokenEdit(station, e)}
                            className="ml-0.5 opacity-0 group-hover:opacity-100 transition-opacity p-0.5 rounded hover:bg-primary/10"
                            title="Edit tokens"
                          >
                            <Edit2 className="w-3 h-3 text-primary" />
                          </button>
                        )}
                      </div>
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
              <label className="text-sm font-medium ml-1">Password</label>
              <Input
                type="password"
                value={formData.password}
                onChange={e => setFormData({...formData, password: e.target.value})}
                placeholder="Station login password"
                className="neumorphic-inset border-none bg-background rounded-xl h-12"
              />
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
        <DialogContent className="neumorphic !left-1/2 !top-1/2 !-translate-x-1/2 !-translate-y-1/2 max-h-[calc(100vh-2rem)] max-h-[calc(100dvh-2rem)] overflow-y-auto border-none sm:max-w-[425px]">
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
              <label className="text-sm font-medium ml-1">New Password <span className="text-muted-foreground font-normal">(leave blank to keep current)</span></label>
              <Input
                type="password"
                value={formData.password}
                onChange={e => setFormData({...formData, password: e.target.value})}
                placeholder="Leave blank to keep current"
                className="neumorphic-inset border-none bg-background rounded-xl h-12"
              />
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
      {/* Token Edit Dialog — master admin only */}
      <Dialog open={isTokenEditOpen} onOpenChange={setIsTokenEditOpen}>
        <DialogContent className="neumorphic border-none sm:max-w-[360px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Ticket className="w-4 h-4 text-primary" />
              Edit Tokens — {selectedStation?.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <p className="text-sm text-muted-foreground">
              Set the token count for this station. Tokens automatically decrease by 1 each day.
            </p>
            <div className="space-y-2">
              <label className="text-sm font-medium ml-1">Token Count</label>
              <Input
                type="number"
                min={0}
                value={tokenInput}
                onChange={e => setTokenInput(e.target.value)}
                placeholder="e.g. 365"
                className="neumorphic-inset border-none bg-background rounded-xl h-12 text-lg font-bold"
              />
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1 rounded-xl" onClick={() => setTokenInput(v => String(Math.max(0, parseInt(v || "0", 10) - 30)))}>−30</Button>
              <Button type="button" variant="outline" className="flex-1 rounded-xl" onClick={() => setTokenInput(v => String(Math.max(0, parseInt(v || "0", 10) - 1)))}>−1</Button>
              <Button type="button" variant="outline" className="flex-1 rounded-xl" onClick={() => setTokenInput(v => String(parseInt(v || "0", 10) + 1))}>+1</Button>
              <Button type="button" variant="outline" className="flex-1 rounded-xl" onClick={() => setTokenInput(v => String(parseInt(v || "0", 10) + 30))}>+30</Button>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsTokenEditOpen(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleTokenSave} disabled={tokenSaving} className="rounded-xl bg-primary text-white hover:bg-primary/90">
              {tokenSaving ? "Saving..." : "Save Tokens"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={isPasswordResetOpen} onOpenChange={setIsPasswordResetOpen}>
        <DialogContent className="neumorphic border-none sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Reset {selectedStation?.name} password</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-3">
            <label className="text-sm font-medium">New station password</label>
            <Input
              type="password"
              autoComplete="new-password"
              value={passwordResetInput}
              onChange={event => setPasswordResetInput(event.target.value)}
              placeholder="At least 6 characters"
              className="neumorphic-inset border-none bg-background rounded-xl h-12"
            />
            <p className="text-xs text-muted-foreground">Station staff will need this password the next time they sign in.</p>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsPasswordResetOpen(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={handlePasswordReset} disabled={passwordResetSaving || passwordResetInput.length < 6} className="rounded-xl bg-primary text-white">
              {passwordResetSaving ? "Updating..." : "Reset Password"}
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
