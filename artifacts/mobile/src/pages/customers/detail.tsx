//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRoute, useLocation, Link } from 'wouter';
import { QRCodeSVG } from 'qrcode.react';
import {
  useGetCustomer,
  getGetCustomerQueryKey,
  useGetCustomerTransactions,
  getGetCustomerTransactionsQueryKey,
  useUpdateCustomerName,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ArrowLeft, History, Plus, Minus, Loader2, MoreVertical, Pencil } from 'lucide-react';
import { PinPad } from '@/components/PinPad';
import { useToast } from '@/hooks/use-toast';
import { getStaffSession, getStationSession, type StaffSession } from '@/lib/session';
import { formatPoints } from '@/lib/points';
import { cacheCustomers, getCachedCustomer, type CachedCustomer } from '@/lib/offline-store';

export default function CustomerDetail() {
  const [, params] = useRoute('/customers/:id');
  const [, setLocation] = useLocation();
  const customerId = Number(params?.id);
  const station = getStationSession();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [showPin, setShowPin] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showNameEditor, setShowNameEditor] = useState(false);
  const [editName, setEditName] = useState('');
  const [pendingAction, setPendingAction] = useState<'earn' | 'redeem' | 'history' | 'edit-name' | null>(null);
  const updateNameMutation = useUpdateCustomerName();
  const [cachedCustomer, setCachedCustomer] = useState<CachedCustomer | undefined>();

  const { data: onlineCustomer, isLoading } = useGetCustomer(customerId, {
    query: { enabled: !!customerId, queryKey: getGetCustomerQueryKey(customerId) }
  });
  const customer = onlineCustomer ?? cachedCustomer;
  useEffect(() => {
    const stationId = getStationSession()?.stationId;
    if (!stationId || !customerId) return;
    void getCachedCustomer(customerId, stationId).then(setCachedCustomer).catch(() => {});
  }, [customerId]);
  useEffect(() => {
    if (!onlineCustomer) return;
    const stationId = getStationSession()?.stationId;
    if (!stationId) return;
    void cacheCustomers([onlineCustomer as CachedCustomer], stationId)
      .then(() => setCachedCustomer({ ...(onlineCustomer as CachedCustomer), stationId }))
      .catch(() => {});
  }, [onlineCustomer]);

  const { data: transactions, isLoading: txLoading } = useGetCustomerTransactions(customerId, {
    query: { enabled: pendingAction === 'history' && !!customerId, queryKey: getGetCustomerTransactionsQueryKey(customerId) }
  });

  const handleAction = (action: 'earn' | 'redeem' | 'history') => {
    if (!navigator.onLine) {
      if (action === 'earn' && getStaffSession(station?.stationId)) {
        setLocation(`/earn/${customerId}`);
      } else {
        toast({
          title: action === 'earn' ? 'Staff verification required' : 'Internet required',
          description: action === 'earn'
            ? 'Verify the staff PIN online once before using offline earns.'
            : `${action === 'redeem' ? 'Redemptions need an SMS code.' : 'Transaction history needs internet.'}`,
          variant: 'destructive',
        });
      }
      return;
    }
    setPendingAction(action);
    setShowPin(true);
  };

  const handlePinSuccess = async (staff: StaffSession) => {
    setShowPin(false);
    if (pendingAction === 'earn') {
      setLocation(`/earn/${customerId}`);
    } else if (pendingAction === 'redeem') {
      setLocation(`/redeem/${customerId}`);
    } else if (pendingAction === 'history') {
      // Just keep pendingAction as history, it will show the tx list below
    } else if (pendingAction === 'edit-name') {
      try {
        await updateNameMutation.mutateAsync({
          id: customerId,
          data: { fullName: editName.trim(), staffId: staff.staffId },
        });
        await queryClient.invalidateQueries({ queryKey: getGetCustomerQueryKey(customerId) });
        setShowNameEditor(false);
        toast({ title: 'Name updated', description: 'The customer name was updated successfully.' });
      } catch {
        toast({
          title: 'Update failed',
          description: 'The customer name could not be updated. Please try again.',
          variant: 'destructive',
        });
      }
    }
  };

  const openNameEditor = () => {
    if (!customer) return;
    setEditName(customer.fullName);
    setShowMenu(false);
    setShowNameEditor(true);
  };

  const requestNameUpdate = () => {
    if (!editName.trim()) {
      toast({
        title: 'Name required',
        description: 'Enter a customer name before continuing.',
        variant: 'destructive',
      });
      return;
    }
    setShowNameEditor(false);
    setPendingAction('edit-name');
    setShowPin(true);
  };

  if (isLoading || !customer) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center p-4">
        <Loader2 className="w-12 h-12 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] flex flex-col p-4">
      {!navigator.onLine && !onlineCustomer && cachedCustomer && (
        <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900" role="status">
          Showing this station’s cached customer record. Details may be out of date.
        </p>
      )}
      <div className="flex items-center mb-6 mt-4">
        <Button 
          variant="ghost" 
          onClick={() => setLocation('/dashboard')}
          className="mr-4 w-12 h-12 rounded-full neumorphic text-foreground active:neumorphic-inset"
        >
          <ArrowLeft className="w-6 h-6" />
        </Button>
        <h1 className="text-xl font-bold text-foreground truncate flex-1">{customer.fullName}</h1>
        <div className="relative ml-2">
          <Button
            variant="ghost"
            aria-label="Customer actions"
            onClick={() => setShowMenu((open) => !open)}
            className="w-12 h-12 rounded-full neumorphic text-foreground active:neumorphic-inset"
          >
            <MoreVertical className="w-6 h-6" />
          </Button>
          {showMenu && (
            <div className="absolute right-0 top-14 z-20 w-48 rounded-2xl neumorphic bg-background p-2 shadow-xl">
              <button
                type="button"
                onClick={openNameEditor}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-foreground hover:bg-primary/10"
              >
                <Pencil className="w-4 h-4 text-primary" />
                Edit name
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="neumorphic p-6 mb-8 text-center flex flex-col items-center">
        <div className="p-4 bg-white rounded-2xl mb-6 shadow-sm">
          <QRCodeSVG value={customer.qrCode} size={150} level="M" />
        </div>
        
        <div className="text-muted-foreground mb-1 uppercase tracking-widest text-sm font-semibold">Current Balance</div>
        <div className="text-5xl font-bold text-primary mb-2">{formatPoints(Number(customer.points))}</div>
        <div className="text-lg text-foreground font-medium">{customer.phone}</div>
      </div>

      <div className="grid grid-cols-2 gap-4 mb-8">
        <Button 
          onClick={() => handleAction('earn')}
          className="h-24 rounded-[24px] font-bold border-none flex flex-col items-center justify-center space-y-2 text-white"
          style={{ backgroundColor: '#4caf50' }}
        >
          <Plus className="w-8 h-8" />
          <span className="text-lg">Earn</span>
        </Button>

        <Button 
          onClick={() => handleAction('redeem')}
          className="h-24 rounded-[24px] font-bold border-none flex flex-col items-center justify-center space-y-2 text-white"
          style={{ backgroundColor: '#ff0000' }}
        >
          <Minus className="w-8 h-8 text-primary" />
          <span className="text-lg">Redeem</span>
        </Button>
      </div>

      <Button 
        onClick={() => handleAction('history')}
        className="h-16 rounded-[24px] neumorphic text-foreground font-bold border-none flex items-center justify-center space-x-3 active:neumorphic-inset mb-6"
      >
        <History className="w-6 h-6 text-primary" />
        <span className="text-lg">View History</span>
      </Button>

      {pendingAction === 'history' && (
        <div className="space-y-4 pb-8">
          <h3 className="font-bold text-lg text-foreground px-2">Recent Transactions</h3>
          {txLoading ? (
            <div className="flex justify-center p-4">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : transactions?.length === 0 ? (
             <div className="text-center p-4 text-muted-foreground">No transactions yet.</div>
          ) : (
            transactions?.map((tx: any) => (
              <div key={tx.id} className="p-4 neumorphic flex items-center justify-between">
                <div>
                  <div className="font-bold text-foreground capitalize">{tx.type}</div>
                  <div className="text-sm text-muted-foreground">{new Date(tx.createdAt).toLocaleDateString()}</div>
                </div>
                <div className={`font-bold text-xl ${tx.type === 'earn' ? 'text-primary' : 'text-foreground'}`}>
                  {tx.type === 'earn' ? '+' : '-'}{formatPoints(Math.abs(Number(tx.pointsEarned)))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      <PinPad 
        open={showPin} 
        onOpenChange={setShowPin} 
        onSuccess={handlePinSuccess} 
        title={pendingAction === 'edit-name' ? 'Confirm Name Edit' : 'Enter Staff PIN'}
      />

      <Dialog open={showNameEditor} onOpenChange={setShowNameEditor}>
        <DialogContent className="sm:max-w-[400px] bg-background border-none neumorphic">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-foreground">Edit Customer Name</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Only the customer name can be changed here. Staff PIN verification is required before saving.
            </p>
            <Input
              value={editName}
              onChange={(event) => setEditName(event.target.value)}
              placeholder="Customer name"
              autoFocus
              className="h-12 rounded-2xl neumorphic-inset border-none bg-background px-4"
              onKeyDown={(event) => {
                if (event.key === 'Enter') requestNameUpdate();
              }}
            />
            <div className="flex gap-3">
              <Button
                variant="outline"
                onClick={() => setShowNameEditor(false)}
                className="flex-1 h-11 rounded-2xl"
              >
                Cancel
              </Button>
              <Button
                onClick={requestNameUpdate}
                disabled={updateNameMutation.isPending}
                className="flex-1 h-11 rounded-2xl bg-primary text-primary-foreground font-bold"
              >
                Continue
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
