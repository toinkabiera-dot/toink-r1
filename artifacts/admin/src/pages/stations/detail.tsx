import { useState } from "react";
import { useParams, useLocation } from "wouter";
import { Layout } from "@/components/layout";
import { useAuth } from "@/lib/auth";
import { 
  useGetStation, 
  getGetStationQueryKey,
  useListStaff,
  getListStaffQueryKey,
  useCreateStaff,
  useUpdateStaff,
  useDeleteStaff,
  useGetStationTransactions,
  getGetStationTransactionsQueryKey,
  Staff,
  StaffInput,
  Transaction
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { Plus, ArrowLeft, UserSquare2, Trash2, Edit2, Activity, Droplets, UserMinus, Shuffle } from "lucide-react";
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
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";

export default function StationDetail() {
  const params = useParams();
  const stationId = parseInt(params.id || "0", 10);
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { isMaster, permissions } = useAuth();
  const canManageStaff = isMaster || !!permissions.manageStaff;

  const [activeTab, setActiveTab] = useState<"staff" | "transactions">("staff");
  
  // Modals state for Staff
  const [isStaffCreateOpen, setIsStaffCreateOpen] = useState(false);
  const [isStaffEditOpen, setIsStaffEditOpen] = useState(false);
  const [isStaffDeleteOpen, setIsStaffDeleteOpen] = useState(false);
  const [selectedStaff, setSelectedStaff] = useState<Staff | null>(null);

  // Form states for Staff
  const [staffForm, setStaffForm] = useState<StaffInput & { active?: boolean }>({ fullName: "", pinCode: "" });

  const { data: station, isLoading: loadingStation } = useGetStation(stationId, {
    query: { enabled: !!stationId, queryKey: getGetStationQueryKey(stationId) }
  });

  const { data: staffList, isLoading: loadingStaff } = useListStaff(stationId, {
    query: { enabled: !!stationId, queryKey: getListStaffQueryKey(stationId) }
  });

  const { data: transactions, isLoading: loadingTx } = useGetStationTransactions(stationId, { limit: 50 }, {
    query: { enabled: !!stationId, queryKey: getGetStationTransactionsQueryKey(stationId, { limit: 50 }) }
  });

  const stationTransactions = transactions || [];

  const createStaff = useCreateStaff();
  const updateStaff = useUpdateStaff();
  const deleteStaff = useDeleteStaff();

  if (!stationId) {
    setLocation("/stations");
    return null;
  }

  // Generate a random 4-digit PIN not already used by any staff at this station.
  // staffList comes from the server but without pinCode (not exposed); so we
  // generate randomly — the server enforces true uniqueness and returns 409 if
  // there's still a collision (extremely rare), at which point we auto-retry.
  function generateUniquePin(exclude: string[] = []): string {
    const used = new Set(exclude);
    let pin: string;
    let tries = 0;
    do {
      pin = String(Math.floor(1000 + Math.random() * 9000)); // always 4 digits, 1000-9999
      tries++;
    } while (used.has(pin) && tries < 100);
    return pin;
  }

  const handleStaffCreate = () => {
    createStaff.mutate({ stationId, data: { fullName: staffForm.fullName, pinCode: staffForm.pinCode } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListStaffQueryKey(stationId) });
        setIsStaffCreateOpen(false);
        setStaffForm({ fullName: "", pinCode: "" });
        toast({ title: "Staff added successfully" });
      },
      onError: (err: any) => {
        const msg: string = err?.response?.data?.error ?? err?.message ?? "";
        if (msg === "PIN already taken") {
          const newPin = generateUniquePin([staffForm.pinCode]);
          setStaffForm(f => ({ ...f, pinCode: newPin }));
          toast({
            title: "PIN already taken",
            description: `A new PIN (${newPin}) has been generated — click Add Staff to try again.`,
            variant: "destructive",
          });
        } else {
          toast({ title: "Failed to add staff", variant: "destructive" });
        }
      }
    });
  };

  const handleStaffEdit = () => {
    if (!selectedStaff) return;
    const updateData: any = { fullName: staffForm.fullName, active: staffForm.active };
    if (staffForm.pinCode && staffForm.pinCode.length === 4) {
      updateData.pinCode = staffForm.pinCode;
    }
    
    updateStaff.mutate({ id: selectedStaff.id, data: updateData }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListStaffQueryKey(stationId) });
        setIsStaffEditOpen(false);
        setSelectedStaff(null);
        toast({ title: "Staff updated successfully" });
      },
      onError: (err: any) => {
        const msg: string = err?.response?.data?.error ?? err?.message ?? "";
        if (msg === "PIN already taken") {
          const newPin = generateUniquePin([staffForm.pinCode]);
          setStaffForm(f => ({ ...f, pinCode: newPin }));
          toast({
            title: "PIN already taken",
            description: `A new PIN (${newPin}) has been generated — click Save to try again.`,
            variant: "destructive",
          });
        } else {
          toast({ title: "Failed to update staff", variant: "destructive" });
        }
      }
    });
  };

  const handleStaffDelete = () => {
    if (!selectedStaff) return;
    deleteStaff.mutate({ id: selectedStaff.id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListStaffQueryKey(stationId) });
        setIsStaffDeleteOpen(false);
        setSelectedStaff(null);
        toast({ title: "Staff deleted successfully" });
      },
      onError: () => toast({ title: "Failed to delete staff", variant: "destructive" })
    });
  };

  const openStaffEdit = (staff: Staff) => {
    setSelectedStaff(staff);
    setStaffForm({ fullName: staff.fullName, pinCode: "", active: staff.active });
    setIsStaffEditOpen(true);
  };

  const openStaffDelete = (staff: Staff) => {
    setSelectedStaff(staff);
    setIsStaffDeleteOpen(true);
  };

  return (
    <Layout>
      <div className="flex flex-col gap-6">
        <Button variant="ghost" onClick={() => setLocation("/stations")} className="w-fit -ml-4 text-muted-foreground hover:text-foreground">
          <ArrowLeft className="w-4 h-4 mr-2" /> Back to Stations
        </Button>

        {loadingStation ? (
          <Skeleton className="h-32 neumorphic rounded-3xl" />
        ) : station ? (
          <div className="neumorphic p-4 md:p-8 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 md:gap-6 relative overflow-hidden">
            <div className="flex items-center gap-4 md:gap-6 z-10 relative">
              <div className="w-14 h-14 md:w-20 md:h-20 rounded-2xl md:rounded-3xl neumorphic-inset flex items-center justify-center text-primary font-bold text-2xl md:text-3xl shadow-[0_4px_10px_rgba(245,56,56,0.2)]">
                {station.name.charAt(0)}
              </div>
              <div>
                <h1 className="text-xl md:text-3xl font-bold text-foreground leading-tight">{station.name}</h1>
                <div className="text-muted-foreground flex items-center flex-wrap gap-2 mt-1 text-xs md:text-sm">
                  <Badge variant="outline" className="bg-background/50 border-badge-outline font-mono rounded-lg text-[10px] md:text-xs">@{station.username}</Badge>
                  <span>ID: {station.id}</span>
                </div>
              </div>
            </div>
            
            <div className="flex w-full md:w-auto bg-background/50 p-1 rounded-2xl border border-badge-outline z-10 relative self-stretch md:self-auto">
              <Button 
                variant="ghost" 
                onClick={() => setActiveTab("staff")}
                className={`flex-1 md:flex-none rounded-xl px-3 md:px-6 h-9 md:h-12 text-xs md:text-sm transition-all ${activeTab === "staff" ? "bg-card shadow-sm text-foreground font-bold" : "text-muted-foreground hover:text-foreground"}`}
              >
                Staff Directory
              </Button>
              <Button 
                variant="ghost" 
                onClick={() => setActiveTab("transactions")}
                className={`flex-1 md:flex-none rounded-xl px-3 md:px-6 h-9 md:h-12 text-xs md:text-sm transition-all ${activeTab === "transactions" ? "bg-card shadow-sm text-foreground font-bold" : "text-muted-foreground hover:text-foreground"}`}
              >
                Recent Transactions
              </Button>
            </div>
          </div>
        ) : null}

        {activeTab === "staff" && (
          <div className="flex flex-col gap-6 mt-4">
            <div className="flex justify-between items-center">
              <h2 className="text-xl font-bold text-foreground">Staff Members</h2>
              {canManageStaff && (
                <Button 
                  onClick={() => {
                    setStaffForm({ fullName: "", pinCode: "" });
                    setIsStaffCreateOpen(true);
                  }}
                  className="h-10 rounded-xl bg-primary hover:bg-primary/90 text-white font-bold"
                >
                  <Plus className="mr-2 h-4 w-4" /> Add Staff
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {loadingStaff ? (
                Array(3).fill(0).map((_, i) => <Skeleton key={i} className="h-24 neumorphic rounded-2xl" />)
              ) : staffList?.length === 0 ? (
                <div className="col-span-full py-12 text-center text-muted-foreground">
                  <UserMinus className="w-12 h-12 mx-auto mb-4 opacity-20" />
                  <p>No staff members found for this station</p>
                </div>
              ) : (
                staffList?.map(staff => (
                  <div key={staff.id} className="neumorphic p-5 flex items-center justify-between group">
                    <div className="flex items-center gap-4">
                      <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${staff.active ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>
                        <UserSquare2 className="w-6 h-6" />
                      </div>
                      <div>
                        <h3 className="font-bold text-foreground">{staff.fullName}</h3>
                        <Badge variant={staff.active ? "default" : "secondary"} className={`mt-1 text-[10px] ${staff.active ? 'bg-green-100 text-green-700 hover:bg-green-100' : ''}`}>
                          {staff.active ? 'ACTIVE' : 'INACTIVE'}
                        </Badge>
                      </div>
                    </div>
                    {canManageStaff && (
                      <div className="flex flex-col gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg hover:text-primary hover:bg-primary/10" onClick={() => openStaffEdit(staff)}>
                          <Edit2 className="w-4 h-4" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg hover:text-destructive hover:bg-destructive/10" onClick={() => openStaffDelete(staff)}>
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === "transactions" && (
          <div className="flex flex-col gap-6 mt-4">
            <h2 className="text-xl font-bold text-foreground">Recent Transactions</h2>
            
            <div className="neumorphic overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-muted-foreground uppercase bg-background/50 border-b border-badge-outline">
                    <tr>
                      <th className="px-6 py-4 font-semibold">Type / Date</th>
                      <th className="px-6 py-4 font-semibold">Customer</th>
                      <th className="px-6 py-4 font-semibold">Staff</th>
                      <th className="px-6 py-4 font-semibold text-right">Points / Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadingTx ? (
                      Array(5).fill(0).map((_, i) => (
                        <tr key={i} className="border-b border-badge-outline"><td colSpan={4} className="p-4"><Skeleton className="h-8 w-full" /></td></tr>
                      ))
                    ) : stationTransactions.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-6 py-12 text-center text-muted-foreground">
                          <Activity className="w-8 h-8 mx-auto mb-3 opacity-20" />
                          No transactions found
                        </td>
                      </tr>
                    ) : (
                      stationTransactions.map(tx => (
                        <tr key={tx.id} className="border-b border-badge-outline last:border-0 hover:bg-background/30 transition-colors">
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${tx.type === 'earn' ? 'bg-green-100 text-green-600' : 'bg-orange-100 text-orange-600'}`}>
                                {tx.type === 'earn' ? <Activity size={14} /> : <Droplets size={14} />}
                              </div>
                              <div>
                                <p className="font-semibold capitalize text-foreground">{tx.type}</p>
                                <p className="text-[11px] text-muted-foreground">{new Date(tx.createdAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <p className="font-medium text-foreground">{tx.customerName || 'Unknown'}</p>
                          </td>
                          <td className="px-6 py-4 text-muted-foreground">
                            {tx.staffName || `ID: ${tx.staffId}`}
                          </td>
                          <td className="px-6 py-4 text-right">
                            <p className={`font-bold text-base ${tx.type === 'earn' ? 'text-green-600' : 'text-orange-600'}`}>
                              {tx.type === 'earn' ? '+' : '-'}{tx.type === 'earn' ? tx.pointsEarned : tx.amount}
                            </p>
                            <p className="text-[11px] text-muted-foreground">Bal: {tx.balanceAfter}</p>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Create Staff Dialog */}
      <Dialog open={isStaffCreateOpen} onOpenChange={setIsStaffCreateOpen}>
        <DialogContent className="neumorphic border-none sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Add Staff Member</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium ml-1">Full Name</label>
              <Input 
                value={staffForm.fullName}
                onChange={e => setStaffForm({...staffForm, fullName: e.target.value})}
                placeholder="Juan Dela Cruz"
                className="neumorphic-inset border-none bg-background rounded-xl h-12"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium ml-1">4-Digit PIN</label>
              <div className="flex gap-2">
                <Input 
                  value={staffForm.pinCode}
                  onChange={e => setStaffForm({...staffForm, pinCode: e.target.value.replace(/\D/g, '').substring(0, 4)})}
                  placeholder="1234"
                  maxLength={4}
                  className="neumorphic-inset border-none bg-background rounded-xl h-12 text-center text-xl tracking-[0.5em] flex-1"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStaffForm(f => ({ ...f, pinCode: generateUniquePin([f.pinCode]) }))}
                  className="h-12 px-3 rounded-xl shrink-0"
                  title="Generate a random PIN"
                >
                  <Shuffle className="w-4 h-4" />
                </Button>
              </div>
              <p className="text-[10px] text-muted-foreground text-center">Used for app login · tap <Shuffle className="inline w-3 h-3" /> to auto-generate</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsStaffCreateOpen(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleStaffCreate} disabled={createStaff.isPending || !staffForm.fullName || staffForm.pinCode.length !== 4} className="rounded-xl bg-primary text-white hover:bg-primary/90">
              {createStaff.isPending ? "Adding..." : "Add Staff"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Staff Dialog */}
      <Dialog open={isStaffEditOpen} onOpenChange={setIsStaffEditOpen}>
        <DialogContent className="neumorphic border-none sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Edit Staff Member</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium ml-1">Full Name</label>
              <Input 
                value={staffForm.fullName}
                onChange={e => setStaffForm({...staffForm, fullName: e.target.value})}
                className="neumorphic-inset border-none bg-background rounded-xl h-12"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium ml-1">New PIN (Optional)</label>
              <div className="flex gap-2">
                <Input 
                  value={staffForm.pinCode}
                  onChange={e => setStaffForm({...staffForm, pinCode: e.target.value.replace(/\D/g, '').substring(0, 4)})}
                  placeholder="Leave blank to keep current"
                  maxLength={4}
                  className="neumorphic-inset border-none bg-background rounded-xl h-12 text-center text-xl tracking-[0.5em] flex-1"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStaffForm(f => ({ ...f, pinCode: generateUniquePin([f.pinCode]) }))}
                  className="h-12 px-3 rounded-xl shrink-0"
                  title="Generate a random PIN"
                >
                  <Shuffle className="w-4 h-4" />
                </Button>
              </div>
              <p className="text-[10px] text-muted-foreground text-center">Tap <Shuffle className="inline w-3 h-3" /> to auto-generate a new PIN</p>
            </div>
            <div className="flex items-center justify-between p-4 neumorphic-inset rounded-xl mt-2 bg-background">
              <div>
                <p className="font-medium text-sm">Account Status</p>
                <p className="text-xs text-muted-foreground">Inactive staff cannot log in</p>
              </div>
              <Switch 
                checked={staffForm.active !== false}
                onCheckedChange={checked => setStaffForm({...staffForm, active: checked})}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsStaffEditOpen(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleStaffEdit} disabled={updateStaff.isPending || !staffForm.fullName || (staffForm.pinCode.length > 0 && staffForm.pinCode.length !== 4)} className="rounded-xl bg-primary text-white hover:bg-primary/90">
              {updateStaff.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Staff Alert */}
      <AlertDialog open={isStaffDeleteOpen} onOpenChange={setIsStaffDeleteOpen}>
        <AlertDialogContent className="neumorphic border-none">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Staff?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to remove <strong>{selectedStaff?.fullName}</strong>? You can also just mark them as inactive if they might return.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl border-none hover:bg-secondary">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleStaffDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90 rounded-xl">
              {deleteStaff.isPending ? "Removing..." : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Layout>
  );
}
