import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { RefreshCw } from 'lucide-react';
import { getStationSession } from '@/lib/session';

export function Layout({ children }: { children: React.ReactNode }) {
  const [location, setLocation] = useLocation();
  const [spinning, setSpinning] = useState(false);

  useEffect(() => {
    const session = getStationSession();
    if (!session && location !== '/login') {
      setLocation('/login');
    } else if (session && location === '/login') {
      setLocation('/dashboard');
    }
  }, [location, setLocation]);

  function handleRefresh() {
    setSpinning(true);
    setTimeout(() => window.location.reload(), 300);
  }

  return (
    <div className="min-h-[100dvh] w-full bg-background text-foreground pb-safe">
      {children}
      <button
        onClick={handleRefresh}
        aria-label="Refresh app"
        className="fixed bottom-24 right-4 z-50 w-10 h-10 flex items-center justify-center bg-card rounded-2xl shadow-neumorphic text-muted-foreground hover:text-primary transition-colors"
      >
        <RefreshCw className={`w-4 h-4 ${spinning ? 'animate-spin' : ''}`} />
      </button>
    </div>
  );
}
