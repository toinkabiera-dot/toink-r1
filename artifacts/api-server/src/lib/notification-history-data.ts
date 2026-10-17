import type { NotifHistoryItem } from "./fcm";

export type NotificationHistoryDetails = Pick<
  NotifHistoryItem,
  | "stationId"
  | "customerId"
  | "transactionId"
  | "stationName"
  | "message"
  | "imageMediaKey"
  | "customerName"
  | "pointsAdded"
  | "currentPoints"
  | "staffName"
  | "pointsState"
>;

function parseOptionalNumber(value?: string): number | undefined {
  if (!value?.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function notificationHistoryDetailsFromData(
  data?: Record<string, string>,
): NotificationHistoryDetails {
  return {
    stationId: parseOptionalNumber(data?.stationId),
    customerId: parseOptionalNumber(data?.customerId),
    transactionId: parseOptionalNumber(data?.transactionId),
    stationName: data?.stationName,
    message: data?.message,
    imageMediaKey: data?.imageMediaKey,
    customerName: data?.customerName,
    pointsAdded: parseOptionalNumber(data?.pointsAdded),
    currentPoints: parseOptionalNumber(data?.currentPoints),
    staffName: data?.staffName,
    pointsState: data?.pointsState === "pending"
      ? "pending"
      : data?.pointsState === "added"
        ? "added"
        : undefined,
  };
}
