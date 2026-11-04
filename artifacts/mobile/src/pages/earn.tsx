//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState } from 'react';
import { useRoute, useLocation } from 'wouter';
import { getStationSession, getStaffSession } from '@/lib/session';
import { useEarnPoints, EarnInputFuelType } from '@workspace/api-client-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, Loader2, Bell } from 'lucide-react';
import { PinPad } from '@/components/PinPad';

const MULTIPLIER: Record<EarnInputFuelType, number> = {
  unleaded: 1,
  diesel: 1,
  premium: 2,
};

function calcPreviewPoints(liters: string, fuel: EarnInputFuelType): number | null {
  const n = parseFloat(liters);
  if (!liters || isNaN(n) || n <= 0) return null;
  return parseFloat((n * MULTIPLIER[fuel]).toFixed(3));
}

export default function EarnPoints() {
  const [, params] = useRoute('/earn/:customerId');
  const [, setLocation] = useLocation();
  const customerId = Number(params?.customerId);
  const { toast } = useToast();

  const station = getStationSession();
  const [showPin, setShowPin] = useState(!getStaffSession());

  const [fuelType, setFuelType] = useState<EarnInputFuelType>('unleaded');
  const [liters, setLiters] = useState('');
  const [earnedPoints, setEarnedPoints] = useState<number | null>(null);
  const [duplicatePoints, setDuplicatePoints] = useState<number | null>(null);

  const earnMutation = useEarnPoints();

  const previewPoints = calcPreviewPoints(liters, fuelType);

  const handleSubmit = async () => {
    const staff = getStaffSession();
    if (!station || !staff) {
      setShowPin(true);
      return;
    }

    if (!liters || isNaN(Number(liters)) || Number(liters) <= 0) {
      toast({ title: "Invalid liters", description: "Please enter a valid liter amount.", variant: "destructive" });
      return;
    }

    try {
      const result = await earnMutation.mutateAsync({
        customerId,
        data: {
          stationId: station.stationId,
          staffId: staff.staffId,
          fuelType,
          amount: Number(liters),
        }
      });
      if (result.duplicatePending) {
        setDuplicatePoints(Number(result.pointsToReview ?? previewPoints ?? 0));
      } else if (result.transaction) {
        setEarnedPoints(result.transaction.pointsEarned);
      }
    } catch (e) {
      toast({ title: "Error", description: "Failed to award points.", variant: "destructive" });
    }
  };

  if (earnedPoints !== null) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center p-8 gap-8">
        <div className="neumorphic rounded-3xl p-10 flex flex-col items-center gap-4 w-full max-w-sm">
          <div className="w-20 h-20 rounded-full bg-primary flex items-center justify-center primary-glow">
            <span className="text-3xl text-primary-foreground font-black">+</span>
          </div>
          <p className="text-muted-foreground font-semibold text-lg">Points Earned</p>
          <p className="text-6xl font-black text-foreground">{Number(earnedPoints).toFixed(3)}</p>
          <p className="text-muted-foreground text-sm">
            {liters}L {fuelType} × {MULTIPLIER[fuelType]} = <strong>{Number(earnedPoints).toFixed(3)} pts</strong>
          </p>
        </div>
        <Button
          onClick={() => setLocation(`/customers/${customerId}`)}
          className="w-full h-16 rounded-full bg-primary text-primary-foreground text-xl font-bold primary-glow border-none"
        >
          Done
        </Button>
      </div>
    );
  }

  if (duplicatePoints !== null) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center p-8 gap-6">
        <div className="neumorphic rounded-3xl p-8 flex flex-col items-center gap-4 w-full max-w-sm text-center">
          <Bell className="w-12 h-12 text-amber-500" />
          <h1 className="text-2xl font-black text-foreground">Possible Duplicate</h1>
          <p className="text-muted-foreground">
            {duplicatePoints.toFixed(3)} points were held for review. They have not been added to the customer’s balance.
          </p>
        </div>
        <Button onClick={() => setLocation('/notifications')} className="w-full max-w-sm h-14 rounded-full text-lg font-bold">
          Review Notification
        </Button>
        <Button variant="ghost" onClick={() => setLocation(`/customers/${customerId}`)} className="w-full max-w-sm">
          Done
        </Button>
      </div>
    );
  }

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
                <span className="block">{type}</span>
                <span className="block text-xs font-normal opacity-70">×{MULTIPLIER[type]}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <label className="text-foreground font-semibold px-2">Liters Purchased</label>
          <div className="relative">
            <span className="absolute left-6 top-1/2 -translate-y-1/2 text-lg font-bold text-muted-foreground">L</span>
            <Input
              type="number"
              value={liters}
              onChange={(e) => setLiters(e.target.value)}
              className="h-20 rounded-3xl neumorphic-inset border-none bg-background pl-12 pr-6 text-3xl font-bold placeholder:text-muted-foreground/30 focus-visible:ring-primary"
              placeholder="0.00"
              min="0"
              step="any"
            />
          </div>
        </div>

        {previewPoints !== null && (
          <div className="neumorphic-inset rounded-2xl px-6 py-4 flex items-center justify-between">
            <span className="text-muted-foreground font-medium">Points to earn</span>
            <span className="text-3xl font-black text-primary">+{previewPoints?.toFixed(3)}</span>
          </div>
        )}

        <div className="pt-4">
          <Button
            onClick={handleSubmit}
            disabled={earnMutation.isPending || !previewPoints}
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
