---
name: Fuel Level & Shift Log Module
description: Architecture notes for the fuel level + shift log feature added to mobile and admin.
---

# Fuel Level & Shift Log Module

## DB tables added
- `fuel_levels` — one row per fuel type per shift per station (upsert on station+shift+date+fuelType)
- `station_tank_settings` — per-station tank capacity limits (default 6000L each fuel type)
Both in `lib/db/src/schema/index.ts`. API route: `artifacts/api-server/src/routes/fuel-levels.ts`.

**Why:** Separate tables keep schema clean and allow independent queries per fuel type.

## Mobile page: artifacts/mobile/src/pages/fuel-level.tsx
- Offline queue stored in localStorage key `fuelLevelOfflineQueue`; auto-syncs on 'online' event
- Auto-fill beginning level from previous shift's ending via GET /fuel-levels/station/:id/previous-ending
- Calculation: adjustedBeginning = beginningLevel + dischargeLevel; calculatedEnding = adjustedBeginning - sales; variance = actualEnding - calculatedEnding
- Auto-filled beginning values are read-only until the per-fuel Edit control is used to correct a prior ending.
- PIN guard uses existing PinPad component (same pattern as earn.tsx)
- Dashboard Fuel Level button: full-width row after Transaction History in dashboard.tsx

## Admin page: artifacts/admin/src/pages/fuel-level/index.tsx
- Direct fetch (not Orval) since not in OpenAPI spec; uses getAdminToken() for Authorization header
- Circular SVG gauge 96×96: outer thin ring = fuel identity color, fill arc = level status color
- Status colors by level: ≥4000L = #22c55e, ≥2000L = #eab308, <2000L = #ef4444
- Fuel identity colors: Unleaded=#22c55e, Diesel=#eab308, Premium=#ef4444
- Chart modal: overlay div + recharts LineChart, 30-day history
- Inline tank limit editor per station card; Gauge icon added to sidebar nav in layout.tsx

## TypeScript gotcha
After editing lib/db/src/schema/index.ts, run `pnpm run typecheck:libs` from workspace root
to rebuild declaration .d.ts files before running api-server typecheck.
Without this, api-server typecheck fails "no exported member" even though runtime works fine.
