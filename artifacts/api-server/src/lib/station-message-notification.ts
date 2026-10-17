export interface StationMessageEarnDetails {
  customerName: string;
  pointsAdded: number;
  currentPoints: number;
  staffName: string | null;
  pointsState: "added" | "pending";
  transactionId?: number;
}

export interface StationMessageNotification {
  title: string;
  body: string;
  data: Record<string, string>;
}

export function addedEarnStationMessageDetails(
  customer: { fullName: string },
  transaction: { id: number; pointsEarned: number; balanceAfter: number },
  staffName: string | null,
): StationMessageEarnDetails {
  return {
    customerName: customer.fullName,
    pointsAdded: transaction.pointsEarned,
    currentPoints: transaction.balanceAfter,
    staffName,
    pointsState: "added",
    transactionId: transaction.id,
  };
}

export function pendingEarnStationMessageDetails(
  customer: { fullName: string; points: number },
  approval: { pointsEarned: number },
  staffName: string | null,
): StationMessageEarnDetails {
  return {
    customerName: customer.fullName,
    pointsAdded: approval.pointsEarned,
    currentPoints: customer.points,
    staffName,
    pointsState: "pending",
  };
}

export function buildStationMessageNotification(
  stationId: number,
  stationName: string,
  customerId: number,
  message: string,
  imageMediaKey: string,
  earnDetails: StationMessageEarnDetails,
): StationMessageNotification | null {
  if (!message && !imageMediaKey) return null;

  return {
    title: stationName,
    body: message || "Image attached",
    data: {
      type: "station_message",
      stationId: String(stationId),
      stationName,
      message,
      ...(imageMediaKey ? { imageMediaKey } : {}),
      customerId: String(customerId),
      customerName: earnDetails.customerName,
      pointsAdded: String(earnDetails.pointsAdded),
      currentPoints: String(earnDetails.currentPoints),
      ...(earnDetails.staffName ? { staffName: earnDetails.staffName } : {}),
      pointsState: earnDetails.pointsState,
      ...(earnDetails.transactionId ? { transactionId: String(earnDetails.transactionId) } : {}),
    },
  };
}
