//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useEffect } from 'react';
import { useLocation } from 'wouter';
import { useStationLogin } from '@workspace/api-client-react';
import { setStationSession } from '@/lib/session';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from 'lucide-react';
import { signInWithCustomToken } from 'firebase/auth';
import { firebaseAuth } from '@/lib/firebase';

// ── Device fingerprinting ────────────────────────────────────────────────

function getOrCreateDeviceId(): string {
  const key = 'r1_device_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = 'dev-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(key, id);
  }
  return id;
}

function detectBrandModel(): string {
  const ua = navigator.userAgent;
  // Android device name
  const androidMatch = ua.match(/;\s*([^;)]+)\s*Build\//);
  if (androidMatch) return androidMatch[1].trim();
  // iPhone/iPad
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  // Generic desktop/browser fallback
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows PC';
  if (/Linux/.test(ua)) return 'Linux';
  return 'Unknown Device';
}

/** Synchronously checks localStorage for an existing session.
 *  Returns true if the session has a refresh token (server will validate it)
 *  OR if it has an access token that hasn't expired yet.
 *  Runs during the initial render so the form never flashes on screen. */
function hasValidStoredSession(): boolean {
  try {
    const raw = localStorage.getItem('stationSession');
    if (!raw) return false;
    const session = JSON.parse(raw);
    // Refresh token present → Layout will validate with server, trust it for now
    if (session?.refreshToken) return true;
    // No refresh token (legacy) → decode JWT and check exp
    if (session?.token) {
      const payload = JSON.parse(atob(session.token.split('.')[1]));
      if (payload?.exp && payload.exp * 1000 > Date.now()) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export default function Login() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const loginMutation = useStationLogin();

  // Redirect immediately (before rendering the form) if a session already exists.
  // useState initialiser runs synchronously — no flash of the login UI.
  const [alreadyLoggedIn] = useState(() => hasValidStoredSession());

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  // Perform the navigation side-effect after mount
  useEffect(() => {
    if (alreadyLoggedIn) setLocation('/dashboard');
  }, [alreadyLoggedIn, setLocation]);

  // Don't render the form at all while redirecting
  if (alreadyLoggedIn) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username || !password) {
      toast({ title: "Error", description: "Username and password required", variant: "destructive" });
      return;
    }

    const deviceId = getOrCreateDeviceId();
    const brandModel = detectBrandModel();

    try {
      const res = await fetch('/api/auth/station-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, deviceId, brandModel }),
      });

      if (res.status === 403) {
        const data = await res.json();
        toast({
          title: "Device Limit Reached",
          description: data.error ?? "Maximum devices allowed for this station.",
          variant: "destructive",
        });
        return;
      }

      if (!res.ok) {
        toast({
          title: "Login Failed",
          description: "Invalid credentials. Please try again.",
          variant: "destructive",
        });
        return;
      }

      const data = await res.json();

      setStationSession({
        stationId: data.station.id,
        stationName: data.station.name,
        token: data.accessToken,
        refreshToken: data.refreshToken,
        deviceId,
      });

      // Ask the browser to protect our storage from auto-eviction
      // (reduces the chance Android clears localStorage under low disk space)
      if (navigator.storage && navigator.storage.persist) {
        navigator.storage.persist().catch(() => {});
      }

      // Sign into Firebase with the custom token for extra browserLocalPersistence
      // (best-effort — JWT refresh-token session works even if this fails)
      if (data.firebaseToken) {
        signInWithCustomToken(firebaseAuth, data.firebaseToken).catch((err) => {
          console.warn('[Firebase] Custom token sign-in failed:', err);
        });
      }

      setLocation('/dashboard');
    } catch {
      toast({
        title: "Login Failed",
        description: "Network error. Please try again.",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center p-6 bg-background">
      <div className="w-full max-w-sm neumorphic p-8">
        <div className="mb-8 text-center">
          <img
            src={`${import.meta.env.BASE_URL}r1-mobile-header-logo.png`}
            alt="R1 Fuel/Oil Logo"
            className="soft-icon-shadow w-24 h-24 mx-auto mb-4 object-contain"
          />
          <h1 className="text-2xl font-bold text-foreground">Station Login</h1>
          <p className="text-muted-foreground text-sm mt-2">Loyalty System Portal</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="username" className="text-foreground font-medium ml-1">Username</Label>
            <Input
              id="username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="h-14 rounded-2xl neumorphic-inset border-none bg-background px-6 text-lg placeholder:text-muted-foreground/50 focus-visible:ring-primary"
              placeholder="station_id"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="password" className="text-foreground font-medium ml-1">Password</Label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-14 rounded-2xl neumorphic-inset border-none bg-background px-6 text-lg placeholder:text-muted-foreground/50 focus-visible:ring-primary"
              placeholder="••••••••"
            />
          </div>

          <Button
            type="submit"
            disabled={loginMutation.isPending}
            className="w-full h-14 rounded-full bg-primary text-primary-foreground text-lg font-bold primary-glow border-none hover:bg-primary/90 mt-4"
          >
            {loginMutation.isPending ? <Loader2 className="w-6 h-6 animate-spin" /> : "Sign In"}
          </Button>
        </form>
      </div>
    </div>
  );
}
