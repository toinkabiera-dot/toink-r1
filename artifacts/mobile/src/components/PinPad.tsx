//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState } from 'react';
import { useVerifyPin } from '@workspace/api-client-react';
import { getStationSession, setStaffSession, StaffSession } from '@/lib/session';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface PinPadProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: (staff: StaffSession) => void;
  title?: string;
}

export function PinPad({ open, onOpenChange, onSuccess, title = "Enter Staff PIN" }: PinPadProps) {
  const [pin, setPin] = useState('');
  const verifyPinMutation = useVerifyPin();
  const { toast } = useToast();

  const handleDigit = (digit: string) => {
    if (pin.length < 4) {
      setPin(prev => prev + digit);
    }
  };

  const handleBackspace = () => {
    setPin(prev => prev.slice(0, -1));
  };

  const handleSubmit = async () => {
    if (pin.length !== 4) return;

    const station = getStationSession();
    if (!station) return;

    try {
      const result = await verifyPinMutation.mutateAsync({
        data: { stationId: station.stationId, pin }
      });

      if (result.valid && result.staff) {
        const staffSession = {
          staffId: result.staff.id,
          staffName: result.staff.fullName,
        };
        setStaffSession(staffSession);
        onSuccess(staffSession);
        setPin('');
        onOpenChange(false);
      } else {
        toast({
          title: "Invalid PIN",
          description: "Please check your PIN and try again.",
          variant: "destructive"
        });
        setPin('');
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to verify PIN.",
        variant: "destructive"
      });
      setPin('');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        overlayClassName="pin-pad-dialog-overlay"
        className="pin-pad-dialog-content sm:max-w-[400px] bg-background border-none neumorphic p-8"
      >
        <DialogHeader>
          <DialogTitle className="text-center text-2xl font-bold text-foreground mb-4">
            {title}
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col items-center space-y-8">
          {/* PIN Display */}
          <div className="flex justify-center space-x-4 mb-4">
            {[0, 1, 2, 3].map((i) => (
              <div 
                key={i} 
                className={`w-4 h-4 rounded-full transition-all duration-200 ${
                  i < pin.length ? 'bg-primary primary-glow' : 'bg-input neumorphic-inset'
                }`}
              />
            ))}
          </div>

          {/* Keypad */}
          <div className="grid grid-cols-3 gap-6 w-full max-w-[280px]">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
              <button
                key={digit}
                onClick={() => handleDigit(digit.toString())}
                className="w-16 h-16 rounded-full mx-auto neumorphic text-2xl font-semibold text-foreground active:neumorphic-inset transition-all flex items-center justify-center"
              >
                {digit}
              </button>
            ))}
            <div /> {/* Empty space for bottom left */}
            <button
              onClick={() => handleDigit('0')}
              className="w-16 h-16 rounded-full mx-auto neumorphic text-2xl font-semibold text-foreground active:neumorphic-inset transition-all flex items-center justify-center"
            >
              0
            </button>
            <button
              onClick={handleBackspace}
              className="w-16 h-16 rounded-full mx-auto neumorphic text-xl font-semibold text-foreground active:neumorphic-inset transition-all flex items-center justify-center text-muted-foreground"
            >
              ⌫
            </button>
          </div>

          <Button 
            onClick={handleSubmit} 
            disabled={pin.length !== 4 || verifyPinMutation.isPending}
            className="w-full max-w-[280px] h-14 rounded-full bg-primary text-primary-foreground text-lg font-bold primary-glow border-none hover:bg-primary/90 disabled:opacity-50"
          >
            {verifyPinMutation.isPending ? <Loader2 className="w-6 h-6 animate-spin" /> : "Confirm"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
