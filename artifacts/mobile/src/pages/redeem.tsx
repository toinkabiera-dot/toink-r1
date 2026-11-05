//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useEffect, useRef, useCallback } from 'react';
import { useRoute, useLocation } from 'wouter';
import { getStationSession, getStaffSession } from '@/lib/session';
import { useGetCustomer, getGetCustomerQueryKey } from '@workspace/api-client-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, ChevronLeft, ChevronRight, Gift, Loader2, MessageSquare, ShieldCheck, Clock, RefreshCw, Sparkles, X } from 'lucide-react';
import { PinPad } from '@/components/PinPad';

type SmsStep = 'idle' | 'sending' | 'awaiting_code' | 'verifying' | 'done' | 'expired';
type Reward = {
  id: number;
  name: string;
  imageUrl: string | null;
  pointsRequired: number;
  description: string | null;
};

// API server is always at /api on the same origin regardless of this app's base path.
const API_ROOT = '/api';

/** Parse a fetch Response safely — never throws on empty or non-JSON bodies. */
async function safeJson(res: Response): Promise<Record<string, any>> {
  const text = await res.text();
  if (!text) return {};
  try { return JSON.parse(text); } catch { return { error: text }; }
}

async function requestSmsCode(customerId: number): Promise<{ expiresInSeconds: number; expiresAt: number; reused?: boolean }> {
  const res = await fetch(`${API_ROOT}/request-redeem-sms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ customerId }),
  });
  const data = await safeJson(res);
  if (!res.ok) throw new Error(data.error ?? `Server error ${res.status}`);
  return data as { expiresInSeconds: number; expiresAt: number; reused?: boolean };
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

/** Format seconds → "MM:SS" */
function formatCountdown(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

const SS_KEY = (id: number) => `r1_redeem_expires_${id}`;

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
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [rewardsLoading, setRewardsLoading] = useState(true);
  const [rewardsError, setRewardsError] = useState(false);
  const rewardsCarouselRef = useRef<HTMLDivElement>(null);

  // Countdown timer state
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [secsLeft, setSecsLeft] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // In-flight guards — prevents concurrent fetch calls from rapid double-clicks.
  // Using refs (not state) so the guard is synchronous and never stale.
  const isSendingRef = useRef(false);
  const isVerifyingRef = useRef(false);

  const { data: customer } = useGetCustomer(customerId, {
    query: { enabled: !!customerId, queryKey: getGetCustomerQueryKey(customerId) },
  });

  const loadRewards = useCallback(async () => {
    setRewardsLoading(true);
    setRewardsError(false);
    try {
      const response = await fetch(`${API_ROOT}/rewards/active`);
      if (!response.ok) throw new Error(`Could not load rewards (${response.status})`);
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error('Unexpected rewards response');
      setRewards(data);
    } catch {
      setRewardsError(true);
    } finally {
      setRewardsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRewards();
  }, [loadRewards]);

  // ── Restore active session from sessionStorage on mount ─────────────────────
  useEffect(() => {
    const saved = sessionStorage.getItem(SS_KEY(customerId));
    if (saved) {
      const ts = Number(saved);
      if (ts > Date.now()) {
        setExpiresAt(ts);
        setSmsStep('awaiting_code');
      } else {
        sessionStorage.removeItem(SS_KEY(customerId));
      }
    }
  }, [customerId]);

  // ── Tick the countdown whenever expiresAt changes ───────────────────────────
  const startTimer = useCallback((ts: number) => {
    if (timerRef.current) clearInterval(timerRef.current);
    const tick = () => {
      const left = Math.max(0, Math.floor((ts - Date.now()) / 1000));
      setSecsLeft(left);
      if (left === 0) {
        if (timerRef.current) clearInterval(timerRef.current);
        timerRef.current = null;
        setSmsStep('expired');
        sessionStorage.removeItem(SS_KEY(customerId));
      }
    };
    tick();
    timerRef.current = setInterval(tick, 1000);
  }, [customerId]);

  useEffect(() => {
    if (expiresAt && expiresAt > Date.now()) {
      startTimer(expiresAt);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [expiresAt, startTimer]);

  // ── Send fresh SMS code ───────────────────────────────────────────────────────
  const handleSendSms = async () => {
    // Synchronous in-flight guard — blocks concurrent calls from rapid double-clicks
    // before React re-renders the disabled button state.
    if (isSendingRef.current) return;
    isSendingRef.current = true;

    const staff = getStaffSession();
    if (!station || !staff) { isSendingRef.current = false; setShowPin(true); return; }

    if (!points || isNaN(Number(points)) || Number(points) <= 0) {
      isSendingRef.current = false;
      toast({ title: 'Invalid amount', description: 'Please enter a valid points amount.', variant: 'destructive' });
      return;
    }
    if (customer && Number(points) > customer.points) {
      isSendingRef.current = false;
      toast({ title: 'Insufficient points', description: `Customer only has ${customer.points} points.`, variant: 'destructive' });
      return;
    }

    setSmsStep('sending');
    try {
      const result = await requestSmsCode(customerId);
      // Use the exact expiresAt from the server — it knows the actual expiry time.
      const ts = result.expiresAt ?? (Date.now() + (result.expiresInSeconds ?? 120) * 1000);
      setExpiresAt(ts);
      sessionStorage.setItem(SS_KEY(customerId), String(ts));
      setSmsStep('awaiting_code');
      toast({
        title: 'Code Sent',
        description: `A 4-digit verification code was sent to the customer's phone. Valid for ${result.expiresInSeconds ?? 120} seconds.`,
      });
    } catch (e) {
      setSmsStep('idle');
      toast({ title: 'SMS Failed', description: e instanceof Error ? e.message : 'Could not send verification code.', variant: 'destructive' });
    } finally {
      isSendingRef.current = false;
    }
  };

  // ── Verify and redeem ────────────────────────────────────────────────────────
  const handleVerifyAndRedeem = async () => {
    // Synchronous in-flight guard — blocks double-submission before React re-render.
    if (isVerifyingRef.current) return;
    isVerifyingRef.current = true;

    const staff = getStaffSession();
    if (!station || !staff) { isVerifyingRef.current = false; setShowPin(true); return; }

    if (!smsCode || smsCode.trim().length !== 4) {
      isVerifyingRef.current = false;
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
      sessionStorage.removeItem(SS_KEY(customerId));
      if (timerRef.current) clearInterval(timerRef.current);
      toast({ title: 'Verification Successful', description: `Points redeemed. New balance: ${result.newBalance} points.` });
      setLocation(`/customers/${customerId}`);
    } catch (e) {
      setSmsStep('awaiting_code');
      const raw = e instanceof Error ? e.message : 'Verification failed.';
      // Map server reason codes → user-friendly messages
      const friendlyMsg =
        raw.includes('mismatch') || raw.includes('Invalid verification')
          ? 'Invalid code. Please re-read the SMS and try again.'
          : raw.includes('expired') || raw.includes('Expired')
          ? 'The code has expired. Please request a new one.'
          : raw.includes('not found') || raw.includes('No verification')
          ? 'No active code found. Please request a new one.'
          : raw.includes('already been used')
          ? 'This code was already used. Please request a new one.'
          : raw;
      toast({ title: 'Verification Failed', description: friendlyMsg, variant: 'destructive' });
    } finally {
      isVerifyingRef.current = false;
    }
  };

  // ── Reset to request a fresh code ────────────────────────────────────────────
  const handleReset = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setSmsStep('idle');
    setSmsCode('');
    setExpiresAt(null);
    setSecsLeft(0);
    sessionStorage.removeItem(SS_KEY(customerId));
  };

  const isPending = smsStep === 'sending' || smsStep === 'verifying';
  const codeActive = smsStep === 'awaiting_code' || smsStep === 'verifying';
  const codeExpired = smsStep === 'expired';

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
              onChange={(e) => {
                setPoints(e.target.value);
                // Only reset to idle if no active/expired code session
                if (smsStep === 'idle') { setSmsCode(''); }
              }}
              disabled={codeActive || isPending}
              className="h-20 rounded-3xl neumorphic-inset border-none bg-background px-8 text-3xl font-bold placeholder:text-muted-foreground/30 focus-visible:ring-primary text-center"
              placeholder="0"
            />
          </div>
        </div>

        {/* Reward carousel */}
        <section className="space-y-3" aria-label="Available rewards">
          <div className="flex items-center justify-between gap-3 px-1">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                <h2 className="font-bold text-foreground">Choose a Reward</h2>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">Swipe to browse · tap a reward to fill its points</p>
            </div>
            {rewards.length > 1 && (
              <div className="flex shrink-0 gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  aria-label="Previous rewards"
                  onClick={() => rewardsCarouselRef.current?.scrollBy({ left: -280, behavior: 'smooth' })}
                  className="h-9 w-9 rounded-full neumorphic p-0"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  aria-label="Next rewards"
                  onClick={() => rewardsCarouselRef.current?.scrollBy({ left: 280, behavior: 'smooth' })}
                  className="h-9 w-9 rounded-full neumorphic p-0"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>

          {rewardsLoading ? (
            <div className="neumorphic h-64 animate-pulse rounded-3xl" aria-label="Loading rewards" />
          ) : rewardsError ? (
            <div className="neumorphic rounded-2xl p-5 text-center">
              <p className="text-sm text-muted-foreground">Rewards couldn’t be loaded.</p>
              <Button type="button" variant="ghost" onClick={() => void loadRewards()} className="mt-2 text-primary">
                Try again
              </Button>
            </div>
          ) : rewards.length === 0 ? (
            <div className="neumorphic rounded-2xl p-5 text-center">
              <Gift className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
              <p className="text-sm font-semibold text-foreground">No rewards available</p>
              <p className="mt-1 text-xs text-muted-foreground">Active rewards will appear here.</p>
            </div>
          ) : (
            <div
              ref={rewardsCarouselRef}
              className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {rewards.map((reward) => {
                const selected = Number(points) === reward.pointsRequired;
                const insufficient = typeof customer?.points === 'number' && reward.pointsRequired > customer.points;
                const locked = codeActive || isPending;
                return (
                  <div key={reward.id} className="relative min-w-[82%] max-w-[360px] snap-start sm:min-w-[72%]">
                  <button
                    type="button"
                    data-reward-card
                    aria-pressed={selected}
                    aria-label={`${reward.name}, ${reward.pointsRequired.toLocaleString()} points${insufficient ? ', not enough points' : ''}`}
                    disabled={locked || insufficient}
                    onClick={() => setPoints(String(reward.pointsRequired))}
                    className={`group relative block w-full overflow-hidden rounded-3xl border text-left shadow-lg transition-all ${
                      selected
                        ? 'border-primary ring-2 ring-primary/30'
                        : 'border-white/70'
                    } ${insufficient || locked ? 'cursor-not-allowed opacity-60' : 'active:scale-[0.98]'}`}
                  >
                    <div className="relative h-40 overflow-hidden bg-gradient-to-br from-primary/15 via-secondary to-background">
                      {reward.imageUrl ? (
                        <img
                          src={reward.imageUrl}
                          alt={reward.name}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center bg-gradient-to-br from-primary/15 via-background to-secondary">
                          <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-white/75 text-primary shadow-xl">
                            <Gift className="h-10 w-10" />
                          </div>
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-transparent to-slate-950/10" />
                      <span className="absolute left-4 top-4 rounded-full border border-white/30 bg-black/25 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-white backdrop-blur">
                        {selected ? 'Selected' : 'Reward'}
                      </span>
                      <span className="absolute bottom-4 left-4 right-4 line-clamp-1 text-xl font-extrabold text-white drop-shadow">
                        {reward.name}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3 bg-card p-4">
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Points required</p>
                        {reward.description && (
                          <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{reward.description}</p>
                        )}
                      </div>
                      <span className="shrink-0 rounded-full bg-primary/10 px-3 py-1.5 text-sm font-extrabold tabular-nums text-primary">
                        {reward.pointsRequired.toLocaleString(undefined, { maximumFractionDigits: 3 })} pts
                      </span>
                    </div>
                  </button>
                  {selected && !locked && (
                    <button
                      type="button"
                      aria-label={`Cancel ${reward.name} selection`}
                      onClick={() => setPoints('')}
                      className="absolute right-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/95 px-3 py-1.5 text-xs font-bold text-slate-800 shadow-lg transition-colors hover:bg-white"
                    >
                      <X className="h-3.5 w-3.5" />
                      Cancel
                    </button>
                  )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Step 2 — SMS code input */}
        {(codeActive || codeExpired) && (
          <div className="space-y-4">
            {/* Countdown / Expired info panel */}
            <div className={`p-4 rounded-2xl flex items-start gap-3 ${codeExpired ? 'neumorphic border border-destructive/30' : 'neumorphic'}`}>
              {codeExpired ? (
                <>
                  <Clock className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
                  <p className="text-sm text-destructive leading-snug font-medium">
                    The verification code has expired. Please request a new code.
                  </p>
                </>
              ) : (
                <>
                  <Clock className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-sm text-muted-foreground leading-snug">
                      A 4-digit code was sent to the customer's registered mobile number.
                      Ask the customer to read the code to you.
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Code expires in</span>
                      <span className={`text-base font-bold tabular-nums ${secsLeft < 60 ? 'text-destructive' : 'text-primary'}`}>
                        {formatCountdown(secsLeft)}
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>

            {!codeExpired && (
              <>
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
              </>
            )}
          </div>
        )}

        {/* Action buttons */}
        <div className="pt-4 space-y-3">

          {/* idle — send first code */}
          {smsStep === 'idle' && (
            <Button
              onClick={handleSendSms}
              disabled={!points}
              className="w-full h-16 rounded-full bg-primary text-primary-foreground text-xl font-bold primary-glow border-none hover:bg-primary/90 disabled:opacity-50"
            >
              <MessageSquare className="w-5 h-5 mr-2" />
              Send SMS Code
            </Button>
          )}

          {/* sending spinner */}
          {smsStep === 'sending' && (
            <Button disabled className="w-full h-16 rounded-full bg-primary text-primary-foreground text-xl font-bold border-none opacity-70">
              <Loader2 className="w-6 h-6 animate-spin mr-2" /> Sending Code…
            </Button>
          )}

          {/* awaiting / verifying — verify button + resend (disabled with timer) */}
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

              {/* Resend is blocked while timer runs — shows remaining time */}
              <Button
                variant="ghost"
                disabled
                className="w-full h-12 rounded-full text-muted-foreground text-sm opacity-70 cursor-not-allowed"
              >
                <Clock className="w-4 h-4 mr-1.5" />
                Resend available in {formatCountdown(secsLeft)}
              </Button>
            </>
          )}

          {/* expired — request new code */}
          {smsStep === 'expired' && (
            <>
              <Button
                onClick={handleSendSms}
                className="w-full h-16 rounded-full bg-primary text-primary-foreground text-xl font-bold primary-glow border-none hover:bg-primary/90"
              >
                <RefreshCw className="w-5 h-5 mr-2" />
                Request New Code
              </Button>
              <Button
                variant="ghost"
                onClick={handleReset}
                className="w-full h-12 rounded-full text-muted-foreground text-sm"
              >
                Cancel &amp; go back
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
