import { useState } from 'react';
import { useRoute, useLocation } from 'wouter';
import { getStationSession, getStaffSession } from '@/lib/session';
import { useGetCustomer, getGetCustomerQueryKey } from '@workspace/api-client-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, Loader2, MessageSquare, ShieldCheck } from 'lucide-react';
import { PinPad } from '@/components/PinPad';

type SmsStep = 'idle' | 'sending' | 'awaiting_code' | 'verifying' | 'done';

// API server is always at /api on the same origin regardless of this app's base path.
// Do NOT derive this from import.meta.env.BASE_URL — that is the mobile app prefix
// (/mobile/) and would produce /mobile/api/... which routes to the wrong server.
const API_ROOT = '/api';

/** Parse a fetch Response safely — never throws on empty or non-JSON bodies. */
async function safeJson(res: Response): Promise<Record<string, any>> {
  const text = await res.text();
  if (!text) return {};
  try { return JSON.parse(text); } catch { return { error: text }; }
}

async function requestSmsCode(customerId: number): Promise<{ expiresInMinutes: number }> {
  const res = await fetch(`${API_ROOT}/request-redeem-sms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ customerId }),
  });
  const data = await safeJson(res);
  if (!res.ok) throw new Error(data.error ?? `Server error ${res.status}`);
  return data as { expiresInMinutes: number };
}

async function confirmRedeem(params: {
  customerId: number;
  pin: string;
  stationId: number;
  staffId: number;
  pointsToRedeem: number;
}): Promise<{ newBalance: number }> {
  const res = await fetch(`${API_ROOT}/confirm-redeem`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await safeJson(res);
  if (!res.ok) throw new Error(data.error ?? `Server error ${res.status}`);
  return data as { newBalance: number };
}

export default function RedeemPoints() {
  const [, params] = useRoute('/redeem/:customerId');
  const [, setLocation] = useLocation();
  const customerId = Number(params?.customerId);
  const { toast } = useToast();

  const station = getStationSession();
  const [showPin, setShowPin] = useState(!getStaffSession());

  const [points, setPoints] = useState('');
  const [smsStep, setSmsStep] = useState<SmsStep>('idle');
  const [smsCode, setSmsCode] = useState('');
  const [expireMin, setExpireMin] = useState(60);

  const { data: customer } = useGetCustomer(customerId, {
    query: { enabled: !!customerId, queryKey: getGetCustomerQueryKey(customerId) },
  });

  const handleSendSms = async () => {
    const staff = getStaffSession();
    if (!station || !staff) { setShowPin(true); return; }

    if (!points || isNaN(Number(points)) || Number(points) <= 0) {
      toast({ title: 'Invalid amount', description: 'Please enter a valid points amount.', variant: 'destructive' });
      return;
    }
    if (customer && Number(points) > customer.points) {
      toast({ title: 'Insufficient points', description: `Customer only has ${customer.points} points.`, variant: 'destructive' });
      return;
    }

    setSmsStep('sending');
    try {
      const result = await requestSmsCode(customerId);
      setExpireMin(result.expiresInMinutes ?? 60);
      setSmsStep('awaiting_code');
      toast({ title: 'Code Sent', description: `A 4-digit verification code was sent to the customer's phone. Valid for ${result.expiresInMinutes ?? 60} minutes.` });
    } catch (e) {
      setSmsStep('idle');
      toast({ title: 'SMS Failed', description: e instanceof Error ? e.message : 'Could not send verification code.', variant: 'destructive' });
    }
  };

  const handleVerifyAndRedeem = async () => {
    const staff = getStaffSession();
    if (!station || !staff) { setShowPin(true); return; }

    if (!smsCode || smsCode.trim().length !== 4) {
      toast({ title: 'Invalid code', description: 'Please enter the 4-digit code received via SMS.', variant: 'destructive' });
      return;
    }

    setSmsStep('verifying');
    try {
      const result = await confirmRedeem({
        customerId,
        pin: smsCode.trim(),
        stationId: station.stationId,
        staffId: staff.staffId,
        pointsToRedeem: Number(points),
      });
      setSmsStep('done');
      toast({ title: 'Success!', description: `Points redeemed. New balance: ${result.newBalance} points.` });
      setLocation(`/customers/${customerId}`);
    } catch (e) {
      setSmsStep('awaiting_code');
      const msg = e instanceof Error ? e.message : 'Verification failed.';
      toast({ title: 'Verification Failed', description: msg, variant: 'destructive' });
    }
  };

  const isPending = smsStep === 'sending' || smsStep === 'verifying';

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

        {/* Step 1 — Points input */}
        <div className="space-y-4">
          <label className="text-foreground font-semibold px-2">Points to Redeem</label>
          <div className="relative">
            <Input
              type="number"
              value={points}
              onChange={(e) => { setPoints(e.target.value); if (smsStep !== 'idle') setSmsStep('idle'); setSmsCode(''); }}
              disabled={smsStep === 'awaiting_code' || isPending}
              className="h-20 rounded-3xl neumorphic-inset border-none bg-background px-8 text-3xl font-bold placeholder:text-muted-foreground/30 focus-visible:ring-primary text-center"
              placeholder="0"
            />
          </div>
        </div>

        {/* Step 2 — SMS code input (shown after code is sent) */}
        {(smsStep === 'awaiting_code' || smsStep === 'verifying') && (
          <div className="space-y-4">
            <div className="neumorphic p-4 rounded-2xl flex items-start gap-3">
              <MessageSquare className="w-5 h-5 text-primary shrink-0 mt-0.5" />
              <p className="text-sm text-muted-foreground leading-snug">
                A 4-digit code was sent to the customer's registered mobile number.
                It is valid for <strong>{expireMin} minutes</strong>. Ask the customer
                to read the code to you.
              </p>
            </div>
            <label className="text-foreground font-semibold px-2">Enter Verification Code</label>
            <Input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={smsCode}
              onChange={(e) => setSmsCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
              disabled={isPending}
              className="h-20 rounded-3xl neumorphic-inset border-none bg-background px-8 text-3xl font-bold placeholder:text-muted-foreground/30 focus-visible:ring-primary text-center tracking-[0.5em]"
              placeholder="••••"
            />
          </div>
        )}

        {/* Action buttons */}
        <div className="pt-4 space-y-3">
          {smsStep === 'idle' && (
            <Button
              onClick={handleSendSms}
              disabled={isPending || !points}
              className="w-full h-16 rounded-full bg-primary text-primary-foreground text-xl font-bold primary-glow border-none hover:bg-primary/90 disabled:opacity-50"
            >
              <MessageSquare className="w-5 h-5 mr-2" />
              Send SMS Code
            </Button>
          )}

          {smsStep === 'sending' && (
            <Button disabled className="w-full h-16 rounded-full bg-primary text-primary-foreground text-xl font-bold border-none opacity-70">
              <Loader2 className="w-6 h-6 animate-spin mr-2" /> Sending Code…
            </Button>
          )}

          {(smsStep === 'awaiting_code' || smsStep === 'verifying') && (
            <>
              <Button
                onClick={handleVerifyAndRedeem}
                disabled={isPending || smsCode.length !== 4}
                className="w-full h-16 rounded-full bg-primary text-primary-foreground text-xl font-bold primary-glow border-none hover:bg-primary/90 disabled:opacity-50"
              >
                {smsStep === 'verifying'
                  ? <><Loader2 className="w-6 h-6 animate-spin mr-2" /> Verifying…</>
                  : <><ShieldCheck className="w-5 h-5 mr-2" /> Verify &amp; Redeem</>
                }
              </Button>
              <Button
                variant="ghost"
                onClick={() => { setSmsStep('idle'); setSmsCode(''); }}
                disabled={isPending}
                className="w-full h-12 rounded-full text-muted-foreground text-sm"
              >
                Resend / Change amount
              </Button>
            </>
          )}
        </div>
      </div>

      <PinPad
        open={showPin}
        onOpenChange={(open) => {
          if (!open && !getStaffSession()) setLocation(`/customers/${customerId}`);
          setShowPin(open);
        }}
        onSuccess={() => setShowPin(false)}
      />
    </div>
  );
}
