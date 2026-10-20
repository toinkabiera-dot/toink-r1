//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useEffect, useRef } from 'react';
import { useLocation } from 'wouter';
import { findCustomerByPhone, findCustomerByQr } from '@workspace/api-client-react';
import { getStationSession } from '@/lib/session';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, Search, Loader2, Camera, CameraOff } from 'lucide-react';
import { Html5Qrcode } from 'html5-qrcode';
import { findCachedCustomerByPhone, findCachedCustomerByQr } from '@/lib/offline-store';

const SCANNER_DIV_ID = 'qr-scanner-region';

export default function Scan() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const station = getStationSession();

  const [phone, setPhone] = useState('');
  const [qrCode, setQrCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState('');

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isMountedRef = useRef(true);
  const isStartingRef = useRef(false);

  const stopCameraInternal = async () => {
    isStartingRef.current = false;
    const scanner = scannerRef.current;
    if (!scanner) return;
    scannerRef.current = null;
    try {
      await scanner.stop();
    } catch {
      // already stopped or never started — ignore
    }
    try {
      scanner.clear();
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      // Stop all media tracks on unmount to fully release camera
      stopCameraInternal().then(() => {
        // Also force-stop any lingering getUserMedia tracks
        if (navigator?.mediaDevices) {
          navigator.mediaDevices
            .getUserMedia({ video: true })
            .then((s) => s.getTracks().forEach((t) => t.stop()))
            .catch(() => {});
        }
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopCamera = async () => {
    await stopCameraInternal();
    if (isMountedRef.current) {
      setCameraActive(false);
      setCameraStarting(false);
      setCameraError('');
    }
  };

  const lookupByQr = async (code: string) => {
    if (!isMountedRef.current) return;
    setIsLoading(true);
    try {
      const data = navigator.onLine
        ? await findCustomerByQr(code)
        : await findCachedCustomerByQr(code.trim(), station?.stationId ?? 0);
      if (data && data.id) {
        if (!navigator.onLine) {
          toast({
            title: 'Cached customer',
            description: 'This station’s saved customer record may be out of date.',
          });
        }
        setLocation(`/customers/${data.id}`);
      } else if (!navigator.onLine) {
        toast({
          title: 'Unavailable offline',
          description: 'This customer is not in this station’s offline cache. Connect to the internet to check.',
          variant: 'destructive',
        });
      } else {
        toast({ title: 'Not Found', description: 'Customer not found.', variant: 'destructive' });
      }
    } catch {
      if (!navigator.onLine) {
        const cached = await findCachedCustomerByQr(code.trim(), station?.stationId ?? 0).catch(() => undefined);
        if (cached) {
          toast({
            title: 'Cached customer',
            description: 'This station’s saved customer record may be out of date.',
          });
          setLocation(`/customers/${cached.id}`);
        } else {
          toast({
            title: 'Unavailable offline',
            description: 'This customer is not in this station’s offline cache. Connect to the internet to check.',
            variant: 'destructive',
          });
        }
      } else {
        toast({
          title: 'Search unavailable',
          description: 'The customer could not be checked. Please try again.',
          variant: 'destructive',
        });
      }
    } finally {
      if (isMountedRef.current) setIsLoading(false);
    }
  };

  const startCamera = async () => {
    // Guard: prevent double-start race condition
    if (isStartingRef.current || scannerRef.current) return;
    isStartingRef.current = true;

    setCameraError('');
    setCameraStarting(true);

    // 1. Secure context check
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      if (isMountedRef.current) {
        setCameraError('Camera requires a secure HTTPS connection. Use the HTTPS preview URL.');
        setCameraStarting(false);
      }
      isStartingRef.current = false;
      return;
    }

    // 2. API availability check
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      if (isMountedRef.current) {
        setCameraError('Camera is not supported in this browser or context.');
        setCameraStarting(false);
      }
      isStartingRef.current = false;
      return;
    }

    // 3. Pre-flight getUserMedia to surface permission errors immediately
    let preflightStream: MediaStream | null = null;
    try {
      preflightStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
    } catch (err: unknown) {
      isStartingRef.current = false;
      if (!isMountedRef.current) return;
      setCameraStarting(false);

      if (err instanceof Error) {
        const name = err.name;
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraError(
            'Camera permission denied. Please allow camera access in your browser settings and try again.',
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setCameraError('No camera found on this device.');
        } else if (name === 'NotReadableError' || name === 'TrackStartError') {
          setCameraError(
            'Camera is already in use by another app. Please close other apps using the camera and try again.',
          );
        } else if (name === 'OverconstrainedError') {
          setCameraError('Rear camera unavailable — retrying with front camera...');
          // Retry without facing-mode constraint handled below
        } else if (name === 'SecurityError') {
          setCameraError(
            'Camera blocked by browser security policy. Ensure you are on HTTPS.',
          );
        } else {
          setCameraError(`Camera error: ${err.message}`);
        }
      } else {
        setCameraError('An unknown camera error occurred. Please try again.');
      }
      return;
    }

    // Release preflight tracks immediately — html5-qrcode opens its own stream
    if (preflightStream) {
      preflightStream.getTracks().forEach((track) => track.stop());
      preflightStream = null;
    }

    if (!isMountedRef.current) {
      isStartingRef.current = false;
      return;
    }

    // 4. Show the scanner div in the DOM
    setCameraActive(true);

    // 5. Wait two animation frames so React flushes the DOM update
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );

    if (!isMountedRef.current) {
      isStartingRef.current = false;
      setCameraActive(false);
      return;
    }

    // 6. Verify the element actually exists in the DOM
    const el = document.getElementById(SCANNER_DIV_ID);
    if (!el) {
      isStartingRef.current = false;
      if (isMountedRef.current) {
        setCameraError('Scanner element not ready. Please refresh and try again.');
        setCameraActive(false);
        setCameraStarting(false);
      }
      return;
    }

    // 7. Create and start Html5Qrcode
    let scanner: Html5Qrcode;
    try {
      scanner = new Html5Qrcode(SCANNER_DIV_ID, { verbose: false });
    } catch (err: unknown) {
      isStartingRef.current = false;
      if (isMountedRef.current) {
        const msg = err instanceof Error ? err.message : String(err);
        setCameraError(`Failed to initialize scanner: ${msg}`);
        setCameraActive(false);
        setCameraStarting(false);
      }
      return;
    }

    scannerRef.current = scanner;

    try {
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText: string) => {
          // QR decoded — stop camera then navigate
          stopCameraInternal().then(() => {
            if (isMountedRef.current) {
              setCameraActive(false);
              setCameraStarting(false);
              lookupByQr(decodedText);
            }
          });
        },
        () => {
          // Per-frame decode failure — not fatal, ignore
        },
      );

      isStartingRef.current = false;
      if (isMountedRef.current) {
        setCameraStarting(false);
      }
    } catch (err: unknown) {
      // Failed to start — full cleanup
      scannerRef.current = null;
      try {
        scanner.clear();
      } catch {
        // ignore
      }
      isStartingRef.current = false;

      if (!isMountedRef.current) return;
      setCameraActive(false);
      setCameraStarting(false);

      if (err instanceof Error) {
        const msg = err.message.toLowerCase();
        if (msg.includes('permission') || msg.includes('denied')) {
          setCameraError(
            'Camera permission denied. Please allow camera access in browser settings.',
          );
        } else if (msg.includes('not found') || msg.includes('no camera')) {
          setCameraError('No camera found on this device.');
        } else if (msg.includes('already started')) {
          setCameraError('Scanner already running. Please wait and try again.');
        } else {
          setCameraError(`Could not start camera: ${err.message}`);
        }
      } else {
        setCameraError('Could not start camera. Please check permissions and try again.');
      }
    }
  };

  const handlePhoneSearch = async () => {
    if (!phone) return;
    setIsLoading(true);
    try {
      const data = navigator.onLine
        ? await findCustomerByPhone(phone, { stationId: station?.stationId ?? 0 })
        : await findCachedCustomerByPhone(phone, station?.stationId ?? 0);
      if (data && data.id) {
        if (!navigator.onLine) {
          toast({
            title: 'Cached customer',
            description: 'This station’s saved customer record may be out of date.',
          });
        }
        setLocation(`/customers/${data.id}`);
      } else if (!navigator.onLine) {
        toast({
          title: 'Unavailable offline',
          description: 'This customer is not in this station’s offline cache. Connect to the internet to check.',
          variant: 'destructive',
        });
      } else {
        toast({ title: 'Not Found', description: 'Customer not found.', variant: 'destructive' });
      }
    } catch {
      if (!navigator.onLine) {
        const cached = await findCachedCustomerByPhone(phone, station?.stationId ?? 0).catch(() => undefined);
        if (cached) {
          toast({
            title: 'Cached customer',
            description: 'This station’s saved customer record may be out of date.',
          });
          setLocation(`/customers/${cached.id}`);
        } else {
          toast({
            title: 'Unavailable offline',
            description: 'This customer is not in this station’s offline cache. Connect to the internet to check.',
            variant: 'destructive',
          });
        }
      } else {
        toast({
          title: 'Search unavailable',
          description: 'The customer could not be checked. Please try again.',
          variant: 'destructive',
        });
      }
    } finally {
      if (isMountedRef.current) setIsLoading(false);
    }
  };

  const handleQrSearch = async () => {
    if (!qrCode) return;
    await lookupByQr(qrCode);
  };

  return (
    <div className="min-h-[100dvh] flex flex-col p-4">
      <div className="flex items-center mb-8 mt-4">
        <Button
          variant="ghost"
          onClick={() => {
            stopCamera();
            setLocation('/dashboard');
          }}
          className="mr-4 w-12 h-12 rounded-full neumorphic text-foreground active:neumorphic-inset"
          disabled={isLoading}
        >
          <ArrowLeft className="w-6 h-6" />
        </Button>
        <h1 className="text-2xl font-bold text-foreground">Find Customer</h1>
      </div>

      {!navigator.onLine && (
        <p className="mb-5 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900" role="status">
          Offline searches use only customers saved on this station. Cached records may be out of date; uncached customers are unavailable until you reconnect.
        </p>
      )}

      <div className="space-y-8">
        <div className="space-y-4">
          <label className="text-foreground font-semibold px-2">Scan QR Code</label>

          {!cameraActive ? (
            <Button
              onClick={startCamera}
              disabled={isLoading || cameraStarting}
              className="w-full h-16 rounded-2xl bg-primary text-primary-foreground text-lg font-bold primary-glow border-none flex items-center gap-3"
            >
              {cameraStarting ? (
                <>
                  <Loader2 className="w-6 h-6 animate-spin" />
                  Starting Camera…
                </>
              ) : (
                <>
                  <Camera className="w-6 h-6" />
                  Open Camera Scanner
                </>
              )}
            </Button>
          ) : (
            <div className="space-y-3">
              <div
                id={SCANNER_DIV_ID}
                className="w-full rounded-2xl overflow-hidden neumorphic"
                style={{ minHeight: 260 }}
              />
              <Button
                onClick={stopCamera}
                variant="ghost"
                className="w-full h-12 rounded-2xl neumorphic text-foreground flex items-center gap-2"
              >
                <CameraOff className="w-5 h-5" />
                Stop Camera
              </Button>
            </div>
          )}

          {cameraError && (
            <p className="text-sm text-destructive px-2">{cameraError}</p>
          )}
        </div>

        <div className="relative py-4">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t border-border" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-background px-2 text-muted-foreground font-bold">Or</span>
          </div>
        </div>

        <div className="space-y-4">
          <label className="text-foreground font-semibold px-2">By QR Code (Manual)</label>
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
              {isLoading ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : (
                <Search className="w-6 h-6" />
              )}
            </Button>
          </div>
        </div>

        <div className="relative py-4">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t border-border" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-background px-2 text-muted-foreground font-bold">Or</span>
          </div>
        </div>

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
              {isLoading ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : (
                <Search className="w-6 h-6" />
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
