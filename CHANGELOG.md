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

- **A new look,** the web app's: number plates, road signs and the road, by
  day and by night, in place of Desk and Night. Barlow and Barlow Condensed
  in place of Geist; larger titles and buttons; what matters most at 7:1 at
  night as well as by day; Home with the green bar, and an open road when
  there is no load; the icon and the splash are the letter ቅ on a green
  plate. The other screens are drawn (`docs/design.md`, section 14).
- **The empty app** (`docs/migration.md`, M1): Expo SDK 58 with
  expo-router and strict TypeScript. It opens to a Home with no loads, in
  English or Amharic as the phone is set, by day or by night, with the design's
  fonts and type sizes built in. The native modules M2 to M5 use
  (SQLite, SecureStore, location, camera, notifications) are in from the
  start, so a development build lasts until then. Android's backup is off,
  and background location, the microphone and shared storage are blocked:
  CI checks the permissions in the APK it builds. CI also lints, checks
  types, runs the tests (the two languages have the same keys, every text
  colour has the contrast it needs), opens the app on an emulator with no
  network in both languages and themes, and keeps an APK per kind of phone
  for 14 days.
- **The database and the driver's actions** (`docs/migration.md`, M2, steps 1
  and 3), without screens yet. SQLite through Drizzle, migrated as the app
  starts. Moving a load on, with its 5-second Undo; saving a delivery;
  writing to the office; changing a setting: each writes to the phone in one
  transaction and waits there for the sync. A phone's clock set back changes
  neither the order of a load's items nor when they are sent. Tests run the
  real schema in Node, bring every past schema to today's, and refuse a
  migration that an older version of the app couldn't live with. CI checks
  the database on the emulator too.
- **Sign-in and the sync engine** (the rest of M2), on `@kiflet/api`. Sign-in
  by phone and PIN, a new PIN, a forgotten one by SMS code; the token in
  SecureStore. The sync sends what waits, gzipped and in each load's order,
  and takes what changed: a lost answer, a slow clock, no signal, a request
  too big, a suspended company, a session ended elsewhere or two syncs at
  once lose nothing. A load taken away stays while it has a delivery draft or
  updates not yet sent, and the driver is told why it went. A delivery's
  photos and signature are uploaded first (the sending half of M5's uploads).
  It runs after each action, when the network comes back, when the app is
  opened, and when the last run said to.
- **A debug screen,** `kiflet://debug`, in every build but the store's: sign
  in, see the loads, move one, send, and what the engine noted. In English
  only.
- **The engine against the real backend** (`npm run conformance`): nightly,
  and on a pull request that changes it, 13 cases against the published image
  of a pinned commit, the conformance gate of `docs/migration.md` among them.
- **The first screens** (`docs/migration.md`, M3), in English and Amharic, by
  day and by night. The language, chosen once; signing in, with the number
  kept when the session was ended elsewhere and what waits to be sent; a
  forgotten PIN, by a code in a text message; a PIN of the driver's own in
  place of the office's. Home: the sending pill, the driver and their number
  plate, what the server refused and what the office wrote until they are
  read, a paused company with a button that calls the office, the loads on the
  road on a road sign with the next move and its 5-second Undo, the next
  loads by urgency, and the week's finished ones. Due times are told by the
  server's clock. No screen with a load opens unless its driver is signed in.
  Lines are a little taller, since Android cut the tails off g and y in the
  condensed titles.
- **A load, reports and messages** (M3), opened from Home. A load's screen has
  the road sign, whom to call, the way there in the phone's map app, the cargo,
  what the office wrote, and the next move pinned to the bottom: a trip can now
  be started from the app. A delay or a problem is one tap for the reason and a
  note, which Other needs. Messages about a load are one conversation, with
  quick ones to start from, and the driver's own marked until they are sent. A
  load the office takes away while it is open says so. Times pass on a screen
  left open. CI shows Home and these screens on an emulator, with a driver and
  loads written to its database.
- **The menu, and what waits to be sent** (M3). From Home: who is signed in,
  the language, the colours of the day or the night or as the phone, the
  battery saver and vibration; every message, a line for each load; changing
  the PIN; the SMS codes written out for the driver's own loads; the storage
  and data Kiflet uses; signing out, which says what stays on the phone. The
  sending pill opens a list of what the office doesn't have yet, why, and
  **Send now**. **Delete everything on this phone** says first what would be
  lost, and leaves nothing of it in the database's file. What a driver left
  unsent on a phone that another now uses is deleted after 30 days, by the
  server's clock.
- **Send it by SMS** (M3): a move that has waited 15 minutes for data is
  offered as a text, on its load and among what waits to be sent. It opens the
  phone's messages with the text written; the driver sends it. A trip started
  and ended without data is told in two, in order, since the server refuses an
  arrival before the start. The move itself still goes with the next sync, and
  is not refused for having been texted (Kiflet/backend#67).
- **A phone almost full** (M3): under 50 MB free, Home says so, with what
  Kiflet itself uses, and opens the phone's storage settings. One banner shows
  at a time; a paused company comes first. With no space at all, what can't be
  saved is said so, and an app that is started says what to do, in both
  languages. Until now it crashed: at a tap, and at every start.
- **The update screen** (M3), in place of every other while the server refuses
  this version of the app, at the sign-in too: how many updates are safe on the
  phone, not to delete the old app first, and where the new one is. Once Kiflet
  is updated it is gone, without a signal too, and what waited is sent at once
  instead of up to 10 minutes later. The backend asks for no minimum version
  yet (M6).
- **The trip, recorded in the background** (`docs/migration.md`, M4, steps 1
  and 2), with the screen off too, which the PWA can't: a position a minute on
  the road, few when parked or saving battery, by the PWA's rules with their
  numbers from the config, and none without a load. A notification says so as
  long as it lasts. Home shows how it goes; a tap says more. Location off, not
  allowed or allowed only roughly is a banner with **Turn on**. **Share my
  location** in the menu pauses it, and starting a trip then offers to share
  again. A move goes with where the truck is. Two weeks without a signal fit
  on the phone; past that the older positions are thinned to one every five
  minutes. The sync goes on off screen as well: Android stops an app's timers
  there, so each position rings those that are due.
- **Record delivery** (`docs/migration.md`, M5, step 1): who received the load,
  with the likely names a tap away; up to three photos with the camera inside
  the app; the receiver's signature, on a pad that turns with the phone; and
  notes. The app says whether the truck is at the drop-off, and asks why when it
  isn't. All of it is kept as it is written: it outlives the app being closed,
  the phone restarting and the office taking the load away, and Home shows
  what is unfinished. Saved, it is safe on the phone, and goes to the office by
  itself. A phone number that isn't an Ethiopian mobile's is said to be wrong
  before it is saved; a driver who paused sharing sends no place.
- **Push notifications** (`docs/migration.md`, M5, step 3): a new load, a
  change, a cancellation and a message from the office reach the driver with the
  app closed. A tap opens the load or its messages, also when the phone doesn't
  have the load yet; one that comes while the app is open has it sync at once.
  Home asks to be allowed notifications, which nothing did before: on Android 13
  and later neither these nor the trip's own showed. A driver whose session is
  ended while the app is off screen is told. No push comes until there are
  projects at Expo and Firebase.

### Changed

- **The sync engine is tried against a newer backend**, with its pushes, and
  `@kiflet/api` is 1.0.25. That backend shows a load's positions only from when
  it was booked, so the check of a day of positions counts what was stored.
- **The emulator's check of a full phone keeps it full.** Android empties the
  apps' caches when it next looks, and Kiflet, started after that, rightly
  opened: the check failed when that came first. It now has Android do so
  every time, and takes what is freed.
- **Dependabot leaves `react-dom` alone:** it moves with React, by the Expo
  SDK.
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
