import { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Fuel,
  Gift,
  Home,
  Info,
  RefreshCw,
  Sparkles,
  Truck,
  UserPlus,
  Zap,
} from 'lucide-react';
import './_group.css';
import './Updated.css';

type TabId = 'home' | 'rewards' | 'mechanics' | 'register';

const TABS: { id: TabId; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'rewards', label: 'Rewards', icon: Gift },
  { id: 'mechanics', label: 'Mechanics', icon: Info },
  { id: 'register', label: 'Register', icon: UserPlus },
];

type Customer = {
  full_name: string;
  phone: string;
  points: number;
  qr_code: string;
  station_name: string;
};

const sampleCustomer: Customer = {
  full_name: 'Juan Dela Cruz',
  phone: '09171234567',
  points: 128.5,
  qr_code: 'R1-CUSTOMER-10428',
  station_name: 'R1 Fuel Station · Quezon City',
};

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

function Spinner() {
  return <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />;
}

function ProfileSearchField({
  id,
  value,
  onChange,
  className,
}: {
  id: string;
  value: string;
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
    </div>
  );
}

function QRVisual() {
  // Decorative QR-like visual for the static baseline (no network QR service).
  const modules = Array.from({ length: 441 }, (_, index) => {
    const x = index % 21;
    const y = Math.floor(index / 21);
    const inFinder = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13);
    if (inFinder) {
      const fx = x > 13 ? x - 14 : x % 7;
      const fy = y > 13 ? y - 14 : y % 7;
      return fx === 0 || fx === 6 || fy === 0 || fy === 6 || (fx >= 2 && fx <= 4 && fy >= 2 && fy <= 4);
    }
    return ((x * 13 + y * 7 + x * y) % 11) < 5;
  });
  return (
    <svg viewBox="0 0 21 21" role="img" aria-label="Customer QR code preview" className="block w-44 h-44 bg-white p-2">
      {modules.map((active, index) => active && (
        <rect key={index} x={index % 21} y={Math.floor(index / 21)} width="1" height="1" fill="#1a1a2e" />
      ))}
    </svg>
  );
}

function HomeTab({ desktopSearchHost }: { desktopSearchHost: HTMLElement | null }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Customer | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const matches = query.trim().length >= 2 && /juan|0917|10428/i.test(query);

  return (
    <div className={`home-tab flex flex-col gap-5 ${query.trim().length >= 2 || selected ? 'has-profile-activity' : ''}`}>
      <div className="home-lookup flex flex-col gap-5">
      <div className="home-search-intro text-center pt-2">
        <h2 className="text-xl font-bold text-foreground">Find Your Profile</h2>
        <p className="text-sm text-muted-foreground mt-1">Search by full name or phone number</p>
      </div>

      <ProfileSearchField
        id="customer-profile-search-mobile-preview"
        value={query}
        onChange={value => { setQuery(value); setSelected(null); }}
        className="mobile-home-search"
      />
      {desktopSearchHost && createPortal(
        <ProfileSearchField
          id="customer-profile-search-desktop-preview"
          value={query}
          onChange={value => { setQuery(value); setSelected(null); }}
          className="desktop-profile-search"
        />,
        desktopSearchHost,
      )}

      {!selected && matches && (
        <div className="space-y-2">
          <button
            onClick={() => {
              setSelected({
                ...sampleCustomer,
                full_name: maskCustomerName(sampleCustomer.full_name),
                phone: '',
              });
              setQuery('');
            }}
            className="w-full neumorphic px-5 py-4 text-left flex flex-col gap-0.5 hover:scale-[1.01] transition-transform active:scale-[0.99]"
          >
            <span className="font-bold text-foreground">{maskCustomerName(sampleCustomer.full_name)}</span>
            <span className="text-sm text-muted-foreground">{sampleCustomer.station_name}</span>
          </button>
        </div>
      )}
      {query.length >= 2 && !matches && !selected && (
        <p className="text-center text-muted-foreground text-sm py-4">No customers found</p>
      )}

      {selected && (
        <div className="neumorphic p-6 flex flex-col items-center gap-5">
          <img src="/__mockup/images/customer-logo.png" alt="R1 Loyalty" className="w-16 h-16 object-contain drop-shadow-md" />
          <p className="text-xl font-bold text-foreground text-center">{selected.full_name}</p>
          <p className="text-sm font-semibold text-muted-foreground text-center tracking-wide">📍 {selected.station_name}</p>
          <div className="neumorphic-inset p-4 rounded-2xl"><QRVisual /></div>
          <div className="neumorphic-inset w-full px-5 py-3 flex items-center justify-between rounded-2xl">
            <span className="text-sm font-semibold text-muted-foreground">Loyalty Points</span>
            <span className="text-2xl font-bold text-primary">{selected.points.toFixed(3)}</span>
          </div>
          <button className="w-full h-12 rounded-full bg-primary text-white font-bold text-base primary-glow flex items-center justify-center gap-2 hover:bg-red-500 transition-colors">
            ⬇ Download as Image
          </button>
          <button onClick={() => { setSelected(null); setQuery(''); }} className="text-sm text-muted-foreground underline">Search again</button>
        </div>
      )}
      </div>

      <section className="flex flex-col gap-3" aria-labelledby="customer-posts-heading">
        <div className="neumorphic rounded-3xl p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 id="customer-posts-heading" className="font-bold text-foreground text-base">R1 Posts &amp; Reminders</h3>
            <p className="text-xs text-muted-foreground mt-1">Updates from R1 Fuel &amp; Oil</p>
          </div>
          <button
            type="button"
            onClick={() => { setRefreshing(true); window.setTimeout(() => setRefreshing(false), 450); }}
            disabled={refreshing}
            aria-label="Refresh posts"
            className="neumorphic w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-muted-foreground hover:text-primary disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
        <article className="neumorphic rounded-3xl p-4 flex flex-col gap-3">
          <header className="flex items-center gap-3">
            <div className="w-10 h-10 shrink-0 rounded-full neumorphic-inset flex items-center justify-center text-primary font-black text-sm">R1</div>
            <div className="min-w-0 flex-1">
              <p className="font-bold text-sm text-foreground">R1 Fuel &amp; Oil</p>
              <p className="text-[11px] text-muted-foreground">Latest update</p>
            </div>
            <span className="shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold bg-primary/10 text-primary">Post</span>
          </header>
          <p className="text-sm text-foreground whitespace-pre-wrap break-words leading-relaxed">
            Welcome to R1 Loyalty! Keep earning points every time you fuel up at any R1 station.
          </p>
          <div className="flex items-center gap-2 border-t border-border/40 pt-3 text-xs text-muted-foreground">
            <span>♡ &nbsp; 12</span><span>◯ &nbsp; 3</span><span className="ml-auto">Share</span>
          </div>
        </article>
      </section>
    </div>
  );
}

function RewardsTab() {
  return (
    <div className="flex flex-col gap-5 pb-2">
      <div className="text-center pt-2">
        <div className="flex items-center justify-center gap-2 mb-1">
          <img src="/__mockup/images/customer-logo.png" alt="R1" className="w-7 h-7 rounded-full object-cover ring-2 ring-primary/20" />
          <h2 className="text-xl font-bold text-foreground">R1 Loyalty Rewards</h2>
        </div>
        <p className="text-sm text-muted-foreground">No rewards yet — check back soon</p>
      </div>
      <div className="neumorphic py-14 flex flex-col items-center gap-3 text-muted-foreground">
        <span className="text-5xl">🎁</span>
        <p className="font-bold text-base text-foreground">No rewards available yet</p>
        <p className="text-sm">Check back soon!</p>
      </div>
    </div>
  );
}

function MechanicsTab() {
  const fuelInfo = [
    { label: 'Unleaded', icon: Fuel, color: 'bg-blue-50 text-blue-700', iconColor: 'bg-blue-500/10 text-blue-600', rate: 1 },
    { label: 'Diesel', icon: Truck, color: 'bg-amber-50 text-amber-700', iconColor: 'bg-amber-500/10 text-amber-600', rate: 1 },
    { label: 'Premium', icon: Sparkles, color: 'bg-purple-50 text-purple-700', iconColor: 'bg-purple-500/10 text-purple-600', rate: 2 },
  ];
  return (
    <div className="flex flex-col gap-5">
      <div className="text-center pt-2">
        <h2 className="text-xl font-bold text-foreground">How It Works</h2>
        <p className="text-sm text-muted-foreground mt-1">Earn and redeem points at any R1 Fuel station</p>
      </div>
      <div className="neumorphic p-5 space-y-4">
        <h3 className="font-bold text-foreground flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-amber-500/10 text-amber-600 ring-1 ring-amber-500/15"><Zap className="h-5 w-5" /></span>
          <span>Earning Points</span>
        </h3>
        <p className="text-sm text-muted-foreground leading-relaxed">Every litre of fuel you purchase earns you loyalty points. The number of points depends on the fuel type:</p>
        <div className="space-y-2">
          {fuelInfo.map(({ label, icon: FuelIcon, color, iconColor, rate }) => (
            <div key={label} className="neumorphic-inset px-4 py-3 flex items-center justify-between">
              <span className="font-semibold text-foreground flex items-center gap-3">
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${iconColor}`}><FuelIcon className="h-4 w-4" /></span>{label}
              </span>
              <span className={`font-bold text-lg px-3 py-0.5 rounded-full ${color}`}>×{rate}<span className="text-xs font-normal ml-1">per litre</span></span>
            </div>
          ))}
        </div>
        <div className="neumorphic-inset px-4 py-3 rounded-2xl text-sm text-muted-foreground"><strong className="text-foreground">Example:</strong> Buy 10L of Premium fuel → 10 × 2 = <strong className="text-primary">20 points</strong></div>
      </div>
      <div className="neumorphic p-5 space-y-3">
        <h3 className="font-bold text-foreground flex items-center gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/15"><Gift className="h-5 w-5" /></span><span>Redeeming Points</span></h3>
        <p className="text-sm text-muted-foreground leading-relaxed">Once you have enough points, you can redeem them for rewards at any R1 station. Just show your QR code to the station staff.</p>
        <div className="neumorphic-inset px-4 py-3 rounded-2xl text-sm text-muted-foreground"><strong className="text-foreground">How to redeem:</strong><ol className="list-decimal list-inside mt-2 space-y-1"><li>Visit any R1 station</li><li>Show your QR code from the Home tab</li><li>Ask staff to process your redemption</li><li>Enjoy your reward!</li></ol></div>
      </div>
      <div className="neumorphic p-5 space-y-3">
        <h3 className="font-bold text-foreground flex items-center gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-blue-500/10 text-blue-600 ring-1 ring-blue-500/15"><UserPlus className="h-5 w-5" /></span><span>How to Join</span></h3>
        <p className="text-sm text-muted-foreground leading-relaxed">Not yet a member? Register in the <strong>Register</strong> tab or ask any R1 station staff to enrol you. It's free and instant!</p>
      </div>
    </div>
  );
}

function RegisterTab() {
  const [form, setForm] = useState({ fullName: '', phone: '', stationId: '' });
  const [registered, setRegistered] = useState(false);
  return (
    <div className="flex flex-col gap-5">
      <div className="text-center pt-2">
        <h2 className="text-xl font-bold text-foreground">Register</h2>
        <p className="text-sm text-muted-foreground mt-1">Join the R1 Loyalty Program — it's free!</p>
      </div>
      {registered ? (
        <div className="neumorphic p-6 text-center">
          <div className="text-4xl mb-2">🎉</div>
          <h2 className="text-xl font-bold text-foreground">Welcome, {form.fullName}!</h2>
          <p className="text-sm text-muted-foreground mt-1">You're now a member of the R1 Loyalty Program</p>
        </div>
      ) : (
        <form onSubmit={event => { event.preventDefault(); setRegistered(true); }} className="neumorphic p-6 space-y-4">
          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-foreground block">Full Name</label>
            <input required value={form.fullName} onChange={event => setForm(value => ({ ...value, fullName: event.target.value }))} placeholder="Juan Dela Cruz" className="w-full h-13 rounded-2xl neumorphic-inset border-none bg-background px-5 text-base placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-primary" />
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-foreground block">PH Mobile Number</label>
            <input required type="tel" value={form.phone} onChange={event => setForm(value => ({ ...value, phone: event.target.value }))} placeholder="09171234567" className="w-full h-13 rounded-2xl neumorphic-inset border-none bg-background px-5 text-base placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-primary" />
            <p className="text-xs text-muted-foreground px-1">Format: 09XXXXXXXXX</p>
          </div>
          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-foreground block">Nearest R1 Station</label>
            <select required value={form.stationId} onChange={event => setForm(value => ({ ...value, stationId: event.target.value }))} className="w-full h-13 rounded-2xl neumorphic-inset border-none bg-background px-5 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-primary">
              <option value="">Select your nearest station…</option>
              <option value="1">R1 Fuel Station · Quezon City</option>
              <option value="2">R1 Fuel Station · Marikina</option>
            </select>
          </div>
          <button type="submit" className="w-full h-14 rounded-full bg-primary text-white font-bold text-base primary-glow flex items-center justify-center gap-2 hover:bg-red-500 transition-colors mt-2">📝 Register Now</button>
        </form>
      )}
    </div>
  );
}

function LegalFooter() {
  return (
    <footer className="mt-8 border-t border-border/50 px-2 py-5">
      <nav aria-label="Privacy, cookie, FAQ, and terms links" className="flex flex-wrap justify-center gap-x-5 gap-y-2">
        {['Privacy', 'Cookies', 'FAQ', 'Terms'].map(link => <a key={link} href="#" onClick={event => event.preventDefault()} className="text-xs font-semibold text-muted-foreground underline-offset-4 hover:text-primary hover:underline">{link}</a>)}
      </nav>
      <p className="mt-3 text-center text-[10px] text-muted-foreground/70">R1 Loyalty</p>
    </footer>
  );
}

export function Updated() {
  const [tab, setTab] = useState<TabId>('home');
  const [refreshSpinning, setRefreshSpinning] = useState(false);
  const [desktopSearchHost, setDesktopSearchHost] = useState<HTMLElement | null>(null);
  const captureDesktopSearchHost = useCallback((node: HTMLElement | null) => setDesktopSearchHost(node), []);

  function handleRefresh() {
    setRefreshSpinning(true);
    window.setTimeout(() => setRefreshSpinning(false), 450);
  }

  function selectTab(nextTab: TabId) {
    setTab(nextTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="customer-shell min-h-[100dvh] flex flex-col bg-background relative">
      <aside className="desktop-rail" aria-label="Customer portal navigation">
        <div className="flex items-center gap-3 px-3 mb-10">
          <img src="/__mockup/images/customer-logo.png" alt="R1 Loyalty" className="h-11 w-11 object-contain" />
          <div>
            <p className="brand-wordmark text-lg font-extrabold text-foreground">R1 Loyalty</p>
            <p className="text-xs text-muted-foreground">Customer Portal</p>
          </div>
        </div>
        <p className="px-4 pb-3 text-[10px] font-bold uppercase tracking-[.2em] text-muted-foreground">Explore</p>
        <nav className="flex flex-col gap-2">
          {TABS.map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => selectTab(item.id)}
              aria-current={tab === item.id ? 'page' : undefined}
              className="desktop-nav-button flex items-center text-sm font-semibold text-muted-foreground"
            >
              <item.icon className="h-5 w-5" aria-hidden="true" />
              {item.label}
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
          <img src="/__mockup/images/customer-logo.png" alt="R1 Loyalty" className="w-9 h-9 object-contain shrink-0 drop-shadow-md" />
          <div className="flex-1">
            <h1 className="text-base font-bold text-foreground leading-tight">R1 Loyalty</h1>
            <p className="text-xs text-muted-foreground leading-tight">Customer Portal</p>
          </div>
          <button onClick={handleRefresh} aria-label="Refresh app" className="w-9 h-9 flex items-center justify-center bg-background rounded-xl shadow-neumorphic text-muted-foreground hover:text-primary transition-colors shrink-0">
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
            <button type="button" onClick={handleRefresh} aria-label="Refresh app" className="neumorphic flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:text-primary">
              <RefreshCw className={`h-4 w-4 ${refreshSpinning ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </header>

        <nav className="tablet-nav neumorphic hidden" aria-label="Customer portal navigation">
          {TABS.map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => selectTab(item.id)}
              aria-current={tab === item.id ? 'page' : undefined}
              className={`desktop-nav-button flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-semibold ${tab === item.id ? 'text-primary' : 'text-muted-foreground'}`}
            >
              <item.icon className="h-4 w-4" aria-hidden="true" />
              {item.label}
            </button>
          ))}
        </nav>

        <main className="flex-1 overflow-y-auto px-4 py-4 pb-24 desktop-content-wrap">
          <div className="desktop-workspace">
            {tab === 'home' && <HomeTab desktopSearchHost={desktopSearchHost} />}
            {tab === 'rewards' && <RewardsTab />}
            {tab === 'mechanics' && <MechanicsTab />}
            {tab === 'register' && <RegisterTab />}
            <LegalFooter />
          </div>
        </main>

        <nav className="mobile-bottom-nav fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md neumorphic rounded-none rounded-t-3xl px-2 py-2 flex z-10">
          {TABS.map(item => (
            <button
              key={item.id}
              onClick={() => selectTab(item.id)}
              aria-current={tab === item.id ? 'page' : undefined}
              className={`flex-1 flex flex-col items-center gap-0.5 py-2 rounded-2xl transition-all ${tab === item.id ? 'neumorphic-inset text-primary' : 'text-muted-foreground'}`}
            >
              <item.icon className="w-5 h-5" strokeWidth={2} />
              <span className="text-[11px] font-semibold">{item.label}</span>
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}
