//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Fragment, useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import {
  LayoutDashboard, Store, Users, BarChart3, Bell, Settings, Zap, Gift, ReceiptText, ClipboardCheck,
  Smartphone, UserCog, Gauge, LogOut, RefreshCw, ChevronDown, ChevronRight, Menu, Newspaper,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { LegalFooter } from "@/components/LegalFooter";
import { ADMIN_NOTIFICATION_COUNT_EVENT } from "@/lib/notifications";

const SIDEBAR_KEY = "r1-sidebar-expanded";

interface LayoutProps {
  children: React.ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const [location] = useLocation();
  const { isMaster, permissions, logout, fullName } = useAuth();
  const [refreshSpinning, setRefreshSpinning] = useState(false);
  const [accountSheetOpen, setAccountSheetOpen] = useState(false);
  const [notificationUnreadCount, setNotificationUnreadCount] = useState(0);
  const [accountGroupOpen, setAccountGroupOpen] = useState(false);

  // ── Sidebar expand/collapse — persisted to localStorage ───────────────────
  const [sidebarExpanded, setSidebarExpanded] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem(SIDEBAR_KEY);
      return v === null ? true : v === "true";
    } catch { return true; }
  });

  function toggleSidebar() {
    setSidebarExpanded(prev => {
      const next = !prev;
      try { localStorage.setItem(SIDEBAR_KEY, String(next)); } catch {}
      return next;
    });
  }

  function handleRefresh() {
    setRefreshSpinning(true);
    setTimeout(() => window.location.reload(), 300);
  }

  // ── Nav definitions ────────────────────────────────────────────────────────
  const mainNavItems = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/stations",  label: "Stations",  icon: Store },
    { href: "/customers", label: "Customers", icon: Users },
    { href: "/transactions", label: "Transactions", icon: ReceiptText },
    { href: "/approvals", label: "Approvals", icon: ClipboardCheck },
    { href: "/analytics", label: "Analytics", icon: BarChart3 },
    { href: "/notifications", label: "Notifications", icon: Bell },
  ];

  const accountItems = [
    { href: "/posts",        label: "Posts",        icon: Newspaper },
    { href: "/rewards",      label: "Rewards",      icon: Gift,       permission: "manageRewards" },
    { href: "/devices",      label: "Devices",      icon: Smartphone },
    { href: "/fuel-level",   label: "Fuel Level",   icon: Gauge },
    { href: "/point-rates",  label: "Points Rate",  icon: Zap,        permission: "adjustPointRates" },
    { href: "/settings",     label: "Settings",     icon: Settings },
    { href: "/subaccounts",  label: "Sub-Accounts", icon: UserCog,    masterOnly: true },
  ];

  const filterItem = (item: { href: string; permission?: string; masterOnly?: boolean }) => {
    if (item.masterOnly) return isMaster;
    if (item.permission) return isMaster || !!(permissions as Record<string, unknown>)[item.permission];
    return true;
  };

  const visibleMainItems    = mainNavItems.filter(filterItem);
  const visibleAccountItems = accountItems.filter(filterItem);
  const visibleMobileAccountItems = visibleAccountItems;

  const isOnAccountPage = visibleMobileAccountItems.some(
    item => location === item.href || location.startsWith(`${item.href}/`),
  );

  useEffect(() => {
    if (isOnAccountPage) setAccountGroupOpen(true);
  }, [isOnAccountPage]);

  useEffect(() => {
    setAccountSheetOpen(false);
  }, [location]);

  useEffect(() => {
    const handleNotificationCount = (event: Event) => {
      const count = (event as CustomEvent<number>).detail;
      setNotificationUnreadCount(typeof count === "number" ? Math.max(0, count) : 0);
    };
    window.addEventListener(ADMIN_NOTIFICATION_COUNT_EVENT, handleNotificationCount);
    return () => window.removeEventListener(ADMIN_NOTIFICATION_COUNT_EVENT, handleNotificationCount);
  }, []);

  // ── Reusable nav item for collapsed-mode tooltip ───────────────────────────
  const NavItem = ({
    href,
    label,
    icon: Icon,
    isActive,
    badge = 0,
    isAccountChild = false,
  }: {
    href: string;
    label: string;
    icon: React.ElementType;
    isActive: boolean;
    badge?: number;
    isAccountChild?: boolean;
  }) => (
    <Link href={href}>
      <div
        className={`group relative flex items-center rounded-xl cursor-pointer transition-all duration-150 text-sm font-medium
          ${sidebarExpanded
            ? `gap-3 px-3 py-2.5 ${isAccountChild ? "" : ""}`
            : "justify-center py-2.5"
          }
          ${isActive
            ? "bg-primary text-white shadow-sm"
            : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
          }`}
      >
        {/* Active left-accent bar */}
        {isActive && sidebarExpanded && (
          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 rounded-r-full bg-white/50" />
        )}

        <Icon className="w-4 h-4 shrink-0" />

        {/* Label — visible when expanded */}
        <span
          className={`whitespace-nowrap transition-all duration-200 ${
            sidebarExpanded ? "opacity-100" : "opacity-0 w-0 overflow-hidden absolute"
          }`}
        >
          {label}
        </span>
        {badge > 0 && (
          <span
            className={`flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-black text-primary-foreground ${
              sidebarExpanded ? "ml-auto" : "absolute right-1 top-1"
            }`}
          >
            {badge > 9 ? "9+" : badge}
          </span>
        )}

        {/* Floating tooltip — visible when collapsed */}
        {!sidebarExpanded && (
          <span className="
            pointer-events-none absolute left-full ml-3 px-2.5 py-1.5
            bg-gray-900 text-white text-xs font-semibold rounded-lg
            opacity-0 group-hover:opacity-100
            translate-x-1 group-hover:translate-x-0
            transition-all duration-150 whitespace-nowrap z-[100]
            shadow-lg
          ">
            {label}
            <span className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-gray-900" />
          </span>
        )}
      </div>
    </Link>
  );

  return (
    <div className="min-h-screen bg-background flex flex-col md:flex-row">

      {/* ══════════════════════════════════════════════════════════════════════
          MOBILE — fixed top bar (unchanged)
          ══════════════════════════════════════════════════════════════════ */}
      <header className="r1-mobile-header md:hidden fixed top-0 left-0 right-0 z-40 h-14 bg-card border-b border-border/50 shadow-sm flex items-center px-4 gap-3">
        <img src="/admin/r1-mobile-header-logo.png" alt="R1 Loyalty" className="w-10 h-10 object-contain" />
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
          DESKTOP — Gmail-style collapsible sidebar
          ══════════════════════════════════════════════════════════════════ */}
      <aside
        className={`
          hidden md:flex flex-col z-20
          r1-sidebar bg-card border-r border-border/40
          h-screen sticky top-0
          transition-[width] duration-300 ease-in-out
          overflow-hidden
          ${sidebarExpanded ? "w-64" : "w-[68px]"}
        `}
      >
        {/* ── Header ───────────────────────────────────────────────────────── */}
        <div className="h-[68px] shrink-0 border-b border-border/40 flex items-center px-3 gap-2">
          {/* Hamburger / toggle — always visible, leftmost */}
          <button
            onClick={toggleSidebar}
            aria-label={sidebarExpanded ? "Collapse sidebar" : "Expand sidebar"}
            className="w-9 h-9 shrink-0 flex items-center justify-center rounded-xl text-muted-foreground hover:bg-secondary/60 hover:text-foreground transition-all"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Logo + title — fade out when collapsed */}
          <div
            className={`flex items-center gap-2.5 overflow-hidden transition-all duration-300 ${
              sidebarExpanded ? "opacity-100 max-w-full" : "opacity-0 max-w-0"
            }`}
          >
            <img src="/admin/r1-mobile-header-logo.png" alt="R1 Loyalty" className="w-8 h-8 object-contain shrink-0" />
            <div className="min-w-0">
              <h1 className="text-sm font-bold text-foreground whitespace-nowrap leading-tight">R1 Loyalty</h1>
              <p className="text-[10px] text-muted-foreground whitespace-nowrap">{fullName}</p>
            </div>
          </div>

          {/* Logo icon only — visible when collapsed, click to expand */}
          <button
            onClick={toggleSidebar}
            aria-label="Expand sidebar"
            className={`absolute left-1/2 -translate-x-1/2 transition-all duration-300 rounded-xl p-0.5 hover:bg-secondary/60 ${
              sidebarExpanded ? "opacity-0 pointer-events-none" : "opacity-100"
            }`}
          >
            <img src="/admin/r1-mobile-header-logo.png" alt="R1 Loyalty" className="w-8 h-8 object-contain" />
          </button>
        </div>

        {/* ── Nav ─────────────────────────────────────────────────────────── */}
        <nav className="flex-1 py-3 overflow-y-auto overflow-x-hidden">

          {/* Section label — Main */}
          <div className={`overflow-hidden transition-all duration-200 ${sidebarExpanded ? "max-h-8 opacity-100" : "max-h-0 opacity-0"}`}>
            <p className="px-6 pb-1 pt-1 text-[10px] font-bold text-muted-foreground/60 uppercase tracking-widest">
              Main
            </p>
          </div>
          {!sidebarExpanded && <div className="h-2" />}

          {/* Main nav items */}
          <div className={`space-y-0.5 ${sidebarExpanded ? "px-3" : "px-2"}`}>
            {visibleMainItems.map((item) => {
              const isActive = location === item.href || location.startsWith(`${item.href}/`);
              return (
                <NavItem
                  key={item.href}
                  href={item.href}
                  label={item.label}
                  icon={item.icon}
                  isActive={isActive}
                  badge={item.href === "/notifications" ? notificationUnreadCount : 0}
                />
              );
            })}
          </div>

          {/* Section label — Account */}
          {visibleAccountItems.length > 0 && (
            <div className="mt-3">
              <div className={`overflow-hidden transition-all duration-200 ${sidebarExpanded ? "max-h-8 opacity-100" : "max-h-0 opacity-0"}`}>
                <p className="px-6 pb-1 text-[10px] font-bold text-muted-foreground/60 uppercase tracking-widest">
                  Account
                </p>
              </div>
              {!sidebarExpanded && (
                <div className="mx-2 mb-2 mt-1 border-t border-border/30" />
              )}

              <div className={`space-y-0.5 ${sidebarExpanded ? "px-3" : "px-2"}`}>
                {/* Account group toggle button */}
                <div className="group relative">
                  <button
                    onClick={() => setAccountGroupOpen(o => !o)}
                    className={`w-full flex items-center rounded-xl transition-all duration-150 text-sm font-medium
                      ${sidebarExpanded ? "gap-3 px-3 py-2.5" : "justify-center py-2.5"}
                      ${isOnAccountPage
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                      }`}
                  >
                    <UserCog className="w-4 h-4 shrink-0" />
                    <span className={`whitespace-nowrap flex-1 text-left transition-all duration-200 ${sidebarExpanded ? "opacity-100" : "opacity-0 w-0 overflow-hidden absolute"}`}>
                      Account
                    </span>
                    {sidebarExpanded && (
                      accountGroupOpen
                        ? <ChevronDown  className="w-3.5 h-3.5 shrink-0" />
                        : <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                    )}

                    {/* Tooltip when collapsed */}
                    {!sidebarExpanded && (
                      <span className="
                        pointer-events-none absolute left-full ml-3 px-2.5 py-1.5
                        bg-gray-900 text-white text-xs font-semibold rounded-lg
                        opacity-0 group-hover:opacity-100
                        translate-x-1 group-hover:translate-x-0
                        transition-all duration-150 whitespace-nowrap z-[100]
                        shadow-lg
                      ">
                        Account
                        <span className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-gray-900" />
                      </span>
                    )}
                  </button>
                </div>

                {/* Account sub-items */}
                {accountGroupOpen && (
                  <div className={`mt-0.5 space-y-0.5 ${sidebarExpanded ? "ml-3 pl-4 border-l border-border/40" : ""}`}>
                    {visibleAccountItems.map((item) => {
                      const isActive = location === item.href || location.startsWith(`${item.href}/`);
                      return (
                        <div key={item.href}>
                          <NavItem
                            href={item.href}
                            label={item.label}
                            icon={item.icon}
                            isActive={isActive}
                            isAccountChild
                          />
                          {item.href === "/settings" && (
                            <div className="group relative">
                              <button
                                data-testid="button-logout-desktop"
                                aria-label="Log Out"
                                onClick={logout}
                                className={`flex items-center rounded-xl w-full text-sm font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-all duration-150 ${
                                  sidebarExpanded ? "gap-3 px-3 py-2.5" : "justify-center py-2.5"
                                }`}
                              >
                                <LogOut className="w-4 h-4 shrink-0" />
                                <span className={`whitespace-nowrap transition-all duration-200 ${sidebarExpanded ? "opacity-100" : "opacity-0 w-0 overflow-hidden absolute"}`}>
                                  Log Out
                                </span>
                                {!sidebarExpanded && (
                                  <span className="pointer-events-none absolute left-full ml-3 px-2.5 py-1.5 bg-gray-900 text-white text-xs font-semibold rounded-lg opacity-0 group-hover:opacity-100 translate-x-1 group-hover:translate-x-0 transition-all duration-150 whitespace-nowrap z-[100] shadow-lg">
                                    Log Out
                                    <span className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-gray-900" />
                                  </span>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </nav>

        {/* ── Footer ──────────────────────────────────────────────────────── */}
        <div className={`border-t border-border/30 py-3 ${sidebarExpanded ? "px-3" : "px-2"}`}>
          <div className="group relative">
            <button
              onClick={handleRefresh}
              className={`flex items-center rounded-xl w-full text-sm font-medium text-muted-foreground hover:bg-secondary/60 hover:text-foreground transition-all duration-150
                ${sidebarExpanded ? "gap-3 px-3 py-2.5" : "justify-center py-2.5"}`}
            >
              <RefreshCw className={`w-4 h-4 shrink-0 ${refreshSpinning ? "animate-spin" : ""}`} />
              <span className={`whitespace-nowrap transition-all duration-200 ${sidebarExpanded ? "opacity-100" : "opacity-0 w-0 overflow-hidden absolute"}`}>
                Refresh
              </span>
              {!sidebarExpanded && (
                <span className="
                  pointer-events-none absolute left-full ml-3 px-2.5 py-1.5
                  bg-gray-900 text-white text-xs font-semibold rounded-lg
                  opacity-0 group-hover:opacity-100
                  translate-x-1 group-hover:translate-x-0
                  transition-all duration-150 whitespace-nowrap z-[100]
                  shadow-lg
                ">
                  Refresh
                  <span className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-gray-900" />
                </span>
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* ══════════════════════════════════════════════════════════════════════
          Main content
          ══════════════════════════════════════════════════════════════════ */}
      <main className="r1-main flex-1 min-w-0 p-5 md:p-8 xl:p-9 max-w-[1560px] mx-auto w-full pt-[74px] md:pt-8 pb-28 md:pb-8">
        {children}
        <LegalFooter />
      </main>

      {/* ══════════════════════════════════════════════════════════════════════
          MOBILE — fixed bottom nav (unchanged)
          ══════════════════════════════════════════════════════════════════ */}
      <nav className="r1-bottom-nav md:hidden fixed bottom-0 left-0 right-0 z-40 bg-card border-t border-border/50 shadow-sm">
        <div className="flex items-stretch h-16">
          {(
            [
              { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, isAccount: false },
              { href: "/stations",  label: "Stations",  icon: Store,           isAccount: false },
              { href: "/customers", label: "Customers", icon: Users,           isAccount: false },
              { href: "/analytics", label: "Analytics", icon: BarChart3,       isAccount: false },
              ...(isMaster
                ? [{ href: "__notifications__", label: "Notifications", icon: Bell, isAccount: false }]
                : []),
              { href: "__account__", label: "Account",  icon: UserCog,         isAccount: true  },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const isNotification = item.href === "__notifications__";
            const isActive = item.isAccount
              ? (accountSheetOpen || isOnAccountPage)
              : isNotification
                ? location === "/notifications"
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
            ) : isNotification ? (
              <Link
                key="notifications-tab"
                href="/notifications"
                aria-label={notificationUnreadCount > 0 ? `Notifications, ${notificationUnreadCount} unread` : "Notifications"}
                className="flex-1"
              >
                <div className="flex h-full flex-col items-center justify-center gap-0.5 relative">
                  {isActive && (
                    <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 bg-primary rounded-b-full" />
                  )}
                  <Icon className={`w-5 h-5 ${notificationUnreadCount > 0 || isActive ? "text-primary" : "text-muted-foreground"}`} />
                  {notificationUnreadCount > 0 && (
                    <span className="absolute top-1.5 left-1/2 translate-x-2 min-w-4 h-4 px-1 rounded-full bg-primary text-primary-foreground text-[9px] font-black flex items-center justify-center">
                      {notificationUnreadCount > 9 ? "9+" : notificationUnreadCount}
                    </span>
                  )}
                  <span className={`text-[9px] font-semibold ${notificationUnreadCount > 0 || isActive ? "text-primary" : "text-muted-foreground"}`}>
                    Notifications
                  </span>
                </div>
              </Link>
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
          MOBILE — Account bottom sheet (unchanged)
          ══════════════════════════════════════════════════════════════════ */}
      {accountSheetOpen && (
        <div
          className="md:hidden fixed inset-0 z-50"
          onClick={() => setAccountSheetOpen(false)}
        >
          <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" />
          <div
            className="absolute bottom-0 left-0 right-0 bg-card rounded-t-3xl shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex justify-center pt-3 pb-1">
              <div className="w-10 h-1 rounded-full bg-border/60" />
            </div>
            <div className="px-4 pt-2 pb-8">
              <p className="text-xs font-bold text-muted-foreground/60 uppercase tracking-widest px-2 pb-3">
                Account
              </p>
              <div className="grid grid-cols-3 gap-3">
                {visibleMobileAccountItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = location === item.href || location.startsWith(`${item.href}/`);
                  return (
                    <Fragment key={item.href}>
                      <Link href={item.href}>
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
                      {item.href === "/settings" && (
                        <button
                          data-testid="button-logout-mobile"
                          className="col-span-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-destructive/10 py-3 font-semibold text-destructive hover:bg-destructive/20 transition-all"
                          onClick={() => { setAccountSheetOpen(false); logout(); }}
                        >
                          <LogOut className="w-4 h-4" />
                          Log Out
                        </button>
                      )}
                    </Fragment>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
