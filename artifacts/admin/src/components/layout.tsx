import { Link, useLocation } from "wouter";
import { LayoutDashboard, Store, Users, BarChart3, Settings, Zap, Gift, Smartphone, UserCog, Gauge } from "lucide-react";
import { useAuth } from "@/lib/auth";

interface LayoutProps {
  children: React.ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const [location] = useLocation();
  const { isMaster, permissions } = useAuth();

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

  return (
    <div className="min-h-screen bg-background flex flex-col md:flex-row">
      {/* Sidebar */}
      <aside className="w-full md:w-64 bg-card md:h-screen md:sticky top-0 shadow-neumorphic z-10 flex flex-col">
        <div className="p-6 flex items-center justify-center border-b border-badge-outline">
          <img src="/admin/r1-logo.png" alt="R1 Loyalty" className="w-12 h-12 object-contain drop-shadow-md" />
          <h1 className="ml-4 text-xl font-bold text-foreground">HQ Admin</h1>
        </div>
        
        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = location === item.href || location.startsWith(`${item.href}/`);
            return (
              <Link key={item.href} href={item.href}>
                <div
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
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-6 md:p-10 max-w-7xl mx-auto w-full">
        {children}
      </main>
    </div>
  );
}
