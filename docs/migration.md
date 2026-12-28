# Kiflet mobile: migration

How this repository replaces today's driver app, a PWA in Kiflet/backend's
`internal/web/static/driver`, with the Expo app of `docs/architecture.md`
and `docs/design.md`, without leaving any driver unable to work on the
way.

It is the mobile part of the whole plan,
[Kiflet/backend `docs/migration.md`](https://github.com/Kiflet/backend/blob/main/docs/migration.md),
which goes backend first: the data and the flow (its phase 1), one API and
its contract (phase 2), then the driver's part of that API (phase 3),
built a step ahead of this plan's milestones.

Contents:

1. [Why, and why first](#1-why-and-why-first)
2. [The milestones](#2-the-milestones)
3. [M0: decisions and accounts](#m0-decisions-and-accounts)
4. [M1: the empty app](#m1-the-empty-app)
5. [M2: the database and the sync engine](#m2-the-database-and-the-sync-engine)
6. [M3: screens](#m3-screens)
7. [M4: GPS in the background, and the field test](#m4-gps-in-the-background-and-the-field-test)
8. [M5: delivery, uploads, push](#m5-delivery-uploads-push)
9. [M6: tests, review and the pilot](#m6-tests-review-and-the-pilot)
10. [M7: moving every driver](#m7-moving-every-driver)
11. [The PWA, module by module](#the-pwa-module-by-module)
12. [Parity checklist](#parity-checklist)
13. [Rolling back](#rolling-back)
14. [Risks](#risks)
15. [Done](#done)

---

## 1. Why, and why first

The PWA works offline and has been tested end to end, but a web app can't
record GPS with the screen off: browsers stop it. A truck's trail then has
gaps whenever the driver locks the phone, which is most of a trip (audit
M1, still open). A native app with a foreground location service doesn't
have that limit, and SQLite is sturdier than the browser's storage, which
a phone may clear when space runs low.

**Why this comes before the web app.** Recording with the screen off is
the pilot's need, so the backend builds the driver's part of its API (its
phase 3) before the web's (phase 4). The web app re-platforms pages that
already work; this app fixes what doesn't. The pilot runs on this app's
pilot build (M6) with today's Go dashboard, frozen but working, its driver
page showing each phone's health. A company ready sooner starts on the PWA
and moves to the app at M6.

**Backend first.** The backend's phases 1 and 2 come before this app needs
anything from it: a change feed for the sync (its audit of 2026-11-19,
D1), delivery media, one catalogue of words, then one API, `/api/v1`, with
its specification and `@kiflet/api`. M0 and M1 need nothing from the
backend and run alongside its phase 1. The sync engine (M2) is built on
the published package, against the real backend, and each later
milestone takes what phase 3 has delivered a step ahead of it
(`docs/architecture.md`, section 17).

What stays the same:

- **The sync's write side:** one request with every waiting item, each
  idempotent by `client_id`, the phone's clock corrected, the office's
  decision winning over a move made offline, a delivery never thrown
  away. What comes back changes: only what changed since the phone's
  cursor.
- **The rules from the server:** `/api/v1/driver/config` (statuses,
  transitions, reasons and their words, photo limit, map).
- **The GPS intervals, battery saver and parked logic** (`gps.js`), now
  from the config.
- **What a driver sees and does:** the same screens, words and order of
  buttons, in English and Amharic, day and night at large sizes. What
  changes is listed in `docs/design.md`, section 17.

The PWA keeps working, served by the backend, until no active driver has
used it for 30 days. It has been frozen since 2026-11-19: fixes, and only
what the pilot needs. It learns the new sync's full downloads in the
backend's phase 1, so it works beside this app throughout.

---

## 2. The milestones

```mermaid
flowchart LR
  M0["M0<br/>decisions,<br/>accounts"] --> M1["M1<br/>empty app,<br/>CI"]
  M1 --> M2["M2<br/>database,<br/>sync engine"]
  B12["backend phases 1–2<br/>data, flow, one API"] --> M2
  M2 --> G1{"sync<br/>conformance"}
  G1 --> M3["M3<br/>screens"]
  G1 --> M4["M4<br/>background GPS"]
  M4 --> G2{"field<br/>test"}
  M3 --> M5["M5<br/>delivery,<br/>uploads, push"]
  G2 --> M6["M6<br/>tests, Amharic<br/>review, pilot"]
  M5 --> M6
  M6 --> G3{"pilot<br/>exit"}
  G3 --> M7["M7<br/>every driver,<br/>PWA removed"]
```

| Milestone | Length | Ends with | What the backend has delivered by then (`docs/architecture.md`, section 17) |
|---|---|---|---|
| M0 | 1 week (the Play account's D-U-N-S number can take a month: start on day one) | identifiers fixed, accounts open, pilot phones bought | nothing needed; its phase 1 runs alongside |
| M1 | 1 week | a development build on a phone | nothing needed |
| M2 | 2 weeks | the conformance gate | phases 1 and 2: the change feed, and `@kiflet/api` with the driver's operations; its published image; from phase 3, the sync's new response, its refusal codes and `413` |
| M3 | 2 weeks | every PWA screen, side by side | `labels`, `transitions` in order and an `ETag` in the config |
| M4 | 2 weeks, beside M3 | the field-test gate | the GPS, photo, sync and SMS settings and the map's style in the config |
| M5 | 1.5 weeks | delivery, uploads, push | presigned uploads, and deliveries by key with each photo's time and place; push tokens and Expo pushes |
| M6 | 3–4 weeks | the pilot's exit gate | the version headers, `426` and the recommended version; the device block per device on the driver's page, and the alert when recording stops on the road; diagnostics |
| M7 | 4 weeks or more | the PWA removed (backend phase 6) | the two-step sign-in; positions attributed to every load the driver carries; mock locations stored and shown |

About eight weeks of work to a pilot build (M0 to M5, with M4 beside M3),
for one experienced React Native developer. The calendar is longer,
because the backend goes first. M0 and M1 run alongside the backend's
phase 1. M2's local half (the schema, the outbox, the actions) needs
nothing from it; its sync engine starts when phase 2 has published
`@kiflet/api`, about four weeks after the backend's work begins (3–4 days,
2 weeks and 1.5 weeks for its phases 0 to 2). The pilot build comes about
nine to ten weeks from the start, with the backend's phase 3 (4 weeks)
alongside M2 to M6; then the closed test, the pilot and the move. These
are estimates, not commitments.

---

## M0: decisions and accounts

Some of these can't change after the first store release.

- [ ] **Android package and iOS bundle ID:** `et.kiflet.driver` if Kiflet
      holds `kiflet.et`, else `com.kiflet.driver`. Permanent once on
      Google Play.
- [ ] **App name on the phone:** "Kiflet Driver", as the PWA's manifest.
- [ ] **Google Play Console, organization account.** It needs a D-U-N-S
      number, which can take weeks: request it first (the backend's phase
      0 lists it with the other accounts). A personal account would have
      to run a closed test with 12 testers for 14 days before production.
      The upload key managed by EAS.
- [ ] **Expo organization and project** (owner: the Kiflet organization),
      EAS plan. Its ID goes to the builds as `KIFLET_EXPO_PROJECT`, and an
      access token to the backend (`EXPO_ACCESS_TOKEN`).
- [ ] **Firebase project** for FCM (Android push), its key in EAS, and its
      `google-services.json` to the builds as `GOOGLE_SERVICES_JSON`.
- [ ] **GitHub Packages:** CI reads `@kiflet/api`, and the backend's and the
      sandbox's images, with each run's own token, once each package's
      settings let this repository read it (Package settings, "Manage
      Actions access"); later `@kiflet/tokens` too.
- [ ] **Crash reports:** Sentry's service, or GlitchTip on Kiflet's monitor
      server (the same SDK); decided with the web app.
- [x] **Map tiles,** settled by the backend: vector tiles at
      `tiles.kiflet.et` in the day and night styles (its phase 5), named
      by the config (`docs/architecture.md`, section 9). Until the config
      names a style, no map on the load screen, only distance and
      direction, which is what the PWA shows offline.
- [ ] **Privacy policy URL** and the answers for Play's data safety form
      (location, photos, customers' names and phone numbers).
- [ ] **Pilot phones:** one each of Tecno, Infinix or Itel, a Samsung A
      series, and a 2 GB Android Go phone, bought in Addis Ababa, plus the
      phones the pilot's drivers own.
- [ ] **Who owns the phones** at the pilot company (`docs/design.md`,
      section 18).
- [ ] **Apple Developer Program** only when iOS is wanted. Whether iOS
      comes with Android or later is still open (the backend's
      `docs/migration.md`, section 11).
- [x] **Icons:** the letter ቅ on a green plate, as Kiflet/web's icon, as
      an adaptive icon; the splash on the look's day or night background.

## M1: the empty app

Built on 2026-12-24, but for what waits for M0's accounts: EAS Update
(`updates`, `expo-updates`, the update to `preview` and the build on a tag)
needs the Expo project, and crash reports need the choice between Sentry
and GlitchTip. Until then CI builds the APKs itself, with Gradle. The boot
reminder's plugin comes with M4, which it belongs to. CI also opens the app
on an emulator, with no network, in both languages and both themes. Still
to do before M1 is done: the app opened on a pilot phone.

1. `create-expo-app` with TypeScript and expo-router, `strict`, ESLint,
   Prettier.
2. `app.config.ts`: name, package, version; permissions (location,
   foreground service of type location, camera, notifications, boot);
   plugins (expo-location, expo-camera, expo-notifications, expo-sqlite,
   Sentry, the boot reminder); `allowBackup` off; `runtimeVersion` from the
   fingerprint and `updates` for EAS Update.
3. `eas.json`: `development` (dev client), `preview` (APK for testers),
   `production` (AAB for Play, and APKs per ABI for the website).
4. CI (`.github/workflows/ci.yml`): install with the lockfile
   (`@kiflet/api` and `@kiflet/tokens` from GitHub Packages), lint, type
   check, Jest, the en/am key check, `expo-doctor`; on `main`, an EAS
   Update to `preview`; on a tag, a production build. Dependabot for npm
   and Actions.
5. Design tokens from `@kiflet/tokens` (a copy of its values until
   the package is published), Barlow and Barlow Condensed, the type scale and sizes of `docs/design.md`, section 14.
6. i18n with both languages and the key-parity test.

**Done when** a development build installs on a pilot phone and shows an
empty screen in both themes and both languages.

## M2: the database and the sync engine

Built on 2026-12-24. The moves are one action, `move`, which takes the
status the config names, so a move added on the server needs no release.
The gate below passes against the backend's `main` of that day
(`npm run conformance`), and runs nightly
(`.github/workflows/conformance.yml`). It needs deliveries, so the sending
half of M5's uploads came with it (`src/uploads`). The debug screen opens at
`kiflet://debug`, in every build but the store's. Still to do before M2 is
done: the debug screen used on a pilot phone, with a real signal lost and
found.

The heart of the app, built and tested before most screens. Steps 1 and 3
need nothing from the backend and can start as M1 ends. The rest is built
on `@kiflet/api` once the backend's phase 2 has published it, with the
sync's new response, its refusal codes and `413` in the specification
(its phase 3, a step ahead).

1. The Drizzle schema and its first migration (`docs/architecture.md`,
   section 4), and a test that migrates every past schema.
2. Sign-in (`POST /api/v1/driver/login`: phone, PIN, device ID), the token
   in SecureStore, PIN change and reset by SMS code.
3. The outbox, `effective()`, and the actions (depart, arrive, deliver,
   delay, problem, message, settings) as functions over SQLite, without
   React.
4. The sync engine of `docs/architecture.md`, section 5: building
   requests, gzip, applying responses in one transaction, the cursor,
   `more`, `full` downloads, `removed` with its reasons, `config_etag`, the
   per-load order, the Undo window, backoff with jitter, the lease, every
   error case.
5. The PWA's behaviour ported as tests: `sync.js`'s retry and refusal
   rules, `effective()`, the drafts kept for removed loads, settings that
   follow the driver.
6. A debug screen: sign in, list loads from SQLite, change a status
   offline, send.

**The conformance gate.** The engine runs, nightly in CI, against the
backend's published image (`ghcr.io/kiflet/backend` with the provider
sandbox, at a pinned tag) with the demo data, through the cases of the
backend's `docs/E2E_TEST_GUIDE.md`, section 5: a lost response sent again
(audit R3), a phone clock hours slow (R2), a load cancelled while offline,
a delivery on a reassigned load held for review, a day of positions, a
suspended company. And the feed's own: a load reassigned while offline,
removed with its reason; a cursor the server can't honour, answered with
a full download that keeps items not yet sent and drafts; a response of
exactly the limit, then `more`. M3 and M4 start when it passes.

## M3: screens

Begun on 2026-12-25, in three parts. The first is built: the language,
sign-in, a forgotten PIN, choosing a PIN, and Home with its sending pill,
notices, the office's messages, the paused banner, and the main move with its
Undo. The second is too: a load, reports, and the messages about a load. Of
the third, the menu and its settings, the list of all messages, changing the
PIN, the SMS codes, storage with **Delete everything on this phone**, signing
out, the sending sheet, and **Send it by SMS** in the sheet and on the load's
screen are built, and so are the banners for a paused company and a phone
almost full, and the update screen. Left for later, each with what it needs:
the banners about the location and the battery saver (M4), and the one for a
newer version (M6, when the config says which is recommended). Nothing
answers `426` before M6 either, so until then only the tests and CI's emulator
show the update screen. The ready check moves to M4, since its rows are the
location's permissions. Home and a load leave out the distance to the
drop-off until M4's positions, and the map until there are tiles. "Record
delivery" came with M5's screen.

In the order a driver meets them: sign-in and PIN, Home, a load, report,
messages, menu and settings; then the sending pill and sheet, notices,
banners and the update screen.
As `docs/design.md` describes, with both languages from the start: the
app's own words in `src/i18n`, the words for codes from the config's
`labels` (the backend's phase 3, by M3). With the menu's storage page came
**Delete everything on this phone** and the 30 days another driver's unsent
items are kept (`docs/architecture.md`, section 10).

Each screen is checked side by side with the PWA on the same pilot phone,
with the same demo data: the same information, the same moves, the same
words unless the design changes them.

## M4: GPS in the background, and the field test

1. The recorder writing to SQLite, within the cap of
   `docs/architecture.md`, section 4; the foreground service and its
   notification in both languages.
2. Starting and stopping with the loads and the sharing setting; the
   states (moving, parked, saving) and their intervals from the config.
3. The ready check, with its permission steps, the battery-optimisation
   request, the maker-by-maker guidance, and the reminder after a restart.
4. expo-background-task's sync, about every 15 minutes when nothing is
   recording: it starts the app without its screens.
5. The device block in each sync (`docs/architecture.md`, section 13). The
   backend stores it per device by M6, and is asked to by M4, so the field
   test can be read from the server (`docs/architecture.md`, section 17);
   until then the field test's figures are read on each phone.
6. **Check, on Android 10 to 16:** does a service started on screen, with
   "while using the app", keep recording with the screen off for hours,
   and after the app is swiped away? The answer decides whether the ready
   check asks for "Allow all the time" (`docs/architecture.md`, section 6).

Steps 1 and 2 are built, with the GPS sign, the banner and the page behind
them, and **Share my location** in the menu. CI's emulator (Android 14,
without Google Play services) records with the screen off, parks and drives
on, and goes on after the app is swiped away
(`scripts/record-on-emulator.sh`); no real phone has yet.

**The field test** (gate). Three drivers, three days each, on the four
pilot phone models and their own phones, screens locked as they like:

| Measure | Passes when |
|---|---|
| Minutes moving with a position recorded | 95% or more, on three of the four models |
| Battery over an 8-hour shift | under 15% |
| Data a day | under 10 MB, photos included |
| Positions lost | none: every position recorded reaches the server |

If recording fails on the phones drivers own and the guidance doesn't fix
it, evaluate Transistor Software's react-native-background-geolocation (a
paid licence, with its own native service and per-maker handling) before
the pilot, behind the same `src/location` interface.

## M5: delivery, uploads, push

1. **Record delivery** (`docs/design.md`, section 6): the in-app camera,
   compression, the signature pad, the draft in SQLite and files, the
   place check and reasons, saving in one transaction. Built. CI records one
   on its emulator, with the camera, a finger, the phone turned round and the
   app closed before it is saved; a real camera and a cheap phone's memory are
   for the pilot's phones (M6).
2. **Uploads:** presigned PUTs checked by size and MD5
   (`POST /api/v1/driver/uploads`), and the delivery sent with storage
   keys and each photo's time and place. Built with M2, whose gate needs
   them. Nothing goes inline: that is the PWA's way.
3. **Push:** token registration (`POST /api/v1/driver/push-token`), the
   four kinds of push, a sync on arrival, the right screen on tap, the
   Android channels, and asking to be allowed notifications. Built, and
   silent until M0's Expo and Firebase projects are there. CI's emulator,
   which has no Google Play, taps what a push would have carried; one sent
   by the backend and received on a phone is still to be seen.

## M6: tests, review and the pilot

1. **Maestro flows** (`docs/architecture.md`, section 15) on an emulator
   against the backend's published image with the demo data, nightly, and
   against staging before each release; the upgrade test from the
   previous build.
2. **The parity checklist below,** by hand, on the four pilot phones.
3. **The Amharic review** (audit W1): one native speaker reads the
   backend's catalogue of words for codes (`internal/platform/text`, whole
   after its phase 1) and this app's own words, with the glossary
   (`docs/design.md`, section 13) beside them, as the backend's ROADMAP
   plans; then goes through every screen, the notifications and the help
   pages with two drivers. Changes to the catalogue land in the backend,
   the app's in `src/i18n`, both before the closed test.
4. **Internal testing** (Play's internal track, and the APK): the Kiflet
   team and two drivers, a week of real trips. By then both places the
   update screen sends a driver to are there: the app on Play, and the
   website's page with the APKs (`updateUrls` in `app.config.ts`; its address
   is provisional). The backend asks for no minimum version before that.
5. **Closed testing with the pilot company's drivers,** two to four weeks:
   weak signal, screens locked, a day without data, their own phones.
   With the field test, this is where the backend's ROADMAP has the app
   proven. The office follows each phone's health on the Go dashboard's
   driver page. Watch five deliveries to see how paper proof is done
   today; settle the open questions of `docs/design.md`, section 18.
6. **Play's review:** the foreground service declaration with its video,
   the data safety form, and the background location declaration only if
   M4 showed it's needed. Internal testing needs no review, so this runs
   alongside.

**The pilot's exit gate:** the field test's measures hold for the pilot's
drivers; no delivery lost; no crash affecting more than one driver
unexplained; drivers can do the day of `docs/design.md`, section 16,
without help; the office reports fewer calls to find out where trucks are.

## M7: moving every driver

1. **Production** on Google Play with a staged rollout (10%, then 50%,
   then everyone, a few days apart), and the APKs on the website.
2. **The dashboard shows each driver's app** (PWA or app) and version,
   from the device block (the backend's phase 3, by M6), and the updates
   their phone last reported waiting.
3. **Inviting drivers:** an SMS to drivers still on the PWA with the
   install link; a banner in the PWA asking them to install the app once
   it shows "All sent".
4. **The switch can't strand work.** Signing in to the app signs the PWA
   out, so the backend's sign-in first checks whether the driver's other
   device last reported updates waiting (the two-step sign-in, its phase
   3, by M7). If it did, it answers with their
   number and leaves the other session alone; the app warns
   (`docs/design.md`, section 10) and signs in only when the driver
   confirms. A PWA signed out keeps its outbox and sends it if the driver
   signs in there again.
5. **Removing the PWA:** when no active driver has used it for 30 days,
   Kiflet/backend's phase 6 removes it, with what only it used: inline
   delivery data in the sync and timestamp cursors. The
   `/api/v1/driver/*` operations stay: they are this app's too.

---

## The PWA, module by module

| PWA (`internal/web/static/driver/`) | Here | Notes |
|---|---|---|
| `app.js` | `app/_layout.tsx`, start-up in `src/` | migrations, config, session, sync and location |
| `router.js` | expo-router | |
| `state.js` (`S`) | SQLite (`meta`, `settings`) and small Zustand stores | what the recorder needs can't live in memory |
| `store.js` (IndexedDB) | `src/data` (SQLite, Drizzle) | rows carry `driver_id` |
| `sync.js` | `src/sync`, `src/actions`, `src/domain` | `enqueue`, `effective`, `scheduleSync`, `sync`, `fixForEvent`, `freshFix` |
| `gps.js` | `src/location`, `src/domain` | the same rules, numbers from the config; a foreground service instead of `watchPosition` and the wake lock |
| `api.js` | `src/api` | `@kiflet/api`, version headers, gzip |
| `settings.js` | `src/actions/settings`, the `settings` table | `changeSetting`, `adoptSettings` |
| `signature.js` | `app/(app)/loads/[id]/signature.tsx` | a pad of our own (SVG, PNG) |
| `text.js` | `src/i18n/en.json`, `am.json`; the config's `labels` | `STATUS_AM` and `REASON_AM` move to the backend's catalogue (`internal/platform/text`, its phase 1), and reach the app in `labels` |
| `dom.js` | `src/ui` | |
| `screens/login.js`, `screens/pin.js` | `app/(auth)/` | |
| `screens/list.js` | `app/(app)/index.tsx` | Home |
| `screens/detail.js` | `app/(app)/loads/[id]/index.tsx` | MapLibre instead of Leaflet |
| `screens/deliver.js` | `app/(app)/loads/[id]/deliver.tsx` | the camera inside the app |
| `screens/report.js` | `app/(app)/loads/[id]/report/[kind].tsx` | |
| `screens/message.js` | `app/(app)/loads/[id]/message.tsx`, `app/(app)/messages.tsx` | |
| `screens/menu.js` | `app/(app)/menu/` | |
| `sw.js`, `/driver/build.json` | EAS Update | |
| `manifest.webmanifest`, icons | `app.config.ts`, `assets/` | |
| `app.css`, `fonts/` | `src/ui` theme from `@kiflet/tokens`, `assets/fonts` | |

---

## Parity checklist

From the backend's `docs/E2E_TEST_GUIDE.md`, sections 4 and 5, and the
requirements, on a real phone. Every item passes before production.

**Signing in**

- [ ] Sign in with phone and PIN; choose a new PIN when asked; forgot PIN
      by SMS code.
- [ ] Five wrong PINs lock the account for 15 minutes, and the app says
      until when (audit R1).
- [ ] Signing in on a second phone signs the first out.

**Loads and moves**

- [ ] Loads sorted by priority, then due time; priority and "waiting to
      send" marked.
- [ ] Start trip, I've arrived, back on the road; a delay and a problem
      with reasons, "Other" needing a note.
- [ ] Offline: the pill says No signal; every move still works and shows
      "waiting to send".
- [ ] Weak signal: the pill says so, batches get smaller, nothing is
      lost.
- [ ] Back online: everything sends within seconds of signal.

**Delivery**

- [ ] Recorded offline with a name (suggestions, including people who
      signed before), a signature, up to three photos; the load shows as
      delivered.
- [ ] The draft survives the app being killed with the camera open (audit
      M3), comes back with a message, and Cancel deletes it after asking.
- [ ] Far from the drop-off (500 m pinned, 15 km by town): a warning and a
      reason; the dashboard shows "Location verified" when within range.
- [ ] The dashboard shows the signature and photos.

**Conflicts and notices**

- [ ] A load cancelled or reassigned while the phone was offline: "Not
      applied" notice, the office's version shown.
- [ ] A delivery on a load cancelled meanwhile: held for review on the
      dashboard, never discarded.
- [ ] A resent sync after a lost response gets its first answer, not a
      false "Not applied" (audit R3); a phone clock hours slow is corrected
      (R2).
- [ ] A load reassigned, unassigned or cancelled while the phone was
      offline leaves it with a notice saying why; one with a delivery
      draft or updates not yet sent stays.
- [ ] Notices stay until dismissed, across restarts (audit M4).

**Messages**

- [ ] Office messages arrive, by push and in the app; cancelled and
      reopened say so in the driver's language; the driver's own notes
      don't come back (audit R4).
- [ ] Replies with quick messages reach the dashboard.

**GPS**

- [ ] Recording continues with the screen locked for an hour of driving;
      the dashboard marks no gaps.
- [ ] Parked after 10 minutes within 75 m; moving again after 150 m.
- [ ] Battery saver, chosen and automatic below 20% when not charging:
      a coarse position every 15 minutes.
- [ ] Location sharing paused: the dashboard shows "tracking paused".
- [ ] After a restart, the reminder appears, and recording resumes when
      the app opens.

**The rest**

- [ ] Settings changed on one phone follow the driver to another.
- [ ] Storage under 50 MB free: the warning.
- [ ] A suspended company: the banner, everything saved, a retry every 10
      minutes (audit M5).
- [ ] Opens to Home within 2 s without signal.
- [ ] Below the minimum version: the update screen, and the outbox kept;
      an EAS Update applies on the next start or with no form open.
- [ ] Sign out with updates waiting: the warning; another driver sees
      nothing of the first; the first driver's updates send when they sign
      in again.
- [ ] The SMS fallback: the text from the button changes the status, and
      the confirmation comes back.
- [ ] Amharic throughout; day and night; text at 200%.

---

## Rolling back

- **A bad JavaScript update:** republish the previous update to the
  channel; phones take it on their next start. Database changes only add
  (`docs/architecture.md`, section 4), so the older bundle still opens it.
- **A bad native release:** halt the staged rollout on Play; publish the
  previous code with a higher version code; point the website's APK link
  back to the previous APK.
- **The minimum version** is never raised past a release that turns out
  bad.
- **A driver with a problem:** once the app's sending sheet shows "All
  sent", they sign in to the PWA, which keeps working until M7 ends.

---

## Risks

| Risk | What reduces it |
|---|---|
| Phone makers stopping the location service | foreground service; the ready check and per-maker guidance; the field-test gate on the phones drivers own; the paid library as a fallback; gaps shown on the dashboard |
| Play's review delaying the release | the declarations, video and data safety form prepared in M6 beside the pilot; internal testing needs no review |
| The organization account's D-U-N-S number taking weeks | requested on M0's first day |
| Work lost when a driver switches from the PWA | the PWA's banner waits for "All sent"; the two-step sign-in; the dashboard shows each driver's waiting updates |
| The sync engine behaving differently from the PWA's | its behaviour ported as tests, and the conformance gate against the real backend (M2) |
| Battery drain making drivers turn sharing off | the field test's 15% ceiling; GPS parameters tunable from the server |
| Push not arriving (no Play services, makers' limits) | the timer, the background task, and the backend's SMS copy after 15 minutes |
| The Amharic not reviewed before the pilot | the review is part of M6, before the closed test |
| A mock-location app faking the trail | positions carry Android's mock flag; the server stores it (`tracking_events.mocked`, by M7) and shows it |
| The backend late for a milestone | its phases 1 and 2 before the app needs anything; phase 3 a step ahead of each milestone; M2's local half needs nothing from it |
| A breaking change to the driver's operations | oasdiff in the backend's CI; `426` and the minimum version; the last two releases served; the backend's tests against the previous app version |
| Expo SDK upgrades every few months, Play's yearly target API level, 16 KB pages | one SDK at a time on a schedule, through a preview build |
| Drivers without Google Play, or with little storage | APKs per ABI on the website; a small app; storage shown in the menu |

---

## Done

When every active driver uses this app, the PWA has been removed from
Kiflet/backend, and positions keep coming with screens locked. Then delete
this file's finished parts.
