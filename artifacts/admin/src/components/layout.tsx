import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import {
  LayoutDashboard, Store, Users, BarChart3, Settings, Zap, Gift,
  Smartphone, UserCog, Gauge, LogOut, RefreshCw, ChevronDown, ChevronRight,
} from "lucide-react";
import { useAuth } from "@/lib/auth";

interface LayoutProps {
  children: React.ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const [location] = useLocation();
  const { isMaster, permissions, logout } = useAuth();
  const [refreshSpinning, setRefreshSpinning] = useState(false);
  const [accountSheetOpen, setAccountSheetOpen] = useState(false);
  const [accountGroupOpen, setAccountGroupOpen] = useState(false);

  function handleRefresh() {
    setRefreshSpinning(true);
    setTimeout(() => window.location.reload(), 300);
  }

  // ── Main nav (bottom bar on mobile, sidebar "Main" section on desktop) ─────
  const mainNavItems = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/stations",  label: "Stations",  icon: Store },
    { href: "/customers", label: "Customers", icon: Users },
    { href: "/analytics", label: "Analytics", icon: BarChart3 },
    { href: "/rewards",   label: "Rewards",   icon: Gift, permission: "manageRewards" },
  ];

  // ── Account sub-items (bottom sheet on mobile, collapsible on desktop) ─────
  const accountItems = [
    { href: "/point-rates",  label: "Points Rate",  icon: Zap,        permission: "adjustPointRates" },
    { href: "/fuel-level",   label: "Fuel Level",   icon: Gauge },
    { href: "/devices",      label: "Devices",      icon: Smartphone },
    { href: "/settings",     label: "Settings",     icon: Settings,   masterOnly: true },
    { href: "/subaccounts",  label: "Sub-Accounts", icon: UserCog,    masterOnly: true },
  ];

  const filterItem = (item: { permission?: string; masterOnly?: boolean }) => {
    if (item.masterOnly) return isMaster;
    if (item.permission) return isMaster || !!(permissions as Record<string, unknown>)[item.permission];
    return true;
  };

  const visibleMainItems  = mainNavItems.filter(filterItem);
  const visibleAccountItems = accountItems.filter(filterItem);

  const isOnAccountPage = visibleAccountItems.some(
    item => location === item.href || location.startsWith(`${item.href}/`),
  );

  // Auto-expand account group when navigated to an account sub-page
  useEffect(() => {
    if (isOnAccountPage) setAccountGroupOpen(true);
  }, [isOnAccountPage]);

  // Close bottom sheet on navigation
  useEffect(() => {
    setAccountSheetOpen(false);
  }, [location]);

  // Only sub-accounts see Log Out — master admin never sees it
  const canLogout = !isMaster;

  return (
    <div className="min-h-screen bg-background flex flex-col md:flex-row">

      {/* ══════════════════════════════════════════════════════════════════════
          MOBILE — fixed top bar
          ══════════════════════════════════════════════════════════════════ */}
      <header className="md:hidden fixed top-0 left-0 right-0 z-40 h-14 bg-card border-b border-border/50 shadow-sm flex items-center px-4 gap-3">
        <img src="/admin/r1-logo.png" alt="R1 Loyalty" className="w-8 h-8 object-contain" />
        <h1 className="text-base font-bold text-foreground flex-1">HQ Admin</h1>
        <button
          onClick={handleRefresh}
          aria-label="Refresh app"
          className="w-9 h-9 flex items-center justify-center rounded-xl text-muted-foreground hover:text-primary transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${refreshSpinning ? "animate-spin" : ""}`} />
        </button>
      </header>

      {/* ══════════════════════════════════════════════════════════════════════
          DESKTOP — sidebar
          ══════════════════════════════════════════════════════════════════ */}
      <aside className="hidden md:flex w-64 bg-white border-r border-border/30 shadow-sm h-screen sticky top-0 flex-col z-10">
        {/* Sidebar header */}
        <div className="px-6 py-5 flex items-center gap-3 border-b border-border/30">
          <img src="/admin/r1-logo.png" alt="R1 Loyalty" className="w-9 h-9 object-contain" />
          <h1 className="text-base font-bold text-foreground">HQ Admin</h1>
        </div>

        {/* Sidebar nav */}
        <nav className="flex-1 px-3 py-4 overflow-y-auto">
          {/* ── Main section ── */}
          <p className="px-3 pb-1.5 pt-1 text-[10px] font-bold text-muted-foreground/60 uppercase tracking-widest">
            Main
          </p>
          <div className="space-y-0.5">
            {visibleMainItems.map((item) => {
              const Icon = item.icon;
              const isActive = location === item.href || location.startsWith(`${item.href}/`);
              return (
                <Link key={item.href} href={item.href}>
                  <div
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer transition-all text-sm font-medium ${
                      isActive
                        ? "bg-primary text-white"
                        : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </div>
                </Link>
              );
            })}
          </div>

          {/* ── Account section ── */}
          {visibleAccountItems.length > 0 && (
            <div className="mt-4">
              <p className="px-3 pb-1.5 text-[10px] font-bold text-muted-foreground/60 uppercase tracking-widest">
                Account
              </p>
              {/* Collapsible toggle */}
              <button
                onClick={() => setAccountGroupOpen(o => !o)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all text-sm font-medium ${
                  isOnAccountPage
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                }`}
              >
                <UserCog className="w-4 h-4 shrink-0" />
                <span className="flex-1 text-left">Account</span>
                {accountGroupOpen
                  ? <ChevronDown  className="w-3.5 h-3.5 shrink-0" />
                  : <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
              </button>
              {accountGroupOpen && (
                <div className="mt-0.5 ml-3 pl-4 border-l border-border/40 space-y-0.5">
                  {visibleAccountItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = location === item.href || location.startsWith(`${item.href}/`);
                    return (
                      <Link key={item.href} href={item.href}>
                        <div
                          className={`flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer transition-all text-sm font-medium ${
                            isActive
                              ? "bg-primary text-white"
                              : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span>{item.label}</span>
                        </div>
                      </Link>
                    );
                  })}
                  {/* Log Out — sub-accounts only, lives inside Account section */}
                  {canLogout && (
                    <button
                      onClick={logout}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-xl w-full text-sm font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-all"
                    >
                      <LogOut className="w-4 h-4 shrink-0" />
                      <span>Log Out</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </nav>

        {/* Sidebar footer: Refresh only */}
        <div className="px-3 py-3 border-t border-border/30">
          <button
            onClick={handleRefresh}
            className="flex items-center gap-3 px-3 py-2.5 rounded-xl w-full text-sm font-medium text-muted-foreground hover:bg-secondary/60 hover:text-foreground transition-all"
          >
            <RefreshCw className={`w-4 h-4 shrink-0 ${refreshSpinning ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </aside>

      {/* ══════════════════════════════════════════════════════════════════════
          Main content
          ══════════════════════════════════════════════════════════════════ */}
      <main className="flex-1 p-6 md:p-10 max-w-7xl mx-auto w-full pt-20 md:pt-10 pb-28 md:pb-10">
        {children}
      </main>

      {/* ══════════════════════════════════════════════════════════════════════
          MOBILE — fixed bottom nav
          ══════════════════════════════════════════════════════════════════ */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-card border-t border-border/50 shadow-[0_-2px_12px_rgba(0,0,0,0.08)]">
        <div className="flex items-stretch h-16">
          {/* Fixed 6 tabs: 5 main + Account */}
          {(
            [
              { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, isAccount: false },
              { href: "/stations",  label: "Stations",  icon: Store,           isAccount: false },
              { href: "/customers", label: "Customers", icon: Users,           isAccount: false },
              { href: "/analytics", label: "Analytics", icon: BarChart3,       isAccount: false },
              { href: "/rewards",   label: "Rewards",   icon: Gift,            isAccount: false },
              { href: "__account__", label: "Account",  icon: UserCog,         isAccount: true  },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const isActive = item.isAccount
              ? (accountSheetOpen || isOnAccountPage)
              : (location === item.href || location.startsWith(`${item.href}/`));

            return item.isAccount ? (
              <button
                key="account-tab"
                onClick={() => setAccountSheetOpen(o => !o)}
                className="flex-1 flex flex-col items-center justify-center gap-0.5 relative"
              >
                {isActive && (
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 bg-primary rounded-b-full" />
                )}
                <Icon className={`w-5 h-5 ${isActive ? "text-primary" : "text-muted-foreground"}`} />
                <span className={`text-[10px] font-semibold ${isActive ? "text-primary" : "text-muted-foreground"}`}>
                  Account
                </span>
              </button>
            ) : (
              <Link key={item.href} href={item.href} className="flex-1">
                <div className="flex flex-col items-center justify-center gap-0.5 h-full relative">
                  {isActive && (
                    <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 bg-primary rounded-b-full" />
                  )}
                  <Icon className={`w-5 h-5 ${isActive ? "text-primary" : "text-muted-foreground"}`} />
                  <span className={`text-[10px] font-semibold ${isActive ? "text-primary" : "text-muted-foreground"}`}>
                    {item.label}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* ══════════════════════════════════════════════════════════════════════
          MOBILE — Account bottom sheet
          ══════════════════════════════════════════════════════════════════ */}
      {accountSheetOpen && (
        <div
          className="md:hidden fixed inset-0 z-50"
          onClick={() => setAccountSheetOpen(false)}
        >
          {/* Backdrop */}
          <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" />

          {/* Sheet */}
          <div
            className="absolute bottom-0 left-0 right-0 bg-card rounded-t-3xl shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            {/* Handle */}
            <div className="flex justify-center pt-3 pb-1">
              <div className="w-10 h-1 rounded-full bg-border/60" />
            </div>

            <div className="px-4 pt-2 pb-8">
              <p className="text-xs font-bold text-muted-foreground/60 uppercase tracking-widest px-2 pb-3">
                Account
              </p>
              <div className="grid grid-cols-3 gap-3">
                {visibleAccountItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = location === item.href || location.startsWith(`${item.href}/`);
                  return (
                    <Link key={item.href} href={item.href}>
                      <div
                        className={`flex flex-col items-center gap-2 p-3 rounded-2xl transition-all ${
                          isActive
                            ? "bg-primary text-white"
                            : "bg-secondary/50 hover:bg-primary/10"
                        }`}
                      >
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                            isActive ? "bg-white/20" : "bg-background/80"
                          }`}
                        >
                          <Icon className={`w-5 h-5 ${isActive ? "text-white" : "text-primary"}`} />
                        </div>
                        <span
                          className={`text-xs font-semibold text-center leading-tight ${
                            isActive ? "text-white" : "text-foreground"
                          }`}
                        >
                          {item.label}
                        </span>
                      </div>
                    </Link>
                  );
                })}

                {/* Log Out */}
                {canLogout && (
                  <button
                    onClick={() => { setAccountSheetOpen(false); logout(); }}
                    className="flex flex-col items-center gap-2 p-3 rounded-2xl bg-destructive/10 hover:bg-destructive/20 transition-all"
                  >
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-background/80">
                      <LogOut className="w-5 h-5 text-destructive" />
                    </div>
                    <span className="text-xs font-semibold text-destructive text-center leading-tight">
                      Log Out
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
