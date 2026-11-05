import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { useGetAdminNotificationAlerts, useMarkAdminNotificationsRead } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BellRing, CircleAlert, Star } from "lucide-react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/lib/auth";
import { ADMIN_NOTIFICATION_LIMIT, adminNotificationAlertsQueryKey } from "@/lib/admin-notifications";

type AlertFilter = "all" | "duplicate" | "high_points";

function formatTime(value: string): string {
  return new Date(value).toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export default function Notifications() {
  const { adminId } = useAuth();
  const queryClient = useQueryClient();
  const markRead = useMarkAdminNotificationsRead();
  const didMarkRead = useRef(false);
  const [filter, setFilter] = useState<AlertFilter>("all");
  const params = { limit: ADMIN_NOTIFICATION_LIMIT };
  const query = useGetAdminNotificationAlerts(params, {
    query: {
      queryKey: adminNotificationAlertsQueryKey(adminId),
      refetchInterval: 20_000,
    },
  });
  useEffect(() => {
    if (didMarkRead.current) return;
    didMarkRead.current = true;
    markRead.mutate(undefined, {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: adminNotificationAlertsQueryKey(adminId) }),
    });
  }, [adminId, markRead, queryClient]);
  const alerts = useMemo(
    () => (query.data ?? []).filter(alert => filter === "all" || alert.type === filter),
    [query.data, filter],
  );

  return (
    <Layout>
      <div className="flex flex-col gap-5 md:gap-7">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl neumorphic text-primary">
            <BellRing className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-bold text-foreground">Notifications</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Duplicate entries and point additions of 500 or more are flagged automatically.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            {([
              ["all", "All alerts"],
              ["duplicate", "Duplicates"],
              ["high_points", "Over 500 points"],
            ] as const).map(([value, label]) => (
              <Button
                key={value}
                size="sm"
                variant={filter === value ? "default" : "outline"}
                onClick={() => setFilter(value)}
                className="rounded-xl"
              >
                {label}
              </Button>
            ))}
          </div>
          <span className="text-xs text-muted-foreground">
            {query.isError
              ? "Alerts unavailable"
              : query.isLoading
                ? "Checking for alerts…"
                : `${alerts.length} alert${alerts.length === 1 ? "" : "s"} · refreshes every 20 seconds`}
          </span>
        </div>

        {query.isError ? (
          <section className="neumorphic rounded-2xl p-10 text-center">
            <CircleAlert className="mx-auto mb-3 h-9 w-9 text-destructive/70" />
            <p className="font-semibold text-foreground">Notifications could not be loaded</p>
            <Button variant="ghost" onClick={() => query.refetch()} className="mt-2">Try again</Button>
          </section>
        ) : query.isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="neumorphic rounded-2xl p-4">
                <Skeleton className="mb-3 h-5 w-52" />
                <Skeleton className="h-4 w-full max-w-xl" />
              </div>
            ))}
          </div>
        ) : alerts.length === 0 ? (
          <section className="neumorphic rounded-2xl px-5 py-14 text-center">
            <BellRing className="mx-auto mb-3 h-9 w-9 text-muted-foreground/40" />
            <p className="font-semibold text-foreground">No matching alerts</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Duplicate entries and additions of 500 or more points will appear here.
            </p>
          </section>
        ) : (
          <div className="space-y-3">
            {alerts.map(alert => {
              const duplicate = alert.type === "duplicate";
              const Icon = duplicate ? AlertTriangle : Star;
              const customerSearch = alert.customerPhone || alert.customerName || "";
              return (
                <Link
                  key={alert.id}
                  href={`/customers?customerId=${alert.customerId}&search=${encodeURIComponent(customerSearch)}`}
                  className="block rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <article className={`neumorphic rounded-2xl p-4 transition-shadow hover:shadow-md md:p-5 ${alert.isRead ? "grayscale opacity-60" : ""}`}>
                    <div className="flex items-start gap-3">
                      <div className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${duplicate ? "bg-amber-500/10 text-amber-700" : "bg-primary/10 text-primary"}`}>
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-bold text-foreground">
                            {duplicate ? "Possible duplicate entry" : "Large points addition"}
                          </h2>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${duplicate ? "bg-amber-500/10 text-amber-700" : "bg-primary/10 text-primary"}`}>
                            {duplicate ? alert.status : "500+ points"}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {alert.customerName ?? "Unknown customer"}
                          {alert.customerPhone ? ` · ${alert.customerPhone}` : ""}
                          {" · "}{alert.points.toLocaleString("en-PH", { maximumFractionDigits: 3 })} points
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {alert.stationName ?? `Station ${alert.stationId}`}
                          {alert.staffName ? ` · Added by ${alert.staffName}` : ""}
                          {" · "}{formatTime(alert.createdAt)}
                        </p>
                        {alert.staffMessage && (
                          <p className="mt-2 rounded-xl bg-background/70 px-3 py-2 text-sm text-foreground">
                            <span className="font-semibold">Staff message: </span>{alert.staffMessage}
                          </p>
                        )}
                      </div>
                    </div>
                  </article>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </Layout>
  );
}
