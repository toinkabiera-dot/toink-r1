import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

const LOADING_TIMEOUT_MS = 15_000;

export function QueryLoadingTimeoutNotice() {
  const queryClient = useQueryClient();
  const [timedOut, setTimedOut] = useState(false);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const updateOnlineStatus = () => setIsOnline(navigator.onLine);
    window.addEventListener("online", updateOnlineStatus);
    window.addEventListener("offline", updateOnlineStatus);
    const startedAt = new Map<string, number>();
    const checkPendingQueries = () => {
      const now = Date.now();
      const activeHashes = new Set<string>();
      let hasTimedOutQuery = false;

      for (const query of queryClient.getQueryCache().getAll()) {
        if (query.state.fetchStatus !== "fetching" || query.state.dataUpdatedAt > 0) continue;
        activeHashes.add(query.queryHash);
        const started = startedAt.get(query.queryHash) ?? now;
        startedAt.set(query.queryHash, started);
        if (now - started >= LOADING_TIMEOUT_MS) hasTimedOutQuery = true;
      }

      for (const hash of startedAt.keys()) {
        if (!activeHashes.has(hash)) startedAt.delete(hash);
      }
      setTimedOut(hasTimedOutQuery);
    };

    const unsubscribe = queryClient.getQueryCache().subscribe(checkPendingQueries);
    const interval = window.setInterval(checkPendingQueries, 500);
    checkPendingQueries();
    return () => {
      unsubscribe();
      window.clearInterval(interval);
      window.removeEventListener("online", updateOnlineStatus);
      window.removeEventListener("offline", updateOnlineStatus);
    };
  }, [queryClient]);

  if (isOnline && !timedOut) return null;

  return (
    <div className="fixed inset-x-3 top-3 z-[120] mx-auto max-w-lg rounded-2xl border border-amber-300 bg-background p-4 text-center shadow-xl" role="alert">
      <p className="font-semibold text-foreground">
        {isOnline ? "Data is taking longer than expected to load." : "No internet connection."}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        {isOnline
          ? "Check your connection, then retry."
          : "Fuel Level shifts can be saved offline and sync when reconnected. Other live data needs internet."}
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        disabled={!isOnline}
        className="mt-3 rounded-full bg-primary px-5 py-2 text-sm font-bold text-white"
      >
        {isOnline ? "Retry" : "Waiting for connection"}
      </button>
    </div>
  );
}
