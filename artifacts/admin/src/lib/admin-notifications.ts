import { getGetAdminNotificationAlertsQueryKey } from "@workspace/api-client-react";
import { getAdminToken } from "@/lib/auth";

export const ADMIN_NOTIFICATION_LIMIT = 500;

function legacySessionScope() {
  const token = getAdminToken() ?? "";
  let hash = 2166136261;
  for (let index = 0; index < token.length; index += 1) {
    hash = Math.imul(hash ^ token.charCodeAt(index), 16777619);
  }
  return `session-${(hash >>> 0).toString(36)}`;
}

export function adminNotificationAlertsQueryKey(adminId?: number) {
  return [
    ...getGetAdminNotificationAlertsQueryKey({ limit: ADMIN_NOTIFICATION_LIMIT }),
    "account",
    adminId ?? legacySessionScope(),
  ];
}
