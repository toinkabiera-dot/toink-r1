import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

const LOADING_TIMEOUT_MS = 15_000;

export function QueryLoadingTimeoutNotice() {
  const queryClient = useQueryClient();
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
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
    };
  }, [queryClient]);

  if (!timedOut) return null;

  return (
    <div className="fixed inset-x-3 bottom-4 z-[120] mx-auto max-w-lg rounded-2xl border border-amber-300 bg-background p-4 text-center shadow-xl" role="alert">
      <p className="font-semibold text-foreground">Data is taking longer than expected to load.</p>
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
