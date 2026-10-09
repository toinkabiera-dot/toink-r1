//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import html2canvas from 'html2canvas';
import { QRCodeSVG } from 'qrcode.react';
import QRCode from 'qrcode';
import { ArrowLeft, Home, Gift, Info, UserPlus, RefreshCw, Fuel, Truck, Sparkles, Zap, MapPin, Download } from 'lucide-react';
import './index.css';
import MessengerBanner from '@/components/MessengerBanner';
import CustomerPostsFeed from '@/components/CustomerPostsFeed';
import { LegalFooter } from '@/components/LegalFooter';
import { isPublicInfoPageId, LegalInfoPage, type PublicInfoPageId } from '@/components/LegalInfoPage';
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

function maskCustomerName(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';

  return words.map((word, index) => {
    const characters = Array.from(word);
    if (characters.length === 1) return 'x';
    if (characters.length === 2) return `${characters[0]}x`;

    const isFirstName = index === 0;
    const isLastName = index === words.length - 1 && words.length > 1;
    let visibleAtStart = isFirstName ? 2 : 1;
    let visibleAtEnd = isLastName ? 2 : 1;

    if (visibleAtStart + visibleAtEnd >= characters.length) {
      visibleAtStart = 1;
      visibleAtEnd = 1;
    }

    const hiddenCount = characters.length - visibleAtStart - visibleAtEnd;
    return [
      ...characters.slice(0, visibleAtStart),
      ...Array.from({ length: hiddenCount }, () => 'x'),
      ...characters.slice(characters.length - visibleAtEnd),
    ].join('');
  }).join(' ');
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
  const W = 900, H = 1320;
  const BLACK = '#000000';
  const RED = '#C8102E';
  const GOLD = '#D4AF37';
  const WHITE = '#FFFFFF';

  const canvas = document.createElement('canvas');
  canvas.width  = W;
  canvas.height = H;
  const maybeContext = canvas.getContext('2d');
  if (!maybeContext) throw new Error('Unable to create the loyalty card image.');
  const ctx: CanvasRenderingContext2D = maybeContext;

  function roundedRect(x: number, y: number, w: number, h: number, radius: number) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function fittedCenteredText(
    text: string,
    y: number,
    maxWidth: number,
    size: number,
    minSize: number,
    weight: 'normal' | 'bold',
    color: string,
  ) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let fontSize = size;
    ctx.font = `${weight} ${fontSize}px sans-serif`;
    while (fontSize > minSize && ctx.measureText(text).width > maxWidth) {
      fontSize -= 2;
      ctx.font = `${weight} ${fontSize}px sans-serif`;
    }
    ctx.fillStyle = color;
    ctx.fillText(text, W / 2, y, maxWidth);
  }

  // Modern black card with a gold frame and restrained red accents.
  ctx.fillStyle = BLACK;
  ctx.fillRect(0, 0, W, H);
  roundedRect(28, 28, W - 56, H - 56, 42);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 5;
  ctx.stroke();
  roundedRect(43, 43, W - 86, H - 86, 32);
  ctx.strokeStyle = RED;
  ctx.lineWidth = 2;
  ctx.stroke();

  let brandLogo: HTMLImageElement | null = null;
  try {
    brandLogo = await loadImage(import.meta.env.BASE_URL + 'r1-logo.png');
  } catch {
    // Keep the pass downloadable if the logo asset is temporarily unavailable.
  }

  // Brand logo and header.
  roundedRect(78, 78, 104, 104, 24);
  ctx.fillStyle = WHITE;
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.save();
  roundedRect(84, 84, 92, 92, 18);
  ctx.clip();
  if (brandLogo) {
    const logoScale = Math.min(84 / brandLogo.naturalWidth, 84 / brandLogo.naturalHeight);
    const logoWidth = brandLogo.naturalWidth * logoScale;
    const logoHeight = brandLogo.naturalHeight * logoScale;
    ctx.drawImage(
      brandLogo,
      130 - logoWidth / 2,
      130 - logoHeight / 2,
      logoWidth,
      logoHeight,
    );
  } else {
    ctx.fillStyle = RED;
    ctx.fillRect(84, 84, 92, 92);
    ctx.fillStyle = WHITE;
    ctx.font = 'bold 48px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('R1', 130, 130);
  }
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('R1 FUEL & OIL', 214, 108);
  ctx.fillStyle = WHITE;
  ctx.font = 'bold 38px sans-serif';
  ctx.fillText('LOYALTY PASS', 214, 153);

  roundedRect(680, 102, 140, 54, 27);
  ctx.fillStyle = RED;
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = WHITE;
  ctx.font = 'bold 17px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MEMBER', 750, 129);

  ctx.beginPath();
  ctx.moveTo(80, 222);
  ctx.lineTo(820, 222);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Masked customer and station details.
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('CARD HOLDER', W / 2, 268);
  fittedCenteredText(name, 318, 740, 44, 28, 'bold', WHITE);

  ctx.fillStyle = RED;
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('REGISTERED STATION', W / 2, 362);
  fittedCenteredText(stationName || 'R1 Station', 400, 740, 23, 16, 'normal', WHITE);

  // High-contrast QR on a clean white panel for reliable scanning.
  const panelX = 112, panelY = 444, panelW = 676, panelH = 684;
  roundedRect(panelX, panelY, panelW, panelH, 34);
  ctx.fillStyle = WHITE;
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 6;
  ctx.stroke();

  const QR = 556;
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, qrCode, {
    width: QR, margin: 1,
    errorCorrectionLevel: 'H',
    color: { dark: BLACK, light: WHITE },
  });
  ctx.drawImage(qrCanvas, (W - QR) / 2, 474, QR, QR);

  // Small centered brand mark, backed by white for contrast against QR modules.
  const logoBadgeSize = 136;
  const logoBadgeX = (W - logoBadgeSize) / 2;
  const logoBadgeY = 474 + (QR - logoBadgeSize) / 2;
  roundedRect(logoBadgeX, logoBadgeY, logoBadgeSize, logoBadgeSize, 22);
  ctx.fillStyle = WHITE;
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 5;
  ctx.stroke();

  if (brandLogo) {
    const qrLogoSize = 104;
    const qrLogoScale = Math.min(qrLogoSize / brandLogo.naturalWidth, qrLogoSize / brandLogo.naturalHeight);
    const qrLogoWidth = brandLogo.naturalWidth * qrLogoScale;
    const qrLogoHeight = brandLogo.naturalHeight * qrLogoScale;
    ctx.drawImage(
      brandLogo,
      W / 2 - qrLogoWidth / 2,
      474 + QR / 2 - qrLogoHeight / 2,
      qrLogoWidth,
      qrLogoHeight,
    );
  } else {
    ctx.fillStyle = RED;
    ctx.font = 'bold 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('R1', W / 2, 474 + QR / 2);
  }

  ctx.fillStyle = RED;
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('R1 LOYALTY CODE', W / 2, 1070);

  ctx.beginPath();
  ctx.moveTo(190, 1162);
  ctx.lineTo(710, 1162);
  ctx.strokeStyle = RED;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('SCAN TO EARN & REDEEM', W / 2, 1202);
  ctx.fillStyle = WHITE;
  ctx.font = '16px sans-serif';
  ctx.fillText('PRESENT THIS PASS AT ANY R1 STATION', W / 2, 1242);

  // Download with a generic filename so customer details are not exposed there.
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = 'R1-Loyalty-Pass.png';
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

function CustomerSearchField({
  id,
  value,
  loading,
  onChange,
  className,
}: {
  id: string;
  value: string;
  loading: boolean;
  onChange: (value: string) => void;
  className: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <input
        id={id}
        type="search"
        value={value}
        onChange={event => onChange(event.target.value)}
        aria-label="Search by customer name or phone number"
        placeholder="e.g. Juan Dela Cruz or 09171234567"
        className="w-full h-14 rounded-2xl neumorphic-inset border-none bg-background px-5 text-base placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary pr-12"
      />
      {loading && <div className="absolute right-4 top-4" aria-hidden="true"><Spinner /></div>}
    </div>
  );
}

// ── HOME TAB ──────────────────────────────────────────────────────────────

function HomeTab({ desktopSearchHost }: { desktopSearchHost: HTMLElement | null }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Customer | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dlBtnRef = useRef<HTMLButtonElement>(null);

  const BASE = '';

  async function search(q: string) {
    if (q.trim().length < 2) { setResults([]); return; }
    setLoading(true);
    try {
      const r = await fetch(`${BASE}/api/public/customers/search?q=${encodeURIComponent(q)}`, { cache: 'no-store' });
      const data = await r.json();
      setResults(Array.isArray(data)
        ? data.map((customer: Customer) => ({
            ...customer,
            full_name: maskCustomerName(customer.full_name),
            phone: '',
          }))
        : []);
    } catch { setResults([]); }
    finally { setLoading(false); }
  }

  function handleInput(v: string) {
    setQuery(v);
    setSelected(null);
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => search(v), 400);
  }

  return (
    <div className={`home-tab flex flex-col gap-5 ${query.trim().length >= 2 || selected ? 'has-profile-activity' : ''}`}>
      <div className="home-lookup flex flex-col gap-5">
      <div className="home-search-intro text-center pt-2">
        <h2 className="text-xl font-bold text-foreground">Find Your Profile</h2>
        <p className="text-sm text-muted-foreground mt-1">Search by full name or phone number</p>
      </div>

      {/* Search input */}
      <CustomerSearchField
        id="customer-profile-search-mobile"
        value={query}
        loading={loading}
        onChange={handleInput}
        className="mobile-home-search"
      />
      {desktopSearchHost && createPortal(
        <CustomerSearchField
          id="customer-profile-search-desktop"
          value={query}
          loading={loading}
          onChange={handleInput}
          className="desktop-profile-search"
        />,
        desktopSearchHost,
      )}

      {/* Results list */}
      {!selected && results.length > 0 && (
        <div className="space-y-2">
          {results.map(c => (
            <button
              key={c.id}
              onClick={() => {
                if (debounce.current) clearTimeout(debounce.current);
                setSelected(c);
                setResults([]);
                setQuery('');
              }}
              className="w-full neumorphic px-5 py-4 text-left flex flex-col gap-0.5 hover:scale-[1.01] transition-transform active:scale-[0.99]"
            >
              <span className="font-bold text-foreground">{c.full_name}</span>
              <span className="text-sm text-muted-foreground">{c.station_name ?? 'R1 Station'}</span>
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
            {selected.station_name ?? 'R1 Station'}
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
            <Download className="w-4 h-4" /> Download as Image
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
      </div>

      <CustomerPostsFeed />
    </div>
  );
}

// ── REWARDS TAB ───────────────────────────────────────────────────────────

function rewardBadge(pts: number): { label: string; cls: string } {
  if (pts >= 50000) return { label: 'EXCLUSIVE', cls: 'bg-purple-100 text-purple-700' };
  if (pts >= 10000) return { label: 'POPULAR',   cls: 'bg-orange-100 text-orange-700' };
  return               { label: 'REWARD',       cls: 'bg-green-100  text-green-700'  };
}

function RewardsTab() {
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [loading, setLoading] = useState(true);
  const [zoomedImg, setZoomedImg] = useState<{ src: string; alt: string; pts: number } | null>(null);
  const BASE = '';

  useEffect(() => {
    fetch(`${BASE}/api/rewards/active`)
      .then(r => r.json())
      .then(d => setRewards(Array.isArray(d) ? d : []))
      .catch(() => setRewards([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    document.body.style.overflow = zoomedImg ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [zoomedImg]);

  const logoSrc = import.meta.env.BASE_URL + 'r1-logo.png';

  return (
    <div className="flex flex-col gap-5 pb-2">

      {/* ── Page header ── */}
      <div className="text-center pt-2">
        <div className="flex items-center justify-center gap-2 mb-1">
          <img src={logoSrc} alt="R1" className="w-7 h-7 rounded-full object-cover ring-2 ring-primary/20" />
          <h2 className="text-xl font-bold text-foreground">R1 Loyalty Rewards</h2>
        </div>
        <p className="text-sm text-muted-foreground">
          {loading
            ? 'Loading…'
            : rewards.length === 0
            ? 'No rewards yet — check back soon'
            : `${rewards.length} reward${rewards.length !== 1 ? 's' : ''} available · Redeem at any R1 station`}
        </p>
      </div>

      {loading ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : rewards.length === 0 ? (
        <div className="neumorphic py-14 flex flex-col items-center gap-3 text-muted-foreground">
          <Gift className="h-10 w-10 text-primary/60" aria-hidden="true" />
          <p className="font-bold text-base text-foreground">No rewards available yet</p>
          <p className="text-sm">Check back soon!</p>
        </div>
      ) : (
        <div className="space-y-5">
          {rewards.map(r => {
            const badge = rewardBadge(r.pointsRequired);
            return (
              <div key={r.id} className="neumorphic overflow-hidden" style={{ borderRadius: '1.25rem' }}>

                {/* ── Instagram-style post header ── */}
                <div className="flex items-center gap-3 px-4 py-3 border-b border-muted/30">
                  {/* Avatar */}
                  <div className="w-9 h-9 rounded-full overflow-hidden ring-2 ring-primary/25 shrink-0">
                    <img src={logoSrc} alt="R1 Loyalty" className="w-full h-full object-cover" />
                  </div>
                  {/* Title / subtitle */}
                  <div className="flex-1 min-w-0">
                    <p className="font-black text-foreground text-sm leading-tight">R1 Loyalty Rewards</p>
                    <p className="text-[10px] text-muted-foreground">Active Reward</p>
                  </div>
                  {/* Tier badge */}
                  <span className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full shrink-0 ${badge.cls}`}>
                    {badge.label}
                  </span>
                </div>

                {/* ── Natural image area — height follows the image's intrinsic ratio ── */}
                <div
                  className="reward-media-frame"
                  onClick={() => r.imageUrl && setZoomedImg({ src: r.imageUrl, alt: r.name, pts: r.pointsRequired })}
                >
                  {r.imageUrl ? (
                    <>
                      {/* Blurred bokeh background */}
                      <img
                        src={r.imageUrl}
                        aria-hidden
                        className="reward-media-backdrop"
                      />
                      {/* Main image — fully contained, no crop */}
                      <img
                        src={r.imageUrl}
                        alt={r.name}
                        className="reward-media-image transition-transform duration-300 active:scale-95"
                      />
                      {/* Points pill floating on image */}
                      <div className="absolute top-3 left-3 z-20 bg-black/55 backdrop-blur-md rounded-full px-3 py-1.5 flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                        <span className="text-white font-black text-xs">{r.pointsRequired.toLocaleString()} pts</span>
                      </div>
                      {/* Expand hint */}
                      <div className="absolute bottom-3 right-3 z-20 bg-black/40 backdrop-blur-sm rounded-full p-1.5">
                        <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>
                        </svg>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-3 py-20 text-white/50">
                      <Gift className="h-12 w-12" aria-hidden="true" />
                      <span className="font-semibold text-sm">No image yet</span>
                    </div>
                  )}
                </div>

                {/* ── Bottom caption — no social icons ── */}
                <div className="px-4 pt-3.5 pb-4">
                  {/* Name + points */}
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <h3 className="font-black text-foreground text-base leading-snug flex-1 min-w-0">{r.name}</h3>
                    <span className="shrink-0 bg-primary text-white font-bold text-sm px-3 py-1 rounded-full primary-glow whitespace-nowrap">
                      {r.pointsRequired.toLocaleString()} pts
                    </span>
                  </div>
                  {r.description && (
                    <p className="text-sm text-muted-foreground leading-relaxed mb-3">{r.description}</p>
                  )}
                  {/* Footer line */}
                  <div className="flex items-center gap-2 pt-3 border-t border-muted/30">
                    <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    <span className="text-xs text-muted-foreground font-medium">Redeem at any R1 Fuel Station</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Full-screen image lightbox ── */}
      {zoomedImg && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center"
          style={{ backgroundColor: 'rgba(0,0,0,0.97)', animation: 'fadeInLightbox 0.2s ease' }}
          onClick={() => setZoomedImg(null)}
        >
          {/* Close */}
          <button
            className="absolute top-5 right-5 text-white/80 hover:text-white z-10 p-2"
            onClick={() => setZoomedImg(null)}
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
          {/* Top label */}
          <div className="absolute top-5 left-0 right-0 flex items-center justify-center gap-2 px-16">
            <img src={logoSrc} alt="" className="w-6 h-6 rounded-full object-cover" />
            <span className="text-white/80 text-sm font-bold">R1 Loyalty Rewards</span>
          </div>
          {/* Image */}
          <img
            src={zoomedImg.src}
            alt={zoomedImg.alt}
            onClick={e => e.stopPropagation()}
            className="max-w-full max-h-[80vh] object-contain select-none rounded-xl"
            style={{ animation: 'zoomInImg 0.25s cubic-bezier(0.34,1.56,0.64,1)' }}
          />
          {/* Bottom caption */}
          <div className="absolute bottom-0 left-0 right-0 px-6 py-6 bg-gradient-to-t from-black/80 to-transparent">
            <p className="text-white font-black text-base mb-1">{zoomedImg.alt}</p>
            <p className="text-primary font-bold text-sm">{zoomedImg.pts.toLocaleString()} pts · Redeem at any R1 station</p>
          </div>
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

  const fuelInfo: { key: string; label: string; icon: React.ElementType; color: string; iconColor: string }[] = [
    { key: 'unleaded', label: 'Unleaded', icon: Fuel, color: 'bg-blue-50 text-blue-700', iconColor: 'bg-blue-500/10 text-blue-600 dark:text-blue-400' },
    { key: 'diesel', label: 'Diesel', icon: Truck, color: 'bg-amber-50 text-amber-700', iconColor: 'bg-amber-500/10 text-amber-600 dark:text-amber-400' },
    { key: 'premium', label: 'Premium', icon: Sparkles, color: 'bg-purple-50 text-purple-700', iconColor: 'bg-purple-500/10 text-purple-600 dark:text-purple-400' },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="text-center pt-2">
        <h2 className="text-xl font-bold text-foreground">How It Works</h2>
        <p className="text-sm text-muted-foreground mt-1">Earn and redeem points at any R1 Fuel station</p>
      </div>

      {/* Earning rules */}
      <div className="neumorphic p-5 space-y-4">
        <h3 className="font-bold text-foreground flex items-center gap-3">
          <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-amber-500/10 text-amber-600 ring-1 ring-amber-500/15">
            <Zap className="h-5 w-5" />
          </span>
          <span>Earning Points</span>
        </h3>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Every litre of fuel you purchase earns you loyalty points. The number of points depends on the fuel type:
        </p>

        {loading ? (
          <div className="flex justify-center py-4"><Spinner /></div>
        ) : (
          <div className="space-y-2">
            {fuelInfo.map(({ key, label, icon: FuelIcon, color, iconColor }) => (
              <div key={key} className="neumorphic-inset px-4 py-3 flex items-center justify-between">
                <span className="font-semibold text-foreground flex items-center gap-3">
                  <span aria-hidden="true" className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${iconColor}`}>
                    <FuelIcon className="h-4 w-4" />
                  </span>
                  <span>{label}</span>
                </span>
                <span className={`font-bold text-lg px-3 py-0.5 rounded-full ${color}`}>
                  ×{rateMap[key] ?? '–'}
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
        <h3 className="font-bold text-foreground flex items-center gap-3">
          <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/15">
            <Gift className="h-5 w-5" />
          </span>
          <span>Redeeming Points</span>
        </h3>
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
        <h3 className="font-bold text-foreground flex items-center gap-3">
          <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-blue-500/10 text-blue-600 ring-1 ring-blue-500/15 dark:text-blue-400">
            <UserPlus className="h-5 w-5" />
          </span>
          <span>How to Join</span>
        </h3>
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
          <div className="mb-2 text-xs font-extrabold uppercase tracking-[.22em] text-primary">Registration complete</div>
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
            <Download className="mx-auto mr-2 inline-block h-4 w-4" /> Download QR Code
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
          {loading ? <Spinner /> : 'Register Now'}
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
  const [desktopSearchHost, setDesktopSearchHost] = useState<HTMLElement | null>(null);
  const captureDesktopSearchHost = useCallback((node: HTMLElement | null) => setDesktopSearchHost(node), []);
  const [infoPage, setInfoPage] = useState<PublicInfoPageId | null>(() => {
    const requestedPage = new URLSearchParams(window.location.search).get('info');
    return isPublicInfoPageId(requestedPage) ? requestedPage : null;
  });

  function handleRefresh() {
    setRefreshSpinning(true);
    setTimeout(() => window.location.reload(), 300);
  }

  useEffect(() => {
    const syncInfoPage = () => {
      const requestedPage = new URLSearchParams(window.location.search).get('info');
      setInfoPage(isPublicInfoPageId(requestedPage) ? requestedPage : null);
    };
    window.addEventListener('popstate', syncInfoPage);
    return () => window.removeEventListener('popstate', syncInfoPage);
  }, []);

  function openInfoPage(page: PublicInfoPageId) {
    const url = new URL(window.location.href);
    url.searchParams.set('info', page);
    window.history.pushState({}, '', `${url.pathname}${url.search}${url.hash}`);
    setInfoPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function closeInfoPage() {
    const url = new URL(window.location.href);
    url.searchParams.delete('info');
    window.history.pushState({}, '', `${url.pathname}${url.search}${url.hash}`);
    setInfoPage(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function selectTab(nextTab: TabId) {
    if (infoPage) {
      const url = new URL(window.location.href);
      url.searchParams.delete('info');
      window.history.pushState({}, '', `${url.pathname}${url.search}${url.hash}`);
      setInfoPage(null);
    }
    setTab(nextTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (infoPage) {
    return (
      <div className="customer-shell min-h-[100dvh] flex flex-col bg-background relative">
        <aside className="desktop-rail" aria-label="Customer portal navigation">
          <div className="flex items-center gap-3 px-3 mb-10">
            <img src={import.meta.env.BASE_URL + 'r1-logo.png'} alt="R1 Loyalty" className="h-11 w-11 object-contain" />
            <div>
              <p className="brand-wordmark text-lg font-extrabold text-foreground">R1 Loyalty</p>
              <p className="text-xs text-muted-foreground">Customer Portal</p>
            </div>
          </div>
          <p className="px-4 pb-3 text-[10px] font-bold uppercase tracking-[.2em] text-muted-foreground">Explore</p>
          <nav className="flex flex-col gap-2">
            {TABS.map(t => (
              <button key={t.id} type="button" onClick={() => selectTab(t.id)} className="desktop-nav-button flex items-center text-sm font-semibold text-muted-foreground">
                <t.icon className="h-5 w-5" aria-hidden="true" />{t.label}
              </button>
            ))}
          </nav>
          <div className="mt-auto neumorphic rounded-2xl p-4">
            <p className="text-xs font-bold text-foreground">R1 Fuel &amp; Oil</p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">Your loyalty profile, rewards and station updates.</p>
          </div>
        </aside>
        <div className="desktop-main flex min-h-[100dvh] flex-col">
        <header className="neumorphic rounded-none rounded-b-3xl px-5 py-4 flex items-center gap-3 sticky top-0 z-10 md:hidden">
          <button
            type="button"
            onClick={closeInfoPage}
            aria-label="Back to customer portal"
            className="w-9 h-9 flex items-center justify-center rounded-xl bg-background shadow-neumorphic text-muted-foreground hover:text-primary"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex-1">
            <p className="text-base font-bold text-foreground leading-tight">R1 Loyalty</p>
            <p className="text-xs text-muted-foreground leading-tight">Customer Portal</p>
          </div>
        </header>
        <header className="desktop-toolbar">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.16em] text-muted-foreground">R1 Loyalty · Customer portal</p>
            <h1 className="desktop-page-title mt-1 text-xl font-extrabold text-foreground">Information</h1>
          </div>
          <button type="button" onClick={closeInfoPage} className="neumorphic inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-bold text-foreground hover:text-primary">
            <ArrowLeft className="h-4 w-4" /> Back to portal
          </button>
        </header>
        <main className="flex-1 overflow-y-auto px-4 py-4 desktop-content-wrap">
          <div className="desktop-workspace">
            <LegalInfoPage page={infoPage} />
            <LegalFooter onNavigate={openInfoPage} />
          </div>
        </main>
        </div>
      </div>
    );
  }

  return (
    <div className="customer-shell min-h-[100dvh] flex flex-col bg-background relative">
      <aside className="desktop-rail" aria-label="Customer portal navigation">
        <div className="flex items-center gap-3 px-3 mb-10">
          <img src={import.meta.env.BASE_URL + 'r1-logo.png'} alt="R1 Loyalty" className="h-11 w-11 object-contain" />
          <div>
            <p className="brand-wordmark text-lg font-extrabold text-foreground">R1 Loyalty</p>
            <p className="text-xs text-muted-foreground">Customer Portal</p>
          </div>
        </div>
        <p className="px-4 pb-3 text-[10px] font-bold uppercase tracking-[.2em] text-muted-foreground">Explore</p>
        <nav className="flex flex-col gap-2">
          {TABS.map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => selectTab(t.id)}
              aria-current={tab === t.id ? 'page' : undefined}
              className="desktop-nav-button flex items-center text-sm font-semibold text-muted-foreground"
            >
              <t.icon className="h-5 w-5" aria-hidden="true" />
              {t.label}
            </button>
          ))}
        </nav>
        <div className="mt-auto neumorphic rounded-2xl p-4">
          <p className="text-xs font-bold text-foreground">R1 Fuel &amp; Oil</p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">Your loyalty profile, rewards and station updates.</p>
        </div>
      </aside>
      <div className="desktop-main flex min-h-[100dvh] flex-col">
      {/* Header */}
      <header className="neumorphic rounded-none rounded-b-3xl px-5 py-4 flex items-center gap-3 sticky top-0 z-10 md:hidden">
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

      <header className="desktop-toolbar">
        <div className="desktop-toolbar-heading">
          <p className="text-xs font-bold uppercase tracking-[.16em] text-muted-foreground">R1 Loyalty · Customer portal</p>
          <h1 className="desktop-page-title mt-1 text-xl font-extrabold text-foreground">{TABS.find(item => item.id === tab)?.label}</h1>
        </div>
        {tab === 'home' && <div ref={captureDesktopSearchHost} className="desktop-home-search-slot" />}
        <div className="desktop-toolbar-actions flex items-center gap-3">
          <span className="text-sm font-semibold text-muted-foreground">R1 Fuel &amp; Oil</span>
          <button
            type="button"
            onClick={handleRefresh}
            aria-label="Refresh app"
            className="neumorphic flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:text-primary"
          >
            <RefreshCw className={`h-4 w-4 ${refreshSpinning ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      {/* In-app browser warning (Messenger / Facebook WebView) */}
      <MessengerBanner />

      <nav className="tablet-nav neumorphic hidden" aria-label="Customer portal navigation">
        {TABS.map(t => (
          <button key={t.id} type="button" onClick={() => selectTab(t.id)} aria-current={tab === t.id ? 'page' : undefined} className={`desktop-nav-button flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-semibold ${tab === t.id ? 'text-primary' : 'text-muted-foreground'}`}>
            <t.icon className="h-4 w-4" aria-hidden="true" />{t.label}
          </button>
        ))}
      </nav>

      {/* Content */}
      <main className="flex-1 overflow-y-auto px-4 py-4 pb-24 desktop-content-wrap">
        <div className="desktop-workspace">
          {tab === 'home' && <HomeTab desktopSearchHost={desktopSearchHost} />}
          {tab === 'rewards' && <RewardsTab />}
          {tab === 'mechanics' && <MechanicsTab />}
          {tab === 'register' && <RegisterTab />}
          <LegalFooter onNavigate={openInfoPage} />
        </div>
      </main>

      {/* Bottom nav */}
      <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md neumorphic rounded-none rounded-t-3xl px-2 py-2 flex z-10">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => selectTab(t.id)}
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
    </div>
  );
}
