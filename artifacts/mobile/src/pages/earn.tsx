import { useState } from 'react';
import { useRoute, useLocation } from 'wouter';
import { getStationSession, getStaffSession } from '@/lib/session';
import { useEarnPoints, EarnInputFuelType } from '@workspace/api-client-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { PinPad } from '@/components/PinPad';

export default function EarnPoints() {
  const [, params] = useRoute('/earn/:customerId');
  const [, setLocation] = useLocation();
  const customerId = Number(params?.customerId);
  const { toast } = useToast();

  const station = getStationSession();
  const [showPin, setShowPin] = useState(!getStaffSession()); // Force PIN if no staff session
  
  const [fuelType, setFuelType] = useState<EarnInputFuelType>('unleaded');
  const [amount, setAmount] = useState('');

  const earnMutation = useEarnPoints(customerId);

  const handleSubmit = async () => {
    const staff = getStaffSession();
    if (!station || !staff) {
       setShowPin(true);
       return;
    }
    
    if (!amount || isNaN(Number(amount)) || Number(amount) <= 0) {
      toast({ title: "Invalid amount", description: "Please enter a valid amount.", variant: "destructive" });
      return;
    }

    try {
      await earnMutation.mutateAsync({
        data: {
          stationId: station.stationId,
          staffId: staff.staffId,
          fuelType,
          amount: Number(amount)
        }
      });
      
      toast({ title: "Success", description: "Points awarded successfully!" });
      setLocation(`/customers/${customerId}`);
    } catch (e) {
      toast({ title: "Error", description: "Failed to award points.", variant: "destructive" });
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
        <h1 className="text-2xl font-bold text-foreground">Earn Points</h1>
      </div>

      <div className="space-y-8 flex-1">
        <div className="space-y-4">
          <label className="text-foreground font-semibold px-2">Select Fuel Type</label>
          <div className="grid grid-cols-3 gap-4">
            {(['unleaded', 'diesel', 'premium'] as const).map(type => (
              <button
                key={type}
                onClick={() => setFuelType(type)}
                className={`h-16 rounded-2xl font-bold capitalize transition-all ${
                  fuelType === type 
                    ? 'bg-primary text-primary-foreground primary-glow' 
                    : 'neumorphic text-muted-foreground'
                }`}
              >
                {type}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <label className="text-foreground font-semibold px-2">Amount (₱)</label>
          <div className="relative">
            <span className="absolute left-6 top-1/2 -translate-y-1/2 text-2xl font-bold text-muted-foreground">₱</span>
            <Input 
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="h-20 rounded-3xl neumorphic-inset border-none bg-background pl-14 pr-6 text-3xl font-bold placeholder:text-muted-foreground/30 focus-visible:ring-primary"
              placeholder="0.00"
            />
          </div>
        </div>

        <div className="pt-8">
          <Button 
            onClick={handleSubmit} 
            disabled={earnMutation.isPending}
            className="w-full h-16 rounded-full bg-primary text-primary-foreground text-xl font-bold primary-glow border-none hover:bg-primary/90 disabled:opacity-50"
          >
            {earnMutation.isPending ? <Loader2 className="w-8 h-8 animate-spin" /> : "Award Points"}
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
