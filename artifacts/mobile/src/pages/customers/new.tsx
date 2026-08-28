//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState } from 'react';
import { useLocation } from 'wouter';
import { QRCodeSVG } from 'qrcode.react';
import { useCreateCustomer } from '@workspace/api-client-react';
import { getStationSession } from '@/lib/session';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Loader2, ArrowLeft } from 'lucide-react';

export default function NewCustomer() {
  const station = getStationSession();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  
  const createMutation = useCreateCustomer();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [createdQr, setCreatedQr] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<number | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!station) return;
    if (!fullName || !phone) {
      toast({ title: "Error", description: "Name and phone are required", variant: "destructive" });
      return;
    }

    try {
      const result = await createMutation.mutateAsync({
        stationId: station.stationId,
        data: { fullName, phone }
      });

      setCreatedQr(result.qrCode);
      setCreatedId(result.id);
      
      toast({ title: "Success", description: "Customer registered successfully!" });
    } catch (error: unknown) {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 409) {
        toast({ title: "Duplicate Phone", description: "Phone number already registered. Please use a different number.", variant: "destructive" });
      } else {
        toast({ title: "Error", description: "Failed to create customer", variant: "destructive" });
      }
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col p-4">
      <div className="flex items-center mb-8 mt-4">
        <Button 
          variant="ghost" 
          onClick={() => createdId ? setLocation(`/customers/${createdId}`) : setLocation('/dashboard')}
          className="mr-4 w-12 h-12 rounded-full neumorphic text-foreground active:neumorphic-inset"
        >
          <ArrowLeft className="w-6 h-6" />
        </Button>
        <h1 className="text-2xl font-bold text-foreground">New Customer</h1>
      </div>

      {!createdQr ? (
        <form onSubmit={handleSubmit} className="space-y-6 flex-1">
          <div className="space-y-2">
            <Label htmlFor="fullName" className="text-foreground font-medium ml-1">Full Name</Label>
            <Input 
              id="fullName"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="h-14 rounded-2xl neumorphic-inset border-none bg-background px-6 text-lg placeholder:text-muted-foreground/50 focus-visible:ring-primary"
              placeholder="Juan Dela Cruz"
            />
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="phone" className="text-foreground font-medium ml-1">Phone Number</Label>
            <Input 
              id="phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="h-14 rounded-2xl neumorphic-inset border-none bg-background px-6 text-lg placeholder:text-muted-foreground/50 focus-visible:ring-primary"
              placeholder="0917 123 4567"
            />
          </div>

          <div className="pt-8">
            <Button 
              type="submit" 
              disabled={createMutation.isPending}
              className="w-full h-16 rounded-full bg-primary text-primary-foreground text-xl font-bold primary-glow border-none hover:bg-primary/90 disabled:opacity-50"
            >
              {createMutation.isPending ? <Loader2 className="w-8 h-8 animate-spin" /> : "Register Customer"}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center space-y-8">
          <div className="p-8 neumorphic bg-white rounded-3xl">
            <QRCodeSVG value={createdQr} size={250} level="H" />
          </div>
          <div className="text-center">
            <h2 className="text-2xl font-bold text-foreground mb-2">{fullName}</h2>
            <p className="text-lg text-muted-foreground">{phone}</p>
          </div>
          
          <Button 
            onClick={() => setLocation(`/customers/${createdId}`)}
            className="w-full h-16 rounded-full bg-primary text-primary-foreground text-xl font-bold primary-glow border-none hover:bg-primary/90 mt-8"
          >
            Go to Profile
          </Button>
        </div>
      )}
    </div>
  );
}
