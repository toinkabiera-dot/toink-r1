import { useState, useEffect, useRef } from 'react';
import html2canvas from 'html2canvas';
import { QRCodeSVG } from 'qrcode.react';
import QRCode from 'qrcode';
import { Home, Gift, Info, UserPlus, RefreshCw } from 'lucide-react';
import './index.css';
import { firebaseAuth } from './lib/firebase';
import {
  onAuthStateChanged,
  signInWithPhoneNumber,
  RecaptchaVerifier,
  signOut as firebaseSignOut,
  type ConfirmationResult,
  type User,
} from 'firebase/auth';

// ── Types ─────────────────────────────────────────────────────────────────

interface Customer {
  id: number;
  full_name: string;
  phone: string;
  station_id: number;
  points: number;
  qr_code: string;
  registered_at: string;
  station_name: string | null;
}

interface Reward {
  id: number;
  name: string;
  imageUrl: string | null;
  pointsRequired: number;
  description: string | null;
  isActive: boolean;
}

interface PointRate {
  id: number;
  fuelType: string;
  multiplier: number;
}

interface Station {
  id: number;
  name: string;
}

// ── QR Download (used by RegisterTab) ─────────────────────────────────────

async function loadImage(src: string): Promise<HTMLImageElement> {
  // Fetch as blob first — blob: URLs are same-origin so the canvas stays untainted.
  const resp = await fetch(src);
  const blob = await resp.blob();
  const objectUrl = URL.createObjectURL(blob);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(objectUrl); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error('img load failed')); };
    img.src = objectUrl;
  });
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number, r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

async function downloadQR(qrValue: string, name: string) {
  // ── Canvas setup ──────────────────────────────────────────────────────────
  const W = 960, H = 960;
  const STRIP_W = 180;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // White background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // ── Left black strip ──────────────────────────────────────────────────────
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, STRIP_W, H);

  // Vertical text — "Ndf and sons corp." rotated 90° counter-clockwise
  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 52px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.translate(STRIP_W / 2, H / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('Ndf and sons corp.', 0, 0);
  ctx.restore();

  // ── R1 Logo — circular clip, top-center ───────────────────────────────────
  const LOGO_D = 180;
  const logoX = (W - LOGO_D) / 2;
  const logoY = 22;
  try {
    const logo = await loadImage(import.meta.env.BASE_URL + 'r1-logo.png');
    ctx.save();
    ctx.beginPath();
    ctx.arc(logoX + LOGO_D / 2, logoY + LOGO_D / 2, LOGO_D / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(logo, logoX, logoY, LOGO_D, LOGO_D);
    ctx.restore();
  } catch {
    // Logo load failed — draw a placeholder circle
    ctx.save();
    ctx.fillStyle = '#CC0000';
    ctx.beginPath();
    ctx.arc(logoX + LOGO_D / 2, logoY + LOGO_D / 2, LOGO_D / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ── QR frame (600 × 600, centered, starting at y = 220) ──────────────────
  const QR_CONTAINER = 600;
  const QR_FRAME_X = (W - QR_CONTAINER) / 2; // 180
  const QR_FRAME_Y = 220;
  const CORNER_R = 24;

  // Outer light-gray rounded rect
  ctx.fillStyle = '#E0E5EC';
  roundedRect(ctx, QR_FRAME_X, QR_FRAME_Y, QR_CONTAINER, QR_CONTAINER, CORNER_R);
  ctx.fill();

  // Inner black border (8 px)
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 8;
  roundedRect(ctx, QR_FRAME_X + 4, QR_FRAME_Y + 4, QR_CONTAINER - 8, QR_CONTAINER - 8, CORNER_R - 2);
  ctx.stroke();

  // White fill inside border
  ctx.fillStyle = '#FFFFFF';
  roundedRect(ctx, QR_FRAME_X + 8, QR_FRAME_Y + 8, QR_CONTAINER - 16, QR_CONTAINER - 16, CORNER_R - 4);
  ctx.fill();

  // ── QR code (480 × 480), centered inside frame ────────────────────────────
  const QR_SIZE = 480;
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, qrValue, {
    width: QR_SIZE,
    margin: 1,
    color: { dark: '#000000', light: '#FFFFFF' },
  });
  const qrX = QR_FRAME_X + (QR_CONTAINER - QR_SIZE) / 2;
  const qrY = QR_FRAME_Y + (QR_CONTAINER - QR_SIZE) / 2;
  ctx.drawImage(qrCanvas, qrX, qrY, QR_SIZE, QR_SIZE);

  // ── Bottom pill — customer name ───────────────────────────────────────────
  const PILL_W = 520, PILL_H = 82, PILL_R = 41;
  const pillX = (W - PILL_W) / 2;
  const pillY = QR_FRAME_Y + QR_CONTAINER + 28; // ~848

  ctx.fillStyle = '#000000';
  roundedRect(ctx, pillX, pillY, PILL_W, PILL_H, PILL_R);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 48px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, W / 2, pillY + PILL_H / 2);

  // ── Trigger download ──────────────────────────────────────────────────────
  // Convert to blob + object URL so the download works reliably inside iframes.
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = `R1_QR_${name}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }, 'image/png');
}

// ── Download as Image (used by HomeTab profile card) ───────────────────────
// Pure canvas render — avoids html2canvas CORS / taint issues inside Replit proxy.

async function downloadAsImage(name: string, qrCode: string, stationName: string | null) {
  const W = 600, H = 820;
  const BG     = '#E0E5EC';
  const DARK_S = '#B8C6D6';
  const LITE_S = '#FFFFFF';
  const INK    = '#2d3748';
  const MUTED  = '#718096';
  const PRIMARY = '#e63946';

  const canvas = document.createElement('canvas');
  canvas.width  = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // ── helpers ────────────────────────────────────────────────────────────────

  function rrect(x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // Raised neumorphic element: two-pass shadow then opaque fill
  function raised(x: number, y: number, w: number, h: number, r: number, fill = BG) {
    // dark shadow bottom-right
    ctx.save();
    ctx.shadowColor = DARK_S; ctx.shadowBlur = 18; ctx.shadowOffsetX = 8; ctx.shadowOffsetY = 8;
    ctx.fillStyle = fill; rrect(x, y, w, h, r); ctx.fill();
    ctx.restore();
    // light shadow top-left
    ctx.save();
    ctx.shadowColor = LITE_S; ctx.shadowBlur = 18; ctx.shadowOffsetX = -8; ctx.shadowOffsetY = -8;
    ctx.fillStyle = fill; rrect(x, y, w, h, r); ctx.fill();
    ctx.restore();
    // solid fill to clean up centre
    ctx.fillStyle = fill; rrect(x, y, w, h, r); ctx.fill();
  }

  // Inset neumorphic: clip + reversed shadows drawn outside shape
  function inset(x: number, y: number, w: number, h: number, r: number) {
    ctx.fillStyle = BG; rrect(x, y, w, h, r); ctx.fill();
    ctx.save();
    // clip to the OUTSIDE of the shape (even-odd rule) so shadows stay inside
    ctx.beginPath(); ctx.rect(0, 0, W, H); rrect(x, y, w, h, r); ctx.clip('evenodd');
    ctx.save();
    ctx.shadowColor = DARK_S; ctx.shadowBlur = 14; ctx.shadowOffsetX = 6; ctx.shadowOffsetY = 6;
    ctx.fillStyle = DARK_S; rrect(x - 30, y - 30, w + 60, h + 60, r + 30); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.shadowColor = LITE_S; ctx.shadowBlur = 14; ctx.shadowOffsetX = -6; ctx.shadowOffsetY = -6;
    ctx.fillStyle = LITE_S; rrect(x - 30, y - 30, w + 60, h + 60, r + 30); ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  // ── Background ─────────────────────────────────────────────────────────────
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  // Raised card body
  raised(24, 24, W - 48, H - 48, 28);

  // ── R1 Logo ────────────────────────────────────────────────────────────────
  const LR = 64, LCX = W / 2, LCY = 24 + 72;
  // raised circle frame
  raised(LCX - LR - 10, LCY - LR - 10, (LR + 10) * 2, (LR + 10) * 2, LR + 10);
  ctx.save();
  ctx.beginPath(); ctx.arc(LCX, LCY, LR, 0, Math.PI * 2); ctx.clip();
  try {
    const logo = await loadImage(import.meta.env.BASE_URL + 'r1-logo.png');
    ctx.drawImage(logo, LCX - LR, LCY - LR, LR * 2, LR * 2);
  } catch {
    ctx.fillStyle = PRIMARY;
    ctx.fillRect(LCX - LR, LCY - LR, LR * 2, LR * 2);
  }
  ctx.restore();

  // ── Customer name ──────────────────────────────────────────────────────────
  const nameY = LCY + LR + 36;
  ctx.fillStyle = INK;
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, W / 2, nameY);

  // Station name
  const stY = nameY + 36;
  ctx.fillStyle = MUTED;
  ctx.font = '15px sans-serif';
  ctx.fillText(stationName ? `📍 ${stationName}` : '📍 R1 Station', W / 2, stY);

  // ── QR code in neumorphic inset ────────────────────────────────────────────
  const QR = 240, QPAD = 20;
  const QBOX = QR + QPAD * 2;
  const QX = (W - QBOX) / 2, QY = stY + 32;

  inset(QX, QY, QBOX, QBOX, 22);

  // white fill inside inset
  ctx.fillStyle = '#FFFFFF';
  rrect(QX + 8, QY + 8, QBOX - 16, QBOX - 16, 16);
  ctx.fill();

  // QR code
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, qrCode, {
    width: QR, margin: 1,
    color: { dark: '#1a1a2e', light: '#FFFFFF' },
  });
  ctx.drawImage(qrCanvas, QX + QPAD, QY + QPAD, QR, QR);

  // ── Footer branding ────────────────────────────────────────────────────────
  const FY = QY + QBOX + 36;

  // Primary accent pill
  const PW = 220, PH = 38;
  const PX = (W - PW) / 2;
  ctx.fillStyle = PRIMARY;
  rrect(PX, FY, PW, PH, 19); ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('R1 LOYALTY PROGRAM', W / 2, FY + PH / 2);

  ctx.fillStyle = MUTED;
  ctx.font = '12px sans-serif';
  ctx.fillText('Ndf and Sons Corp.', W / 2, FY + PH + 20);

  // ── Trigger download ───────────────────────────────────────────────────────
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = `R1-Loyalty-Card-${name.replace(/\s+/g, '_')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }, 'image/png');
}

// ── Shared UI ─────────────────────────────────────────────────────────────

function Spinner() {
  return (
    <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
  );
}

// ── HOME TAB ──────────────────────────────────────────────────────────────

function HomeTab() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Customer | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dlBtnRef = useRef<HTMLButtonElement>(null);
  const [bloggerUrl, setBloggerUrl] = useState('');

  // ── Firebase Phone Auth state ─────────────────────────────────────────────
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [phoneStep, setPhoneStep] = useState<'idle' | 'phone' | 'otp'>('idle');
  const [phoneInput, setPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [confirmResult, setConfirmResult] = useState<ConfirmationResult | null>(null);
  const [phoneLoading, setPhoneLoading] = useState(false);
  const [phoneError, setPhoneError] = useState('');
  const recaptchaVerifier = useRef<RecaptchaVerifier | null>(null);

  useEffect(() => {
    let active = true;
    const loadBloggerUrl = async () => {
      try {
        const response = await fetch(`${BASE}/api/public/blogger-settings`, { cache: 'no-store' });
        const data = await response.json() as { blogUrl?: string };
        if (active && data.blogUrl) setBloggerUrl(data.blogUrl);
      } catch {}
    };

    loadBloggerUrl();
    const interval = window.setInterval(loadBloggerUrl, 5000);
    const handleStorage = () => loadBloggerUrl();
    window.addEventListener('storage', handleStorage);

    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel('r1-blogger-settings');
      channel.onmessage = (event) => {
        if (active && typeof event.data?.blogUrl === 'string') setBloggerUrl(event.data.blogUrl);
      };
    } catch {}

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('storage', handleStorage);
      channel?.close();
    };
  }, []);

  const BASE = '';

  async function search(q: string) {
    if (q.trim().length < 2) { setResults([]); return; }
    setLoading(true);
    try {
      const r = await fetch(`${BASE}/api/public/customers/search?q=${encodeURIComponent(q)}`, { cache: 'no-store' });
      const data = await r.json();
      setResults(Array.isArray(data) ? data : []);
    } catch { setResults([]); }
    finally { setLoading(false); }
  }

  function handleInput(v: string) {
    setQuery(v);
    setSelected(null);
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => search(v), 400);
  }

  // ── Firebase Phone Auth helpers ───────────────────────────────────────────

  /** Check Firebase auth on mount — auto-load profile for returning users */
  useEffect(() => {
    const unsub = onAuthStateChanged(firebaseAuth, (user) => {
      setFirebaseUser(user);
      if (user?.phoneNumber) {
        // Strip +63, convert to 09-format so the Postgres search matches
        const local = '0' + user.phoneNumber.replace('+63', '');
        setQuery(local);
        search(local);
      }
    });
    return unsub;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Auto-prepend +63 to a Philippine number entered by the user */
  function normalizePhone(input: string): string {
    const digits = input.replace(/\D/g, '');
    if (digits.startsWith('0') && digits.length === 11) return '+63' + digits.slice(1);
    if (digits.startsWith('63') && digits.length === 12) return '+' + digits;
    if (digits.length === 10) return '+63' + digits;
    return '+63' + digits;
  }

  async function handleSendOtp() {
    setPhoneError('');
    setPhoneLoading(true);
    try {
      if (!recaptchaVerifier.current) {
        recaptchaVerifier.current = new RecaptchaVerifier(
          firebaseAuth,
          'recaptcha-container',
          { size: 'invisible' },
        );
      }
      const result = await signInWithPhoneNumber(
        firebaseAuth,
        normalizePhone(phoneInput),
        recaptchaVerifier.current,
      );
      setConfirmResult(result);
      setPhoneStep('otp');
    } catch (err: unknown) {
      setPhoneError((err as { message?: string })?.message ?? 'Failed to send OTP. Try again.');
      // Reset verifier so it can be recreated on next attempt
      recaptchaVerifier.current = null;
    } finally {
      setPhoneLoading(false);
    }
  }

  async function handleVerifyOtp() {
    if (!confirmResult) return;
    setPhoneError('');
    setPhoneLoading(true);
    try {
      await confirmResult.confirm(otpInput);
      setPhoneStep('idle');
      setOtpInput('');
    } catch {
      setPhoneError('Invalid OTP. Please try again.');
    } finally {
      setPhoneLoading(false);
    }
  }

  async function handlePhoneSignOut() {
    await firebaseSignOut(firebaseAuth).catch(() => {});
    setFirebaseUser(null);
    setSelected(null);
    setQuery('');
    setResults([]);
    setPhoneStep('idle');
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="text-center pt-2">
        <h2 className="text-xl font-bold text-foreground">Find Your Profile</h2>
        <p className="text-sm text-muted-foreground mt-1">Search by full name or phone number</p>
      </div>

      {/* ── Firebase phone auth ────────────────────────────────────────────── */}
      {/* Invisible recaptcha anchor — must always be in the DOM */}
      <div id="recaptcha-container" />

      {firebaseUser ? (
        /* Logged-in pill */
        <div className="neumorphic-inset px-5 py-3 rounded-2xl flex items-center justify-between">
          <div>
            <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wide">Saved account</p>
            <p className="text-sm font-bold text-foreground">{firebaseUser.phoneNumber}</p>
          </div>
          <button onClick={handlePhoneSignOut} className="text-xs text-destructive font-semibold underline">
            Sign out
          </button>
        </div>
      ) : (
        /* Phone login card */
        <div className="neumorphic p-4 space-y-3">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">📱 Quick access — save your profile</p>

          {phoneStep === 'idle' && (
            <button
              onClick={() => setPhoneStep('phone')}
              className="w-full h-11 rounded-2xl neumorphic-inset text-sm font-semibold text-foreground flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
            >
              Login with my phone number
            </button>
          )}

          {phoneStep === 'phone' && (
            <div className="space-y-2">
              <div className="flex rounded-2xl overflow-hidden neumorphic-inset">
                <span className="flex items-center px-3 text-sm font-bold text-muted-foreground bg-transparent border-r border-border/40">+63</span>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={phoneInput}
                  onChange={e => setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="9XXXXXXXXX"
                  className="flex-1 h-11 bg-transparent px-3 text-base placeholder:text-muted-foreground/50 focus:outline-none"
                />
              </div>
              {phoneError && <p className="text-xs text-destructive px-1">{phoneError}</p>}
              <div className="flex gap-2">
                <button onClick={() => { setPhoneStep('idle'); setPhoneError(''); }} className="flex-1 h-10 rounded-xl neumorphic text-sm text-muted-foreground">
                  Cancel
                </button>
                <button
                  disabled={phoneInput.length < 9 || phoneLoading}
                  onClick={handleSendOtp}
                  className="flex-1 h-10 rounded-xl bg-primary text-white font-bold text-sm disabled:opacity-50 active:scale-[0.97]"
                >
                  {phoneLoading ? '…' : 'Send OTP'}
                </button>
              </div>
            </div>
          )}

          {phoneStep === 'otp' && (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground px-1">Enter the 6-digit code sent to +63{phoneInput}</p>
              <input
                type="tel"
                inputMode="numeric"
                value={otpInput}
                onChange={e => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="------"
                className="w-full h-11 rounded-2xl neumorphic-inset bg-transparent px-5 text-xl text-center tracking-[0.5em] placeholder:text-muted-foreground/30 focus:outline-none focus:ring-2 focus:ring-primary"
              />
              {phoneError && <p className="text-xs text-destructive px-1">{phoneError}</p>}
              <div className="flex gap-2">
                <button onClick={() => { setPhoneStep('phone'); setOtpInput(''); setPhoneError(''); }} className="flex-1 h-10 rounded-xl neumorphic text-sm text-muted-foreground">
                  Back
                </button>
                <button
                  disabled={otpInput.length !== 6 || phoneLoading}
                  onClick={handleVerifyOtp}
                  className="flex-1 h-10 rounded-xl bg-primary text-white font-bold text-sm disabled:opacity-50 active:scale-[0.97]"
                >
                  {phoneLoading ? '…' : 'Verify'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Search input */}
      <div className="relative">
        <input
          type="search"
          value={query}
          onChange={e => handleInput(e.target.value)}
          placeholder="e.g. Juan Dela Cruz or 09171234567"
          className="w-full h-14 rounded-2xl neumorphic-inset border-none bg-background px-5 text-base placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary pr-12"
        />
        {loading && <div className="absolute right-4 top-4"><Spinner /></div>}
      </div>

      {/* Results list */}
      {!selected && results.length > 0 && (
        <div className="space-y-2">
          {results.map(c => (
            <button
              key={c.id}
              onClick={() => { setSelected(c); setResults([]); }}
              className="w-full neumorphic px-5 py-4 text-left flex flex-col gap-0.5 hover:scale-[1.01] transition-transform active:scale-[0.99]"
            >
              <span className="font-bold text-foreground">{c.full_name}</span>
              <span className="text-sm text-muted-foreground">{c.phone} · {c.station_name}</span>
            </button>
          ))}
        </div>
      )}

      {query.length >= 2 && !loading && results.length === 0 && !selected && (
        <p className="text-center text-muted-foreground text-sm py-4">No customers found</p>
      )}

      {/* Profile card */}
      {selected && (
        <div className="neumorphic p-6 flex flex-col items-center gap-5">
          {/* Logo */}
          <img src={import.meta.env.BASE_URL + 'r1-logo.png'} alt="R1 Loyalty" className="w-16 h-16 object-contain drop-shadow-md" />

          {/* Customer full name */}
          <p className="text-xl font-bold text-foreground text-center">{selected.full_name}</p>

          {/* Station name */}
          <p className="text-sm font-semibold text-muted-foreground text-center tracking-wide">
            📍 {selected.station_name ?? 'R1 Station'}
          </p>

          {/* QR code */}
          <div className="neumorphic-inset p-4 rounded-2xl">
            <QRCodeSVG
              id="home-profile-qr"
              value={selected.qr_code}
              size={180}
              bgColor="#ffffff"
              fgColor="#1a1a2e"
              level="M"
            />
          </div>

          {/* Points balance */}
          <div className="neumorphic-inset w-full px-5 py-3 flex items-center justify-between rounded-2xl">
            <span className="text-sm font-semibold text-muted-foreground">Loyalty Points</span>
            <span className="text-2xl font-bold text-primary">{selected.points.toFixed(3)}</span>
          </div>

          {/* Download button */}
          <button
            ref={dlBtnRef}
            onClick={() => downloadAsImage(selected.full_name, selected.qr_code, selected.station_name)}
            className="w-full h-12 rounded-full bg-primary text-white font-bold text-base primary-glow flex items-center justify-center gap-2 hover:bg-red-500 transition-colors"
          >
            ⬇ Download as Image
          </button>

          {/* Search again */}
          <button
            onClick={() => { setSelected(null); setQuery(''); }}
            className="text-sm text-muted-foreground underline"
          >
            Search again
          </button>
        </div>
      )}

      {/* ── Blog Section ────────────────────────────────────────────────── */}
      <div className="neumorphic p-5 flex flex-col gap-4">
        {/* Header row */}
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-bold text-foreground text-base flex items-center gap-2">
            📰 Latest from Our Blog
          </h3>
          {/* Attribution note — satisfies Google's embedding guidelines */}
          <span className="text-[11px] text-muted-foreground leading-tight text-right shrink-0">
            Content from<br />our official blog
          </span>
        </div>

        {/* iframe embed — replace the src URL below with your public Blogger URL */}
        <div className="rounded-2xl overflow-hidden neumorphic-inset">
          <iframe
            src={bloggerUrl || 'about:blank'}
            title="R1 Loyalty Official Blog"
            loading="lazy"
            style={{ width: '100%', height: '480px', border: 'none', display: 'block' }}
          />
        </div>

        {/* View Full Blog button — replace href with your public Blogger URL */}
        <a
          href={bloggerUrl || '#'}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full h-12 rounded-full bg-primary text-white font-bold text-sm primary-glow flex items-center justify-center gap-2 hover:bg-red-500 transition-colors"
        >
          📖 View Full Blog
        </a>
      </div>
    </div>
  );
}

// ── REWARDS TAB ───────────────────────────────────────────────────────────

function RewardsTab() {
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [loading, setLoading] = useState(true);
  const BASE = '';

  useEffect(() => {
    fetch(`${BASE}/api/rewards/active`)
      .then(r => r.json())
      .then(d => setRewards(Array.isArray(d) ? d : []))
      .catch(() => setRewards([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="flex flex-col gap-5">
      <div className="text-center pt-2">
        <h2 className="text-xl font-bold text-foreground">Active Rewards</h2>
        <p className="text-sm text-muted-foreground mt-1">Redeem your points for these rewards at any R1 station</p>
      </div>

      {loading ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : rewards.length === 0 ? (
        <div className="neumorphic py-12 flex flex-col items-center gap-3 text-muted-foreground">
          <span className="text-4xl">🎁</span>
          <p className="font-semibold">No rewards available yet</p>
          <p className="text-sm">Check back soon!</p>
        </div>
      ) : (
        <div className="space-y-4">
          {rewards.map(r => (
            <div key={r.id} className="neumorphic overflow-hidden">
              {r.imageUrl && (
                <img src={r.imageUrl} alt={r.name} className="w-full h-40 object-cover" />
              )}
              <div className="p-5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-bold text-foreground text-base">{r.name}</h3>
                  <span className="shrink-0 bg-primary/10 text-primary font-bold text-sm px-3 py-1 rounded-full whitespace-nowrap">
                    {r.pointsRequired.toLocaleString()} pts
                  </span>
                </div>
                {r.description && (
                  <p className="text-sm text-muted-foreground mt-2 leading-relaxed">{r.description}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── MECHANICS TAB ─────────────────────────────────────────────────────────

function MechanicsTab() {
  const [rates, setRates] = useState<PointRate[]>([]);
  const [loading, setLoading] = useState(true);
  const BASE = '';

  useEffect(() => {
    fetch(`${BASE}/api/point-rates`)
      .then(r => r.json())
      .then(d => setRates(Array.isArray(d) ? d : []))
      .catch(() => setRates([]))
      .finally(() => setLoading(false));
  }, []);

  const rateMap = Object.fromEntries(rates.map(r => [r.fuelType, r.multiplier]));

  const fuelInfo: { key: string; label: string; icon: string; color: string }[] = [
    { key: 'unleaded', label: 'Unleaded', icon: '⛽', color: 'bg-blue-50 text-blue-700' },
    { key: 'diesel', label: 'Diesel', icon: '🚛', color: 'bg-amber-50 text-amber-700' },
    { key: 'premium', label: 'Premium', icon: '✨', color: 'bg-purple-50 text-purple-700' },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="text-center pt-2">
        <h2 className="text-xl font-bold text-foreground">How It Works</h2>
        <p className="text-sm text-muted-foreground mt-1">Earn and redeem points at any R1 Fuel station</p>
      </div>

      {/* Earning rules */}
      <div className="neumorphic p-5 space-y-4">
        <h3 className="font-bold text-foreground flex items-center gap-2">⚡ Earning Points</h3>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Every litre of fuel you purchase earns you loyalty points. The number of points depends on the fuel type:
        </p>

        {loading ? (
          <div className="flex justify-center py-4"><Spinner /></div>
        ) : (
          <div className="space-y-2">
            {fuelInfo.map(f => (
              <div key={f.key} className="neumorphic-inset px-4 py-3 flex items-center justify-between">
                <span className="font-semibold text-foreground flex items-center gap-2">
                  <span>{f.icon}</span> {f.label}
                </span>
                <span className={`font-bold text-lg px-3 py-0.5 rounded-full ${f.color}`}>
                  ×{rateMap[f.key] ?? '–'}
                  <span className="text-xs font-normal ml-1">per litre</span>
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="neumorphic-inset px-4 py-3 rounded-2xl text-sm text-muted-foreground">
          <strong className="text-foreground">Example:</strong> Buy 10L of Premium fuel →
          10 × {rateMap['premium'] ?? 2} = <strong className="text-primary">{10 * (rateMap['premium'] ?? 2)} points</strong>
        </div>
      </div>

      {/* Redeeming */}
      <div className="neumorphic p-5 space-y-3">
        <h3 className="font-bold text-foreground flex items-center gap-2">🎁 Redeeming Points</h3>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Once you have enough points, you can redeem them for rewards at any R1 station. Just show your QR code to the station staff.
        </p>
        <div className="neumorphic-inset px-4 py-3 rounded-2xl text-sm text-muted-foreground">
          <strong className="text-foreground">How to redeem:</strong>
          <ol className="list-decimal list-inside mt-2 space-y-1">
            <li>Visit any R1 station</li>
            <li>Show your QR code from the Home tab</li>
            <li>Ask staff to process your redemption</li>
            <li>Enjoy your reward!</li>
          </ol>
        </div>
      </div>

      {/* How to join */}
      <div className="neumorphic p-5 space-y-3">
        <h3 className="font-bold text-foreground flex items-center gap-2">📝 How to Join</h3>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Not yet a member? Register in the <strong>Register</strong> tab or ask any R1 station staff to enrol you. It's free and instant!
        </p>
      </div>
    </div>
  );
}

// ── REGISTER TAB ──────────────────────────────────────────────────────────

function RegisterTab() {
  const [stations, setStations] = useState<Station[]>([]);
  const [form, setForm] = useState({ fullName: '', phone: '', stationId: '' });
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState<{ full_name: string; qr_code: string; points: number } | null>(null);
  const [error, setError] = useState('');
  const BASE = '';

  useEffect(() => {
    fetch(`${BASE}/api/public/stations`)
      .then(r => r.json())
      .then(d => setStations(Array.isArray(d) ? d : []))
      .catch(() => setStations([]));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!form.fullName.trim() || !form.phone || !form.stationId) {
      setError('All fields are required.');
      return;
    }
    setLoading(true);
    try {
      const r = await fetch(`${BASE}/api/public/customers/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: form.fullName.trim(),
          phone: form.phone,
          stationId: parseInt(form.stationId),
        }),
      });
      const data = await r.json();
      if (!r.ok) { setError(data.error ?? 'Registration failed.'); return; }
      setSuccess({ full_name: data.full_name, qr_code: data.qr_code, points: data.points });
    } catch { setError('Network error. Please try again.'); }
    finally { setLoading(false); }
  }

  if (success) {
    return (
      <div className="flex flex-col items-center gap-5 py-4">
        <div className="text-center">
          <div className="text-4xl mb-2">🎉</div>
          <h2 className="text-xl font-bold text-foreground">Welcome, {success.full_name}!</h2>
          <p className="text-sm text-muted-foreground mt-1">You're now a member of the R1 Loyalty Program</p>
        </div>

        <div className="neumorphic p-5 flex flex-col items-center gap-4 w-full">
          <div className="neumorphic-inset p-4 rounded-2xl">
            <QRCodeSVG
              id="customer-qr-svg"
              value={success.qr_code}
              size={180}
              bgColor="#ffffff"
              fgColor="#1a1a2e"
              level="M"
            />
          </div>
          <div className="text-center">
            <p className="text-sm text-muted-foreground">Your QR Code</p>
            <p className="text-xs font-mono text-foreground mt-1">{success.qr_code}</p>
          </div>
          <button
            onClick={() => { downloadQR(success.qr_code, success.full_name); }}
            className="w-full h-12 rounded-full bg-primary text-white font-bold primary-glow"
          >
            ⬇ Download QR Code
          </button>
        </div>

        <button
          onClick={() => { setSuccess(null); setForm({ fullName: '', phone: '', stationId: '' }); }}
          className="text-sm text-muted-foreground underline"
        >
          Register another account
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="text-center pt-2">
        <h2 className="text-xl font-bold text-foreground">Register</h2>
        <p className="text-sm text-muted-foreground mt-1">Join the R1 Loyalty Program — it's free!</p>
      </div>

      <form onSubmit={handleSubmit} className="neumorphic p-6 space-y-4">
        <div className="space-y-1.5">
          <label className="text-sm font-semibold text-foreground block">Full Name</label>
          <input
            type="text"
            value={form.fullName}
            onChange={e => setForm(f => ({ ...f, fullName: e.target.value }))}
            placeholder="Juan Dela Cruz"
            className="w-full h-13 rounded-2xl neumorphic-inset border-none bg-background px-5 text-base placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-semibold text-foreground block">PH Mobile Number</label>
          <input
            type="tel"
            value={form.phone}
            onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
            placeholder="09171234567"
            className="w-full h-13 rounded-2xl neumorphic-inset border-none bg-background px-5 text-base placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <p className="text-xs text-muted-foreground px-1">Format: 09XXXXXXXXX</p>
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-semibold text-foreground block">Nearest R1 Station</label>
          <select
            value={form.stationId}
            onChange={e => setForm(f => ({ ...f, stationId: e.target.value }))}
            className="w-full h-13 rounded-2xl neumorphic-inset border-none bg-background px-5 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="">Select your nearest station…</option>
            {stations.map(s => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>

        {error && (
          <div className="neumorphic-inset px-4 py-3 rounded-xl text-sm text-destructive font-semibold">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full h-14 rounded-full bg-primary text-white font-bold text-base primary-glow flex items-center justify-center gap-2 disabled:opacity-60 hover:bg-red-500 transition-colors mt-2"
        >
          {loading ? <Spinner /> : '📝 Register Now'}
        </button>
      </form>
    </div>
  );
}

// ── MAIN APP ──────────────────────────────────────────────────────────────

type TabId = 'home' | 'rewards' | 'mechanics' | 'register';

const TABS: { id: TabId; label: string; icon: React.ElementType }[] = [
  { id: 'home',      label: 'Home',      icon: Home     },
  { id: 'rewards',   label: 'Rewards',   icon: Gift     },
  { id: 'mechanics', label: 'Mechanics', icon: Info     },
  { id: 'register',  label: 'Register',  icon: UserPlus },
];

export default function App() {
  const [tab, setTab] = useState<TabId>('home');
  const [refreshSpinning, setRefreshSpinning] = useState(false);

  function handleRefresh() {
    setRefreshSpinning(true);
    setTimeout(() => window.location.reload(), 300);
  }

  return (
    <div className="min-h-[100dvh] flex flex-col bg-background max-w-md mx-auto relative">
      {/* Header */}
      <header className="neumorphic rounded-none rounded-b-3xl px-5 py-4 flex items-center gap-3 sticky top-0 z-10">
        <img src={import.meta.env.BASE_URL + 'r1-logo.png'} alt="R1 Loyalty" className="w-9 h-9 object-contain shrink-0 drop-shadow-md" />
        <div className="flex-1">
          <h1 className="text-base font-bold text-foreground leading-tight">R1 Loyalty</h1>
          <p className="text-xs text-muted-foreground leading-tight">Customer Portal</p>
        </div>
        <button
          onClick={handleRefresh}
          aria-label="Refresh app"
          className="w-9 h-9 flex items-center justify-center bg-background rounded-xl shadow-neumorphic text-muted-foreground hover:text-primary transition-colors shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${refreshSpinning ? 'animate-spin' : ''}`} />
        </button>
      </header>

      {/* Content */}
      <main className="flex-1 overflow-y-auto px-4 py-4 pb-24">
        {tab === 'home' && <HomeTab />}
        {tab === 'rewards' && <RewardsTab />}
        {tab === 'mechanics' && <MechanicsTab />}
        {tab === 'register' && <RegisterTab />}
      </main>

      {/* Bottom nav */}
      <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md neumorphic rounded-none rounded-t-3xl px-2 py-2 flex z-10">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex-1 flex flex-col items-center gap-0.5 py-2 rounded-2xl transition-all ${
              tab === t.id
                ? 'neumorphic-inset text-primary'
                : 'text-muted-foreground'
            }`}
          >
            <t.icon className="w-5 h-5" strokeWidth={2} />
            <span className="text-[11px] font-semibold">{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
