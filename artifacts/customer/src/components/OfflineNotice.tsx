import { useEffect, useState } from 'react';

export function OfflineNotice() {
  const [connection, setConnection] = useState<'online' | 'offline' | 'restored'>(
    () => navigator.onLine ? 'online' : 'offline',
  );

  useEffect(() => {
    const onOffline = () => setConnection('offline');
    const onOnline = () => setConnection('restored');
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  if (connection === 'online') return null;

  const offline = connection === 'offline';
  return (
    <div className="fixed inset-x-3 top-3 z-[120] mx-auto max-w-lg rounded-2xl border border-amber-300 bg-background p-4 text-center shadow-xl" role="alert">
      <p className="font-semibold text-foreground">
        {offline ? 'No internet connection.' : 'Internet connection restored.'}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        {offline ? 'Reconnect to load the latest rewards and updates.' : 'Retry loading the latest app data.'}
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        disabled={offline}
        className="mt-3 rounded-full bg-primary px-5 py-2 text-sm font-bold text-white disabled:opacity-50"
      >
        {offline ? 'Waiting for connection' : 'Retry'}
      </button>
    </div>
  );
}
