import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { LayoutDashboard, Store, Users, BarChart3, Settings, Zap, Gift, Smartphone, UserCog, Gauge, Menu, X, LogOut, RefreshCw } from "lucide-react";
import { useAuth } from "@/lib/auth";

interface LayoutProps {
  children: React.ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const [location] = useLocation();
  const { isMaster, permissions, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileMenuHidden, setMobileMenuHidden] = useState(false);
  const [refreshSpinning, setRefreshSpinning] = useState(false);
  const lastScrollY = useRef(0);

  function handleRefresh() {
    setRefreshSpinning(true);
    setTimeout(() => window.location.reload(), 300);
  }

  const navItems = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/stations", label: "Stations", icon: Store },
    { href: "/customers", label: "Customers", icon: Users },
    { href: "/analytics", label: "Analytics", icon: BarChart3 },
    { href: "/point-rates", label: "Point Rates", icon: Zap, permission: "adjustPointRates" },
    { href: "/rewards", label: "Rewards", icon: Gift, permission: "manageRewards" },
    { href: "/fuel-level", label: "Fuel Level", icon: Gauge },
    { href: "/devices", label: "Devices", icon: Smartphone },
    { href: "/subaccounts", label: "Sub-Accounts", icon: UserCog, masterOnly: true },
    { href: "/settings", label: "Settings", icon: Settings, masterOnly: true },
  ];

  const visibleNavItems = navItems.filter((item) => {
    if (item.masterOnly) return isMaster;
    if (item.permission) return isMaster || !!permissions[item.permission];
    return true;
  });

  useEffect(() => {
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      const scrollDelta = currentScrollY - lastScrollY.current;

      if (mobileMenuOpen) {
        setMobileMenuHidden(true);
      } else if (Math.abs(scrollDelta) >= 4) {
        setMobileMenuHidden(scrollDelta > 0 && currentScrollY > 16);
      }

      lastScrollY.current = currentScrollY;
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [mobileMenuOpen]);

  return (
    <div className="min-h-screen bg-background flex flex-col md:flex-row">
      {/* ── Hamburger button – mobile only ───────────────────────── */}
      {!mobileMenuOpen && (
        <button
          className={`md:hidden fixed top-4 left-4 z-50 w-11 h-11 flex items-center justify-center bg-card rounded-2xl shadow-neumorphic transition-transform duration-200 ${
            mobileMenuHidden ? "-translate-y-16" : "translate-y-0"
          }`}
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Open menu"
        >
          <Menu className="w-5 h-5 text-foreground" />
        </button>
      )}

      {/* ── Backdrop – mobile only, closes menu on outside tap ───── */}
      {mobileMenuOpen && (
        <div
          className="md:hidden fixed inset-0 bg-black/30 z-30 backdrop-blur-sm"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={[
          // ── existing desktop classes (unchanged) ──
          "w-full md:w-64 bg-card md:h-screen md:sticky top-0 shadow-neumorphic z-10 flex flex-col",
          // ── added mobile slide-in overlay ──
          "max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-40 max-md:w-72",
          "max-md:transition-transform max-md:duration-300 max-md:ease-in-out",
          mobileMenuOpen ? "max-md:translate-x-0" : "max-md:-translate-x-full",
        ].join(" ")}
      >
        <div className="p-6 flex items-center justify-center border-b border-badge-outline">
          <img src="/admin/r1-logo.png" alt="R1 Loyalty" className="w-12 h-12 object-contain drop-shadow-md" />
          <h1 className="ml-4 text-xl font-bold text-foreground">HQ Admin</h1>
          {/* ── Close button inside sidebar header – mobile only ── */}
          <button
            className="md:hidden ml-auto w-9 h-9 flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-secondary/50 transition-colors"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        
        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = location === item.href || location.startsWith(`${item.href}/`);
            return (
              <Link key={item.href} href={item.href}>
                <div
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-3 px-4 py-2.5 rounded-2xl cursor-pointer transition-all ${
                    isActive 
                      ? "neumorphic-inset text-primary font-semibold" 
                      : "text-muted-foreground hover:bg-secondary/50"
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span className="text-sm">{item.label}</span>
                </div>
              </Link>
            );
          })}
        </nav>

        {/* Logout button — shown for master admin or sub-accounts with canLogout permission */}
        {(!isMaster && permissions.canLogout) && (
          <div className="p-4 border-t border-badge-outline">
            <button
              onClick={() => { setMobileMenuOpen(false); logout(); }}
              className="flex items-center gap-3 px-4 py-2.5 rounded-2xl cursor-pointer transition-all w-full text-muted-foreground hover:bg-secondary/50 hover:text-destructive"
            >
              <LogOut className="w-5 h-5 shrink-0" />
              <span className="text-sm">Log Out</span>
            </button>
          </div>
        )}
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-6 md:p-10 max-w-7xl mx-auto w-full max-md:pt-20">
        {children}
      </main>

      {/* Refresh button — fixed bottom-right */}
      <button
        onClick={handleRefresh}
        aria-label="Refresh app"
        className="fixed bottom-6 right-4 z-50 w-10 h-10 flex items-center justify-center bg-card rounded-2xl shadow-neumorphic text-muted-foreground hover:text-primary transition-colors"
      >
        <RefreshCw className={`w-4 h-4 ${refreshSpinning ? 'animate-spin' : ''}`} />
      </button>
    </div>
  );
}
