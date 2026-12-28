# AGENTS.md

## Project

Kiflet mobile: the driver app for Kiflet, offline-first shipment tracking
and proof of delivery for Ethiopian trucking companies. React Native with
Expo, TypeScript, Android first.

- `docs/design.md`: what the driver sees and does, screen by screen, the
  words and the look, and where the app departs from the requirements
- `docs/architecture.md`: how the app is built (SQLite, the outbox and
  sync, background GPS, uploads, push)
- `docs/migration.md`: the plan for replacing the PWA, milestone by
  milestone, and the parity checklist
- `CHANGELOG.md`: what changed in each release
- The rest of the system is in [Kiflet/backend](https://github.com/Kiflet/backend):
  its `docs/architecture.md` (the whole platform; section 11 is the API
  and the driver sync), `docs/migration.md` (all phases; this app goes
  with phase 3), `docs/E2E_TEST_GUIDE.md` (every flow; sections 4 and 5
  are the driver's) and the PWA this app replaces,
  `internal/web/static/driver`.

## State

The database, the driver's actions, uploads and the sync engine are built
(M2), and the first screens on them (M3): the language, sign-in and the PIN,
Home, a load, reports, messages, the menu with its settings, and the sending
sheet with **Send it by SMS**, the banners for a paused company and a phone
almost full, and the update screen. Of M4, trips are recorded in the
background; next is its ready check, then the sync when nothing is recorded.
M5 is built: deliveries with their photos and signature, and push, which is
silent until there are projects at Expo and Firebase (`docs/migration.md`, M0).
Until it ships, the PWA in Kiflet/backend is what drivers use, and it is the
reference for how each screen must behave, except where `docs/design.md` says
otherwise. The PWA has been frozen since
2026-11-19: it gets fixes, and only what the pilot needs.

## Working on it

```bash
npm ci                   # @kiflet/api needs a GitHub token (README.md)
npm run lint && npm run format:check && npm run typecheck && npm test
npm run check:manifest   # the permissions Android is told about
npm run doctor           # the versions the Expo SDK works with
npm run conformance      # the sync engine against a running backend (README.md)
```

- `app/` holds the routes (expo-router) and nothing else; what they show and
  do is in `src/` (`docs/architecture.md`, section 16).
- The Expo SDK names the versions of React Native, React and the `expo-*`
  packages that work together. Add one with `npx expo install`, never at
  its newest by hand.
  `react-dom`, `react-native-reanimated` and `react-native-worklets` are
  listed only to hold them there: expo-router brings them, and npm would
  take their newest, which the native build refuses.
- `android/` and `ios/` are generated from `app.config.ts` and not kept.
- A new permission goes in `app.config.ts`, `scripts/check-manifest.mjs`
  and `docs/architecture.md`, section 12, together. CI checks the built APK
  too, since a library can bring one of its own.
- After a change to `src/data/schema.ts`, `npm run db:migration -- <name>`
  writes the migration. Migrations only add (tables, nullable columns): a
  rolled-back update must still open the database. Never edit one that has
  shipped.
- `src/actions`, `src/api`, `src/data`, `src/domain`, `src/location`,
  `src/push`, `src/session`, `src/sync` and `src/uploads` import no React and no
  Expo module (lint checks). They run in Node, in the tests, on the real schema
  (`test/phone.ts`); what they need of the phone comes from
  `src/platform/phone.ts`.
- A change to what the sync sends or applies gets a test on the fake API
  (`test/server.ts`), and one in `test/conformance` when the backend's
  answer matters.
- Screens read with `useLive` and act with `useWork` (`src/state/phone.tsx`).
  A new screen goes in `src/ui/Screens.tsx`, under the guard that says who may
  see it. Its test runs it on a phone in memory (`test/screens.tsx`), where
  time passes only when the test says so.
- Forms go through `useForm` and `FormScreen`: a problem is said beside its
  field, and what was typed is kept.
- Icons are imported one by one (`lucide-react-native/icons/truck`): the
  whole set would go into the app.
- Colours, type and sizes come from `src/ui/theme.ts`, never from a screen.

## Rules

- **Offline first.** Screens read only SQLite. Every action writes its new
  state and an outbox row in one SQLite transaction, then the sync engine
  sends it. Nothing a driver does waits on the network.
- **Every item sent has a `client_id`** and may be sent more than once;
  the server ignores repeats. Delete an item only when the server confirms
  it.
- **No business rules here.** Statuses, what a driver may change them to,
  reasons, their words in both languages, and limits come from
  `/api/v1/driver/config`. A code the app doesn't know is shown with its
  label, never refused. The server decides conflicts.
- **Nothing is lost.** Rows belong to a driver (`driver_id`); signing out
  or another driver signing in hides them, never deletes them. A delivery
  draft outlives its load being taken away.
- **The API contract is `@kiflet/api`,** generated from Kiflet/backend's
  `api/openapi/v1.yaml`: its `driver` operations, under `/api/v1/driver/*`.
  A missing field is a change in the backend first, released as a new
  version of the package.
- **The recorder only writes to SQLite** (`src/location`); the sync engine
  does all networking.
- **Timers stand still off screen.** What must happen there too uses `after`
  (`src/domain/timers.ts`), never `setTimeout`.
- **The token lives in SecureStore,** never in SQLite or logs.
- **Every word a driver reads is in English and Amharic:** the app's own
  in `src/i18n` (same keys; a test checks), the words for the server's
  codes from the config's `labels`.
- **Built for cheap phones in bright sun:** large tap targets (48 px and
  up), high contrast, the day and night colours, small photos, little
  storage.
- **Native changes need a store release;** JavaScript changes go out with
  EAS Update. Know which one a change is before merging it.
- Commits and pull requests carry no AI co-author or "Generated with"
  lines.
- Every change gets a line in `CHANGELOG.md`.
