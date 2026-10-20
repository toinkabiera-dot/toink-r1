//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useEffect, useRef, useState } from 'react';
import { useRoute, useLocation } from 'wouter';
import { getStationSession, getStaffSession } from '@/lib/session';
import { useEarnPoints, EarnInputFuelType } from '@workspace/api-client-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, Clock3, ImagePlus, Loader2, X } from 'lucide-react';
import { PinPad } from '@/components/PinPad';
import { formatPoints, truncatePoints } from '@/lib/points';
import { useRequestEarnAttachmentUploadTicket } from '@workspace/api-client-react';
import { putOfflineAction } from '@/lib/offline-store';

const MULTIPLIER: Record<EarnInputFuelType, number> = {
  unleaded: 1,
  diesel: 1,
  premium: 2,
};

function calcPreviewPoints(liters: string, fuel: EarnInputFuelType): number | null {
  const n = parseFloat(liters);
  if (!liters || isNaN(n) || n <= 0) return null;
  return truncatePoints(n * MULTIPLIER[fuel]);
}

export default function EarnPoints() {
  const [, params] = useRoute('/earn/:customerId');
  const [, setLocation] = useLocation();
  const customerId = Number(params?.customerId);
  const { toast } = useToast();

  const station = getStationSession();
  const [showPin, setShowPin] = useState(navigator.onLine && !getStaffSession(station?.stationId));

  const [fuelType, setFuelType] = useState<EarnInputFuelType>('unleaded');
  const [liters, setLiters] = useState('');
  const [message, setMessage] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
  }, [imagePreview]);
  const [earnedPoints, setEarnedPoints] = useState<number | null>(null);
  const [pendingApprovalPoints, setPendingApprovalPoints] = useState<number | null>(null);
  const [offlineQueued, setOfflineQueued] = useState(false);
  const earnRequestRef = useRef<{ signature: string; key: string } | null>(null);

  const earnMutation = useEarnPoints();
  const attachmentTicketMutation = useRequestEarnAttachmentUploadTicket();

  const previewPoints = calcPreviewPoints(liters, fuelType);

  const handleSubmit = async () => {
    const staff = getStaffSession(station?.stationId);
    if (!station || !staff) {
      if (!navigator.onLine) {
        toast({ title: 'Staff verification required', description: 'Verify the staff PIN online once before using offline earns.', variant: 'destructive' });
      } else {
        setShowPin(true);
      }
      return;
    }

    if (!liters || isNaN(Number(liters)) || Number(liters) <= 0) {
      toast({ title: "Invalid liters", description: "Please enter a valid liter amount.", variant: "destructive" });
      return;
    }

    try {
      const signature = `${customerId}|${station.stationId}|${staff.staffId}|${fuelType}|${Number(liters)}|${message.trim()}|${imageFile?.name ?? ''}:${imageFile?.size ?? 0}:${imageFile?.lastModified ?? 0}`;
      if (!earnRequestRef.current || earnRequestRef.current.signature !== signature) {
        earnRequestRef.current = { signature, key: crypto.randomUUID() };
      }
      if (!navigator.onLine) {
        if (imageFile) {
          toast({ title: 'Image needs internet', description: 'Remove the image to save this earn offline.', variant: 'destructive' });
          return;
        }
        await putOfflineAction({
          id: `earn-${earnRequestRef.current.key}`,
          kind: 'earn',
          idempotencyKey: earnRequestRef.current.key,
          stationId: station.stationId,
          customerId,
          staffId: staff.staffId,
          fuelType,
          amount: Number(liters),
          ...(message.trim() ? { message: message.trim() } : {}),
          status: 'queued',
          createdAt: new Date().toISOString(),
        });
        window.dispatchEvent(new Event('offline-queue-updated'));
        setOfflineQueued(true);
        return;
      }
      let imageMediaKey: string | undefined;
      if (imageFile) {
        setUploadingImage(true);
        const ticket = await attachmentTicketMutation.mutateAsync({
          customerId,
          data: {
            name: imageFile.name,
            size: imageFile.size,
            contentType: imageFile.type as 'image/jpeg' | 'image/png' | 'image/webp',
          },
        });
        const uploadResponse = await fetch(ticket.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': imageFile.type },
          body: imageFile,
        });
        setUploadingImage(false);
        if (!uploadResponse.ok) throw new Error('Image upload failed');
        imageMediaKey = ticket.mediaKey;
      }
      const result = await earnMutation.mutateAsync({
        customerId,
        data: {
          stationId: station.stationId,
          staffId: staff.staffId,
          fuelType,
          amount: Number(liters),
          idempotencyKey: earnRequestRef.current.key,
          ...(message.trim() ? { message: message.trim() } : {}),
          ...(imageMediaKey ? { imageMediaKey } : {}),
        }
      });
      earnRequestRef.current = null;
      if (result.pendingApproval) {
        setPendingApprovalPoints(Number(result.pointsPending ?? 0));
      } else if (result.transaction) {
        setEarnedPoints(result.transaction.pointsEarned);
      } else {
        throw new Error('Earn response did not include a transaction or pending approval');
      }
    } catch (e) {
      setUploadingImage(false);
      const status = Number((e as { status?: number; response?: { status?: number } })?.status
        ?? (e as { response?: { status?: number } })?.response?.status);
      if (!imageFile && earnRequestRef.current &&
          (!navigator.onLine || !status || status === 408 || status === 429 || status >= 500)) {
        try {
          await putOfflineAction({
            id: `earn-${earnRequestRef.current.key}`,
            kind: 'earn',
            idempotencyKey: earnRequestRef.current.key,
            stationId: station.stationId,
            customerId,
            staffId: staff.staffId,
            fuelType,
            amount: Number(liters),
            ...(message.trim() ? { message: message.trim() } : {}),
            status: 'queued',
            createdAt: new Date().toISOString(),
          });
          window.dispatchEvent(new Event('offline-queue-updated'));
          setOfflineQueued(true);
          return;
        } catch {
          // Preserve the original error toast if local storage also fails.
        }
      }
      toast({ title: "Error", description: "Failed to award points.", variant: "destructive" });
    }
  };

  if (offlineQueued) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center p-8 gap-6 text-center">
        <div className="neumorphic rounded-3xl p-8 w-full max-w-sm space-y-3">
          <p className="text-xl font-black text-foreground">Earn saved on this device</p>
          <p className="text-sm text-muted-foreground">Points have not been added yet. This earn will sync when internet returns. Keep this device’s app data until it syncs.</p>
          <Button className="w-full" onClick={() => setLocation('/dashboard')}>Back to customers</Button>
        </div>
      </div>
    );
  }

  if (pendingApprovalPoints !== null) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center p-8 gap-8">
        <div className="neumorphic rounded-3xl p-10 flex flex-col items-center gap-4 w-full max-w-sm text-center">
          <div className="w-20 h-20 rounded-full bg-amber-500/15 flex items-center justify-center">
            <Clock3 className="w-10 h-10 text-amber-600" />
          </div>
          <p className="text-foreground font-bold text-xl">Awaiting admin approval</p>
          <p className="text-5xl font-black text-foreground">{formatPoints(pendingApprovalPoints)} pts</p>
          <p className="text-muted-foreground text-sm">
            This repeat earn is on hold. No points have been added to the customer's balance yet.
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

  if (earnedPoints !== null) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center p-8 gap-8">
        <div className="neumorphic rounded-3xl p-10 flex flex-col items-center gap-4 w-full max-w-sm">
          <div className="w-20 h-20 rounded-full bg-primary flex items-center justify-center primary-glow">
            <span className="text-3xl text-primary-foreground font-black">+</span>
          </div>
          <p className="text-muted-foreground font-semibold text-lg">Points Earned</p>
          <p className="text-6xl font-black text-foreground">{formatPoints(Number(earnedPoints))}</p>
          <p className="text-muted-foreground text-sm">
            {liters}L {fuelType} × {MULTIPLIER[fuelType]} = <strong>{formatPoints(Number(earnedPoints))} pts</strong>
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
          <div className="space-y-3">
            <label htmlFor="earn-note" className="text-foreground font-semibold px-2 block">
              Message for Admin <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <textarea
              id="earn-note"
              value={message}
              onChange={(event) => setMessage(event.target.value.slice(0, 1000))}
              maxLength={1000}
              rows={3}
              placeholder="Add a note about this transaction"
              className="w-full resize-y rounded-2xl neumorphic-inset border-none bg-background p-4 text-base text-foreground placeholder:text-muted-foreground/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
            <div className="flex items-center justify-between gap-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                aria-label="Attach an image"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  if (!file) return;
                  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
                    toast({ title: 'Unsupported image', description: 'Choose a JPG, PNG, or WEBP image up to 10 MB.', variant: 'destructive' });
                    event.currentTarget.value = '';
                    return;
                  }
                  setImageFile(file);
                  setImagePreview(URL.createObjectURL(file));
                }}
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-xl"
              >
                <ImagePlus className="mr-2 h-4 w-4" />
                {imageFile ? 'Change image' : 'Attach image'}
              </Button>
              <span className="text-xs text-muted-foreground">JPG, PNG, WEBP · up to 10 MB</span>
            </div>
            {imageFile && imagePreview && (
              <div className="relative w-fit">
                <img src={imagePreview} alt="Attachment preview" className="max-h-48 max-w-full rounded-xl object-contain" />
                <button
                  type="button"
                  aria-label="Remove attached image"
                  onClick={() => {
                    setImageFile(null);
                    setImagePreview('');
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  className="absolute -right-2 -top-2 grid h-8 w-8 place-items-center rounded-full bg-background text-foreground shadow"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>

        {previewPoints !== null && (
          <div className="neumorphic-inset rounded-2xl px-6 py-4 flex items-center justify-between">
            <span className="text-muted-foreground font-medium">Points to earn</span>
            <span className="text-3xl font-black text-primary">+{formatPoints(previewPoints)}</span>
          </div>
        )}

        <div className="pt-4">
          <Button
            onClick={handleSubmit}
            disabled={earnMutation.isPending || uploadingImage || !previewPoints}
            className="w-full h-16 rounded-full bg-primary text-primary-foreground text-xl font-bold primary-glow border-none hover:bg-primary/90 disabled:opacity-50"
          >
            {earnMutation.isPending || uploadingImage ? (
              <>
                <Loader2 className="w-8 h-8 animate-spin" />
                {uploadingImage ? "Uploading image…" : "Saving…"}
              </>
            ) : "Award Points"}
          </Button>
        </div>
      </div>

      <PinPad
        open={showPin}
        onOpenChange={(open) => {
          if (!open && !getStaffSession(station?.stationId)) {
            setLocation(`/customers/${customerId}`);
          }
          setShowPin(open);
        }}
        onSuccess={() => setShowPin(false)}
      />
    </div>
  );
}
