//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
// Station scoping for sub-admin accounts.
//
// A sub-account (non-master) with a non-empty allowedStations list may only
// see those stations anywhere in the admin web. An empty list keeps the
// existing convention: unrestricted ("all stations").
//
// Newly created stations are automatically EXCLUDED for scoped sub-accounts,
// because they are not in the account's saved list until a master admin
// edits the account to add them.

import { getAdminSession } from "./auth";

/** True when the current session must be limited to specific stations. */
export function isStationScoped(): boolean {
  const s = getAdminSession();
  return !s.isMaster && Array.isArray(s.allowedStations) && s.allowedStations.length > 0;
}

/** The allowed station id list for the current session (empty = unrestricted). */
export function allowedStationIds(): number[] {
  const s = getAdminSession();
  return isStationScoped() ? s.allowedStations : [];
}

/**
 * Filter any array of station-like objects ({ id } or { stationId }) down to
 * the current session's allowed stations. Master admins get the list back
 * unchanged.
 */
export function scopeStations<T extends { id?: number | null; stationId?: number | null }>(
  items: T[] | undefined | null,
): T[] {
  const list = items ?? [];
  if (!isStationScoped()) return list;
  const allowed = new Set(allowedStationIds());
  return list.filter(item => {
    const id = item.id ?? item.stationId;
    return typeof id === "number" && allowed.has(id);
  });
}

/** True when the current session may view the given station id. */
export function canViewStation(stationId: number | null | undefined): boolean {
  if (!isStationScoped()) return true;
  return typeof stationId === "number" && allowedStationIds().includes(stationId);
}
