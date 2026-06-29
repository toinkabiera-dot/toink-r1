import { useState } from 'react';
import { useRoute, useLocation } from 'wouter';
import { getStationSession, getStaffSession } from '@/lib/session';
import { useRedeemPoints, useGetCustomer, getGetCustomerQueryKey } from '@workspace/api-client-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { PinPad } from '@/components/PinPad';

export default function RedeemPoints() {
  const [, params] = useRoute('/redeem/:customerId');
  const [, setLocation] = useLocation();
  const customerId = Number(params?.customerId);
  const { toast } = useToast();

  const station = getStationSession();
  const [showPin, setShowPin] = useState(!getStaffSession()); // Force PIN if no staff session
  
  const [points, setPoints] = useState('');

  const { data: customer } = useGetCustomer(customerId, {
    query: { enabled: !!customerId, queryKey: getGetCustomerQueryKey(customerId) }
  });

  const redeemMutation = useRedeemPoints();

  const handleSubmit = async () => {
    const staff = getStaffSession();
    if (!station || !staff) {
       setShowPin(true);
       return;
    }
    
    if (!points || isNaN(Number(points)) || Number(points) <= 0) {
      toast({ title: "Invalid amount", description: "Please enter a valid points amount.", variant: "destructive" });
      return;
    }

    if (customer && Number(points) > customer.points) {
      toast({ title: "Insufficient points", description: `Customer only has ${customer.points} points.`, variant: "destructive" });
      return;
    }

    try {
      await redeemMutation.mutateAsync({
        customerId,
        data: {
          stationId: station.stationId,
          staffId: staff.staffId,
          pointsToRedeem: Number(points)
        }
      });
      
      toast({ title: "Success", description: "Points redeemed successfully!" });
      setLocation(`/customers/${customerId}`);
    } catch (e) {
      toast({ title: "Error", description: "Failed to redeem points.", variant: "destructive" });
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col p-4">
      <div className="flex items-center mb-8 mt-4">
        <Button 
          variant="ghost" 
          onClick={() => setLocation(`/customers/${customerId}`)}
          className="mr-4 w-12 h-12 rounded-full neumorphic text-foreground active:neumorphic-inset"
        >
          <ArrowLeft className="w-6 h-6" />
        </Button>
        <h1 className="text-2xl font-bold text-foreground">Redeem Points</h1>
      </div>

      <div className="space-y-8 flex-1">
        
        <div className="neumorphic p-6 text-center rounded-3xl">
          <p className="text-sm font-semibold text-muted-foreground uppercase mb-1">Available Points</p>
          <p className="text-4xl font-bold text-primary">{customer?.points ?? '...'}</p>
        </div>

        <div className="space-y-4">
          <label className="text-foreground font-semibold px-2">Points to Redeem</label>
          <div className="relative">
            <Input 
              type="number"
              value={points}
              onChange={(e) => setPoints(e.target.value)}
              className="h-20 rounded-3xl neumorphic-inset border-none bg-background px-8 text-3xl font-bold placeholder:text-muted-foreground/30 focus-visible:ring-primary text-center"
              placeholder="0"
            />
          </div>
        </div>

        <div className="pt-8">
          <Button 
            onClick={handleSubmit} 
            disabled={redeemMutation.isPending}
            className="w-full h-16 rounded-full bg-primary text-primary-foreground text-xl font-bold primary-glow border-none hover:bg-primary/90 disabled:opacity-50"
          >
            {redeemMutation.isPending ? <Loader2 className="w-8 h-8 animate-spin" /> : "Redeem Points"}
          </Button>
        </div>
      </div>

      <PinPad 
        open={showPin} 
        onOpenChange={(open) => {
          if (!open && !getStaffSession()) {
             setLocation(`/customers/${customerId}`);
          }
          setShowPin(open);
        }} 
        onSuccess={() => setShowPin(false)} 
      />
    </div>
  );
}
