//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useEffect, useRef, useCallback } from 'react';
import { useRoute, useLocation } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { getStationSession, getStaffSession } from '@/lib/session';
import { useGetCustomer, getGetCustomerQueryKey } from '@workspace/api-client-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { RewardCarousel, type RewardCarouselItem } from '@/components/RewardCarousel';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, Loader2, MessageSquare, ShieldCheck, Clock, RefreshCw } from 'lucide-react';
import { PinPad } from '@/components/PinPad';
import { formatPoints, truncatePoints } from '@/lib/points';
import { cacheCustomers, getCachedCustomer, getOfflineActions, putOfflineAction, removeOfflineAction, type CachedCustomer, type OfflineRedeemDraft } from '@/lib/offline-store';

type SmsStep = 'idle' | 'sending' | 'awaiting_code' | 'verifying' | 'done' | 'expired';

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
  idempotencyKey: string;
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
  const [selectedRewardIds, setSelectedRewardIds] = useState<number[]>([]);
  const [smsStep, setSmsStep] = useState<SmsStep>('idle');
  const [smsCode, setSmsCode] = useState('');
  const [offlineDraft, setOfflineDraft] = useState<OfflineRedeemDraft | null>(null);

  // Countdown timer state
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [secsLeft, setSecsLeft] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // In-flight guards — prevents concurrent fetch calls from rapid double-clicks.
  // Using refs (not state) so the guard is synchronous and never stale.
  const isSendingRef = useRef(false);
  const isVerifyingRef = useRef(false);
  const redeemAttemptKeyRef = useRef<string | null>(null);

  const { data: onlineCustomer } = useGetCustomer(customerId, {
    query: { enabled: !!customerId, queryKey: getGetCustomerQueryKey(customerId) },
  });
  const [cachedCustomer, setCachedCustomer] = useState<CachedCustomer | undefined>();
  const customer = onlineCustomer ?? cachedCustomer;

  useEffect(() => {
    if (!station || !customerId) return;
    void getCachedCustomer(customerId, station.stationId).then(setCachedCustomer).catch(() => {});
  }, [customerId, station?.stationId]);
  useEffect(() => {
    if (!onlineCustomer) return;
    void cacheCustomers([onlineCustomer as CachedCustomer]).then(() => setCachedCustomer(onlineCustomer as CachedCustomer)).catch(() => {});
  }, [onlineCustomer]);

  useEffect(() => {
    if (!station || !customerId) return;
    void getOfflineActions(station.stationId).then(actions => {
      const draft = actions.find((action): action is OfflineRedeemDraft => action.kind === 'redeem' && action.customerId === customerId);
      if (draft) {
        setOfflineDraft(draft);
        setPoints(String(draft.pointsToRedeem));
      }
    }).catch(() => {});
  }, [customerId, station?.stationId]);

  const {
    data: activeRewards = [],
    isLoading: rewardsLoading,
    isError: rewardsFailed,
    error: rewardsError,
    refetch: refetchRewards,
  } = useQuery<RewardCarouselItem[]>({
    queryKey: ['mobile-active-rewards'],
    queryFn: async ({ signal }) => {
      const response = await fetch(`${API_ROOT}/rewards/active`, { signal });
      if (!response.ok) throw new Error(`Request failed (${response.status})`);
      const result: unknown = await response.json();
      if (!Array.isArray(result)) throw new Error('The rewards response was not a list.');
      return result as RewardCarouselItem[];
    },
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
    retry: 1,
  });

  useEffect(() => {
    if (selectedRewardIds.length === 0) return;

    const validIds = selectedRewardIds.filter((id) => activeRewards.some((reward) => reward.id === id));
    const total = activeRewards
      .filter((reward) => validIds.includes(reward.id))
      .reduce((sum, reward) => sum + Number(reward.pointsRequired), 0);

    if (validIds.length !== selectedRewardIds.length) setSelectedRewardIds(validIds);
    setPoints((current) => {
      const next = formatPoints(truncatePoints(total));
      return current === next ? current : next;
    });
  }, [activeRewards, selectedRewardIds]);

  const handleRewardToggle = (reward: RewardCarouselItem) => {
    if (codeActive || isPending) return;
    const nextIds = selectedRewardIds.includes(reward.id)
      ? selectedRewardIds.filter((id) => id !== reward.id)
      : [...selectedRewardIds, reward.id];
    setSelectedRewardIds(nextIds);
    const total = activeRewards
      .filter((item) => nextIds.includes(item.id))
      .reduce((sum, item) => sum + Number(item.pointsRequired), 0);
    setPoints(formatPoints(truncatePoints(total)));
  };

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
      toast({ title: 'Insufficient points', description: `Customer only has ${formatPoints(Number(customer.points))} points.`, variant: 'destructive' });
      return;
    }
    const attemptKey = offlineDraft?.idempotencyKey ?? redeemAttemptKeyRef.current ?? crypto.randomUUID();
    redeemAttemptKeyRef.current = attemptKey;

    if (!navigator.onLine) {
      try {
        const draft: OfflineRedeemDraft = {
          id: `redeem-${attemptKey}`,
          kind: 'redeem',
          idempotencyKey: attemptKey,
          stationId: station.stationId,
          customerId,
          staffId: staff.staffId,
          pointsToRedeem: Number(points),
          createdAt: offlineDraft?.createdAt ?? new Date().toISOString(),
          status: 'awaiting_verification',
        };
        await putOfflineAction(draft);
        setOfflineDraft(draft);
        window.dispatchEvent(new Event('offline-queue-updated'));
        toast({ title: 'Redemption saved as pending', description: 'It is not redeemed yet. Reconnect, request the SMS code, and verify it to complete.' });
      } catch {
        toast({ title: 'Could not save offline', description: 'This device could not store the pending redemption.', variant: 'destructive' });
      }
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
      if (!navigator.onLine) {
        const draft: OfflineRedeemDraft = {
          id: `redeem-${attemptKey}`,
          kind: 'redeem',
          idempotencyKey: attemptKey,
          stationId: station.stationId,
          customerId,
          staffId: staff.staffId,
          pointsToRedeem: Number(points),
          createdAt: offlineDraft?.createdAt ?? new Date().toISOString(),
          status: 'awaiting_verification',
        };
        try {
          await putOfflineAction(draft);
          setOfflineDraft(draft);
          window.dispatchEvent(new Event('offline-queue-updated'));
          toast({ title: 'Redemption saved as pending', description: 'Reconnect, request the SMS code, then verify to complete it.' });
        } catch {
          toast({ title: 'Could not save offline', description: 'This device could not store the pending redemption.', variant: 'destructive' });
        }
      } else {
        toast({ title: 'SMS Failed', description: e instanceof Error ? e.message : 'Could not send verification code.', variant: 'destructive' });
      }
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

    const attemptKey = offlineDraft?.idempotencyKey ?? redeemAttemptKeyRef.current ?? crypto.randomUUID();
    redeemAttemptKeyRef.current = attemptKey;
    setSmsStep('verifying');
    try {
      const result = await confirmRedeem({
        customerId,
        pin: smsCode.trim(),
        stationId: station.stationId,
        staffId: staff.staffId,
        pointsToRedeem: Number(points),
        idempotencyKey: attemptKey,
      });
      setSmsStep('done');
      sessionStorage.removeItem(SS_KEY(customerId));
      if (offlineDraft) {
        await removeOfflineAction(offlineDraft.id);
        setOfflineDraft(null);
        window.dispatchEvent(new Event('offline-queue-updated'));
      }
      redeemAttemptKeyRef.current = null;
      if (timerRef.current) clearInterval(timerRef.current);
      toast({ title: '✅ Verification Successful', description: `Points redeemed. New balance: ${formatPoints(Number(result.newBalance))} points.` });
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
      {offlineDraft && (
        <div className="mb-5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          Redemption is saved as pending on this device. It is not complete yet. When online, request the customer’s SMS code and verify it to submit; the server will check the current balance.
          <button
            type="button"
            className="ml-2 font-bold underline"
            onClick={async () => {
              await removeOfflineAction(offlineDraft.id);
              setOfflineDraft(null);
              redeemAttemptKeyRef.current = null;
              setPoints('');
              window.dispatchEvent(new Event('offline-queue-updated'));
            }}
          >
            Cancel pending request
          </button>
        </div>
      )}

      <div className="space-y-8 flex-1">
        <div className="neumorphic p-6 text-center rounded-3xl">
          <p className="text-sm font-semibold text-muted-foreground uppercase mb-1">Available Points</p>
          <p className="text-4xl font-bold text-primary">{customer ? formatPoints(Number(customer.points)) : '...'}</p>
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
                setSelectedRewardIds([]);
                // Only reset to idle if no active/expired code session
                if (smsStep === 'idle') {
                  setSmsCode('');
                  redeemAttemptKeyRef.current = null;
                }
              }}
              disabled={codeActive || isPending || !!offlineDraft}
              step="any"
              className="h-20 rounded-3xl neumorphic-inset border-none bg-background px-8 text-3xl font-bold placeholder:text-muted-foreground/30 focus-visible:ring-primary text-center"
              placeholder="0"
            />
          </div>
          <RewardCarousel
            rewards={activeRewards}
            selectedIds={selectedRewardIds}
            onToggle={handleRewardToggle}
            disabled={codeActive || isPending}
            loading={rewardsLoading}
            error={rewardsFailed ? (rewardsError instanceof Error ? rewardsError.message : 'Please try again.') : null}
            onRetry={() => { void refetchRewards(); }}
          />
        </div>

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
