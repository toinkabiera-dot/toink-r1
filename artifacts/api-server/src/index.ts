//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import app from "./app";
import { logger } from "./lib/logger";
import { seedAdminIfNeeded } from "./lib/seed-admin";
import { startInactiveCustomerCleanup } from "./lib/inactive-customer-cleanup";
import { startFuelLevelCleanup } from "./lib/fuel-level-cleanup";
import { startCustomerNameEditCleanup } from "./lib/customer-name-edit-cleanup";
import { startNotificationHistoryCleanup } from "./lib/notification-history-cleanup";
import { startStationTokenDecrement } from "./lib/station-token-decrement";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");

  // Seed master admin on first startup (no-op when row already exists)
  seedAdminIfNeeded().catch((e) => logger.error({ err: e }, "seed-admin failed"));

  // Start the daily inactive-customer cleanup scheduler.
  // Deletes customer records whose lastUpdatedDate is older than 365 days.
  startInactiveCustomerCleanup();

  // Delete only fuel-level log rows older than one calendar year.
  startFuelLevelCleanup();

  // Remove only customer name-change report rows older than five calendar months.
  startCustomerNameEditCleanup();

  // Expire notification history older than five calendar months and trim
  // the oldest 50 when the retained history reaches 100 entries.
  startNotificationHistoryCleanup();

  // Start the daily station token decrement scheduler.
  // Subtracts 1 token from every station per day, flooring at 0.
  startStationTokenDecrement();
});
