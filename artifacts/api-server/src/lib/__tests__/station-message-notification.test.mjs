import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { notificationHistoryDetailsFromData } from "../notification-history-data.ts";
import {
  addedEarnStationMessageDetails,
  buildStationMessageNotification,
  pendingEarnStationMessageDetails,
} from "../station-message-notification.ts";

describe("station-message earn notifications", () => {
  it("retains full details for a successful earn with a station message", () => {
    const notification = buildStationMessageNotification(
      12,
      "North Station",
      834,
      "Thanks for visiting",
      "",
      addedEarnStationMessageDetails(
        { fullName: "Alex Customer" },
        { id: 991, pointsEarned: 14.5, balanceAfter: 82.25 },
        "Sam Staff",
      ),
    );

    assert.ok(notification);
    assert.equal(notification.data.type, "station_message");
    assert.equal(notification.data.pointsState, "added");
    assert.deepEqual(notificationHistoryDetailsFromData(notification.data), {
      stationId: 12,
      customerId: 834,
      transactionId: 991,
      stationName: "North Station",
      message: "Thanks for visiting",
      imageMediaKey: undefined,
      customerName: "Alex Customer",
      pointsAdded: 14.5,
      currentPoints: 82.25,
      staffName: "Sam Staff",
      pointsState: "added",
    });
  });

  it("retains full details for a pending approval with an image attachment", () => {
    const notification = buildStationMessageNotification(
      7,
      "Central Station",
      250,
      "",
      "posts/earn-note/image.webp",
      pendingEarnStationMessageDetails(
        { fullName: "Jamie Customer", points: 31.5 },
        { pointsEarned: 8 },
        "Taylor Staff",
      ),
    );

    assert.ok(notification);
    assert.equal(notification.body, "Image attached");
    assert.deepEqual(notificationHistoryDetailsFromData(notification.data), {
      stationId: 7,
      customerId: 250,
      transactionId: undefined,
      stationName: "Central Station",
      message: "",
      imageMediaKey: "posts/earn-note/image.webp",
      customerName: "Jamie Customer",
      pointsAdded: 8,
      currentPoints: 31.5,
      staffName: "Taylor Staff",
      pointsState: "pending",
    });
  });

  it("does not create a station-message event without a message or image", () => {
    const notification = buildStationMessageNotification(
      7,
      "Central Station",
      250,
      "",
      "",
      {
        customerName: "Jamie Customer",
        pointsAdded: 8,
        currentPoints: 31.5,
        staffName: "Taylor Staff",
        pointsState: "added",
      },
    );

    assert.equal(notification, null);
  });
});
