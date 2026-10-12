import { useEffect, useState } from 'react';

export function LoadingSkeleton({ label }: { label: string }) {
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    const timeout = window.setTimeout(() => setTimedOut(true), 15_000);
    return () => window.clearTimeout(timeout);
  }, []);

  if (timedOut) {
    return (
      <div className="neumorphic rounded-2xl p-5 text-center" role="alert">
        <p className="font-semibold text-foreground">{label} are taking longer than expected to load.</p>
        <p className="mt-1 text-sm text-muted-foreground">Check your connection, then retry.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-3 rounded-full bg-primary px-5 py-2 text-sm font-bold text-white"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3 py-4" role="status" aria-label={`Loading ${label}`}>
      <div className="h-5 w-2/3 animate-pulse rounded-full bg-primary/10" />
      <div className="h-24 animate-pulse rounded-2xl bg-primary/10" />
      <div className="h-24 animate-pulse rounded-2xl bg-primary/10" />
    </div>
  );
}
