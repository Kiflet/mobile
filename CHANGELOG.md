# Changelog

What changed in each release, newest first.

## Unreleased

### Added

- **The plan.** `docs/architecture.md` (the Expo app: SQLite, the outbox
  and sync protocol, background GPS with a foreground service, deliveries
  and uploads, push, configuration from the server, screens, security,
  updates, Android's requirements, testing) and `docs/migration.md` (from
  the PWA to this app in eight steps, with what the backend must provide,
  the PWA module by module, the parity checklist and the pilot).
  Kiflet/backend's `docs/architecture.md` and `docs/migration.md` cover
  the whole platform.
- **The design.** `docs/design.md`: each screen and its states, the main
  move and its Undo, recording a delivery, the sending pill and GPS
  indicator, what the driver sees when something goes wrong, the ready
  check, the SMS fallback, the words and glossary for the Amharic review,
  sizes and colours for cheap phones in sun, and the departures from the
  requirements.

### Changed

- **The plan, in line with the backend's revised plan of 2026-11-19**
  (Kiflet/backend `docs/audit-2026-11-19.md`): one API, `/api/v1`, with the
  driver's operations under `/api/v1/driver/*` and one specification,
  `api/openapi/v1.yaml`; the sync's change feed (an opaque cursor,
  `removed` with its reasons, full downloads, `config_etag`) and its
  refusal codes; what the backend delivers a step ahead of each milestone
  (its phase 3), and what is still asked of it; M2 onwards after the
  backend's phase 2; the PWA frozen; map tiles at `tiles.kiflet.et`; tests
  against the backend's published image.
- **The plan, revised against the PWA and the requirements.**
  `docs/architecture.md`: Drizzle live queries instead of TanStack Query;
  data kept per driver, so another driver signing in or signing out loses
  nothing; the sync engine's rules (per-load order, lease, backoff with
  jitter, every error case); the GPS numbers from the server; photos at
  1280 px; the camera and signature pad without a WebView; MapLibre with
  the platform's own tiles; the device block and diagnostics; budgets
  from the requirements. `docs/migration.md`: milestones M0 to M7 with
  three gates (sync conformance, a field test of screen-off recording,
  the pilot's exit), the Amharic review, and a two-step sign-in so moving
  from the PWA can't strand a delivery.
