import { useGetStationDuplicateAlerts, useGetStationHighPointAlerts, useApproveStationDuplicateAlert, useDeleteStationDuplicateAlert, useRestoreStationDuplicateAlert } from '@workspace/api-client-react';
import { useLocation } from 'wouter';
import { getStationSession } from '@/lib/session';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, Bell, Check, Loader2, RotateCcw, Trash2 } from 'lucide-react';

function formatTime(value: string): string {
  return new Date(value).toLocaleString('en-PH', {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

function daysUntilPurge(deletedAt: string | null): number {
  if (!deletedAt) return 30;
  const expiresAt = new Date(deletedAt).getTime() + 30 * 24 * 60 * 60 * 1000;
  return Math.max(0, Math.ceil((expiresAt - Date.now()) / (24 * 60 * 60 * 1000)));
}

export default function Notifications() {
  const [, setLocation] = useLocation();
  const station = getStationSession();
  const { toast } = useToast();
  const alertsQuery = useGetStationDuplicateAlerts({
    query: {
      queryKey: ['station-duplicate-alerts', station?.stationId],
      enabled: !!station?.stationId,
      refetchInterval: 5000,
    },
  });
  const highPointQuery = useGetStationHighPointAlerts({
    query: {
      queryKey: ['station-high-point-alerts', station?.stationId],
      enabled: !!station?.stationId,
      refetchInterval: 5000,
    },
  });
  const approve = useApproveStationDuplicateAlert();
  const softDelete = useDeleteStationDuplicateAlert();
  const restore = useRestoreStationDuplicateAlert();
  const alerts = alertsQuery.data ?? [];
  const highPointAlerts = highPointQuery.data ?? [];
  const pending = alerts.filter(alert => alert.status === 'pending');
  const deleted = alerts.filter(alert => alert.status === 'deleted');
  const busy = approve.isPending || softDelete.isPending || restore.isPending;

  const runAction = async (action: 'approve' | 'delete' | 'restore', alertId: number) => {
    try {
      if (action === 'approve') await approve.mutateAsync({ alertId });
      else if (action === 'delete') await softDelete.mutateAsync({ alertId });
      else await restore.mutateAsync({ alertId });
      await alertsQuery.refetch();
      toast({
        title: action === 'approve' ? 'Duplicate approved' : action === 'delete' ? 'Moved to deleted' : 'Restored for review',
        description: action === 'approve' ? 'Points were added to the customer balance.' : undefined,
      });
    } catch {
      toast({ title: 'Action failed', description: 'Refresh the list and try again.', variant: 'destructive' });
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col p-4 pb-8">
      <div className="flex items-center mb-6 mt-4">
        <Button
          variant="ghost"
          onClick={() => setLocation('/dashboard')}
          className="mr-4 w-12 h-12 rounded-full neumorphic text-foreground active:neumorphic-inset"
          aria-label="Back to dashboard"
        >
          <ArrowLeft className="w-6 h-6" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold text-foreground">Notifications</h1>
          <p className="text-xs text-muted-foreground">{station?.stationName} · station alerts</p>
        </div>
      </div>

      {alertsQuery.isLoading || highPointQuery.isLoading ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : alertsQuery.isError || highPointQuery.isError ? (
        <div className="neumorphic rounded-2xl p-5 text-center text-sm text-destructive">
          Notifications could not be loaded. Check your connection and try again.
          <Button
            variant="ghost"
            onClick={() => { void Promise.all([alertsQuery.refetch(), highPointQuery.refetch()]); }}
            className="mt-2 block mx-auto"
          >
            Retry
          </Button>
        </div>
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="px-1 text-sm font-bold uppercase tracking-wide text-muted-foreground">
              Needs review <span className="text-primary">({pending.length})</span>
            </h2>
            {pending.length === 0 ? (
              <div className="neumorphic rounded-2xl p-6 flex flex-col items-center gap-2 text-center">
                <Bell className="w-8 h-8 text-muted-foreground/40" />
                <p className="font-semibold text-foreground">No duplicate alerts</p>
                <p className="text-xs text-muted-foreground">Possible duplicates from this station will appear here.</p>
              </div>
            ) : pending.map(alert => (
              <article key={alert.id} className="neumorphic rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-foreground truncate">{alert.customerName}</p>
                    <p className="text-xs text-muted-foreground">
                      {alert.points.toFixed(3)} pts · {alert.amount}L {alert.fuelType}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {alert.staffName ? `Staff: ${alert.staffName} · ` : ''}{formatTime(alert.createdAt)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-amber-100 text-amber-800 px-2.5 py-1 text-[10px] font-bold uppercase">
                    Possible duplicate
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">Points are held until this entry is approved.</p>
                <div className="grid grid-cols-2 gap-2">
                  <Button disabled={busy} onClick={() => runAction('approve', alert.id)} className="rounded-xl">
                    {approve.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Check className="w-4 h-4 mr-2" />}
                    Approve
                  </Button>
                  <Button disabled={busy} variant="outline" onClick={() => runAction('delete', alert.id)} className="rounded-xl">
                    {softDelete.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Trash2 className="w-4 h-4 mr-2" />}
                    Delete
                  </Button>
                </div>
              </article>
            ))}
          </section>

          <section className="mt-7 space-y-3">
            <h2 className="px-1 text-sm font-bold uppercase tracking-wide text-muted-foreground">
              Large point additions <span className="text-primary">({highPointAlerts.length})</span>
            </h2>
            {highPointAlerts.length === 0 ? (
              <div className="neumorphic rounded-2xl p-5 text-center">
                <p className="text-sm font-semibold text-foreground">No large additions</p>
                <p className="mt-1 text-xs text-muted-foreground">Earns of 1,000 points or more at this station will appear here.</p>
              </div>
            ) : highPointAlerts.map(alert => (
              <article key={alert.transactionId} className="neumorphic rounded-2xl p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-foreground">{alert.customerName}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{alert.customerPhone}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-extrabold tabular-nums text-primary">
                    +{alert.points.toLocaleString(undefined, { maximumFractionDigits: 3 })} pts
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Added by <span className="font-semibold text-foreground">{alert.staffName ?? 'Unknown staff'}</span>
                  {' · '}{formatTime(alert.createdAt)}
                </p>
                {alert.staffMessage && (
                  <p className="rounded-xl bg-background/70 px-3 py-2 text-xs text-muted-foreground">
                    Message: {alert.staffMessage}
                  </p>
                )}
              </article>
            ))}
          </section>

          {deleted.length > 0 && (
            <section className="space-y-3 mt-7">
              <h2 className="px-1 text-sm font-bold uppercase tracking-wide text-muted-foreground">Deleted</h2>
              {deleted.map(alert => (
                <article key={alert.id} className="neumorphic rounded-2xl p-4 opacity-55">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-foreground line-through truncate">{alert.customerName}</p>
                      <p className="text-xs text-muted-foreground">
                        {alert.points.toFixed(3)} pts · {alert.amount}L {alert.fuelType}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Deleted {alert.deletedAt ? formatTime(alert.deletedAt) : ''}
                      </p>
                    </div>
                    <span className="shrink-0 text-[10px] font-semibold text-muted-foreground">
                      Purges in {daysUntilPurge(alert.deletedAt)}d
                    </span>
                  </div>
                  <Button disabled={busy} variant="ghost" onClick={() => runAction('restore', alert.id)} className="mt-2">
                    {restore.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RotateCcw className="w-4 h-4 mr-2" />}
                    Restore
                  </Button>
                </article>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
