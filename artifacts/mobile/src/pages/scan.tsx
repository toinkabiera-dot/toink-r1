import { useState } from 'react';
import { useLocation } from 'wouter';
import { findCustomerByPhone, findCustomerByQr } from '@workspace/api-client-react';
import { getStationSession } from '@/lib/session';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, Search, Loader2 } from 'lucide-react';

export default function Scan() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const station = getStationSession();

  const [phone, setPhone] = useState('');
  const [qrCode, setQrCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handlePhoneSearch = async () => {
    if (!phone) return;
    setIsLoading(true);
    try {
      const data = await findCustomerByPhone(phone, { stationId: station?.stationId ?? 0 });
      if (data && data.id) {
        setLocation(`/customers/${data.id}`);
      } else {
        toast({ title: "Not Found", description: "Customer not found.", variant: "destructive" });
      }
    } catch (e) {
      toast({ title: "Not Found", description: "Customer not found.", variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  const handleQrSearch = async () => {
    if (!qrCode) return;
    setIsLoading(true);
    try {
      const data = await findCustomerByQr(qrCode);
      if (data && data.id) {
        setLocation(`/customers/${data.id}`);
      } else {
        toast({ title: "Not Found", description: "Customer not found.", variant: "destructive" });
      }
    } catch (e) {
      toast({ title: "Not Found", description: "Customer not found.", variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col p-4">
      <div className="flex items-center mb-8 mt-4">
        <Button 
          variant="ghost" 
          onClick={() => setLocation('/dashboard')}
          className="mr-4 w-12 h-12 rounded-full neumorphic text-foreground active:neumorphic-inset"
          disabled={isLoading}
        >
          <ArrowLeft className="w-6 h-6" />
        </Button>
        <h1 className="text-2xl font-bold text-foreground">Find Customer</h1>
      </div>

      <div className="space-y-8">
        
        <div className="space-y-4">
          <label className="text-foreground font-semibold px-2">By Phone Number</label>
          <div className="flex space-x-4">
            <Input 
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="flex-1 h-14 rounded-2xl neumorphic-inset border-none bg-background px-6 text-lg placeholder:text-muted-foreground/50 focus-visible:ring-primary"
              placeholder="Enter phone..."
              disabled={isLoading}
            />
            <Button 
              onClick={handlePhoneSearch}
              disabled={isLoading}
              className="w-14 h-14 rounded-2xl bg-primary text-primary-foreground primary-glow border-none"
            >
              {isLoading ? <Loader2 className="w-6 h-6 animate-spin" /> : <Search className="w-6 h-6" />}
            </Button>
          </div>
        </div>

        <div className="relative py-4">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t border-border"></span>
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-background px-2 text-muted-foreground font-bold">Or</span>
          </div>
        </div>

        <div className="space-y-4">
          <label className="text-foreground font-semibold px-2">By QR Code (Manual entry)</label>
          <div className="flex space-x-4">
            <Input 
              type="text"
              value={qrCode}
              onChange={(e) => setQrCode(e.target.value)}
              className="flex-1 h-14 rounded-2xl neumorphic-inset border-none bg-background px-6 text-lg placeholder:text-muted-foreground/50 focus-visible:ring-primary"
              placeholder="Enter QR string..."
              disabled={isLoading}
            />
            <Button 
              onClick={handleQrSearch}
              disabled={isLoading}
              className="w-14 h-14 rounded-2xl bg-primary text-primary-foreground primary-glow border-none"
            >
              {isLoading ? <Loader2 className="w-6 h-6 animate-spin" /> : <Search className="w-6 h-6" />}
            </Button>
          </div>
        </div>

      </div>
    </div>
  );
}
