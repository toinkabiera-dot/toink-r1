import { useEffect } from 'react';
import { useLocation } from 'wouter';
import { getStationSession } from '@/lib/session';

export function Layout({ children }: { children: React.ReactNode }) {
  const [location, setLocation] = useLocation();

  useEffect(() => {
    const session = getStationSession();
    if (!session && location !== '/login') {
      setLocation('/login');
    } else if (session && location === '/login') {
      setLocation('/dashboard');
    }
  }, [location, setLocation]);

  return (
    <div className="min-h-[100dvh] w-full bg-background text-foreground pb-safe">
      {children}
    </div>
  );
}
