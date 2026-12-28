# Kiflet mobile: architecture

The driver app: React Native with Expo, Android first, iOS from the same
code when it is wanted. A driver sees their loads, reports departure,
delays, problems and arrival, records the delivery (recipient's name,
signature, photos, place), messages the office, and the phone records the
trip's GPS trail, all of it with or without signal, and with the screen
off.

It holds no business rules. What a driver may do next, the reasons they
can give and the words for the server's codes come from the backend
(`/api/v1/driver/config`); the backend decides every conflict. The whole
system is in
[Kiflet/backend `docs/architecture.md`](https://github.com/Kiflet/backend/blob/main/docs/architecture.md).
This document covers this repository's part: `docs/design.md` is what the
driver sees and does, and `docs/migration.md` is the plan for replacing
today's driver PWA with this app.

Contents:

1. [Where it sits](#1-where-it-sits)
2. [Stack](#2-stack)
3. [Inside the app](#3-inside-the-app)
4. [The local database](#4-the-local-database)
5. [The outbox and the sync](#5-the-outbox-and-the-sync)
6. [GPS](#6-gps)
7. [Proof of delivery, drafts and uploads](#7-proof-of-delivery-drafts-and-uploads)
8. [Push notifications](#8-push-notifications)
9. [Configuration from the server](#9-configuration-from-the-server)
10. [Security and privacy](#10-security-and-privacy)
11. [Updates and versions](#11-updates-and-versions)
12. [Android specifics](#12-android-specifics)
13. [Observability and support](#13-observability-and-support)
14. [Budgets](#14-budgets)
15. [Testing](#15-testing)
16. [Repository layout](#16-repository-layout)
17. [What this needs from the backend](#17-what-this-needs-from-the-backend)

---

## 1. Where it sits

```mermaid
flowchart LR
  subgraph Phone["The driver's phone (Kiflet/mobile)"]
    UI["Screens"]
    DB[("SQLite")]
    FILES[("Photos, signatures,<br/>delivery drafts")]
    LOC["Location task<br/>(foreground service)"]
    SY["Sync engine"]
  end
  subgraph Backend["Kiflet/backend"]
    API["api: /api/v1/driver/*"]
    MQ{{"RabbitMQ: tracking.ingest"}}
  end
  S3[("Garage<br/>files.kiflet.et")]
  TILES["Map tiles<br/>tiles.kiflet.et"]
  PUSH["Expo push → FCM"]

  UI <--> DB
  UI --> FILES
  LOC --> DB
  SY <--> DB
  SY -- "POST /api/v1/driver/sync<br/>(gzip, batched)" --> API
  SY -- "presigned PUT: photos, signatures" --> S3
  UI -. "tiles, only when a map shows" .-> TILES
  API -- "positions" --> MQ
  API -- "new load, message" --> PUSH -. "wakes" .-> SY
```

The backend serves one API, `/api/v1`, to every client, and the driver's
operations are under `/api/v1/driver/*`, where the PWA's are today
(Kiflet/backend `docs/architecture.md`, section 11). Its contract is one
specification, `api/openapi/v1.yaml`, each operation tagged with its
audience (`driver` for this app's), published as `@kiflet/api`
(openapi-typescript and openapi-fetch) with every change merged to the
backend's `main`. The backend's phase 2 publishes it, with the driver's
operations, before this app's sync engine is built (M2), so the app has
no types written by hand. A breaking change to a `driver` operation fails
the backend's CI (oasdiff). A field the app needs is added there first,
then taken here with the package's new version.

### What the app relies on

The API's conventions, the same for every client:

| Convention | What the app does with it |
|---|---|
| Errors: `{ "error": { "code", "message", "fields", "request_id" } }`, `code` in lowercase snake case | chooses its words by `code`; keeps `request_id` in `diag_log`, so support can find the request (section 13) |
| Codes as `{ "code", "label" }`, the label in the reader's language and for the reader's audience | sends `Accept-Language` with the driver's language, and shows the label |
| Enums are open | a status, reason or code the app doesn't know shows with its label, and never fails |
| Times in RFC 3339, in UTC | shown in the company's time zone (`docs/design.md`, section 13) |
| `Idempotency-Key` on every create | sent with a diagnostics report. The sync's items are idempotent by `client_id` instead, and asking to upload the same file again gives the same key |
| `X-Request-Id` on every answer; `429` with `Retry-After` | logged; waits as told |
| What every request from the app carries | `X-App-Version`, `X-App-Build` and `X-App-Platform` (section 11) |

---

## 2. Stack

| Concern | Choice | Why |
|---|---|---|
| Framework | Expo (the newest SDK when the work starts, then one SDK at a time), React Native's New Architecture, TypeScript `strict` | managed native code, EAS builds and updates |
| Navigation | expo-router, one stack | typed routes; deep links from push |
| Local database | expo-sqlite with Drizzle ORM and its migrations | SQL with types; the same schema in the app and in Node tests |
| Reading data | `useLive` (`src/state/phone.tsx`): a read of the database, run again after each change, on expo-sqlite's change listener | screens re-render when the sync engine writes. Not Drizzle's `useLiveQuery`, which follows one table: a load as the driver sees it comes from several. Screens never read the network, so a server-state cache (TanStack Query) has nothing to do |
| App state | Zustand, only for what isn't in SQLite (connectivity, a sync in flight) | |
| Connectivity | @react-native-community/netinfo | |
| Location | expo-location (`next`), as an Android foreground service | GPS with the screen off (section 6) |
| Background work | expo-background-task | a sync about every 15 minutes when no trip is recording |
| Camera | expo-camera, inside the app; expo-image-manipulator | handing over to the system's camera app lets a 2 GB phone kill Kiflet meanwhile (the PWA's drafts exist for that reason) |
| Signature | a small pad of our own on react-native-svg, which also draws the PNG (`toDataURL`) | no WebView: a phone without Google Play keeps the System WebView it was sold with. One finger on a page that doesn't scroll needs no gesture library, and the strokes are drawn at the picture's own size, whatever the screen's |
| Files | expo-file-system | |
| Secrets | expo-secure-store | the token |
| Push | expo-notifications through Expo's push service (FCM on Android) | |
| Maps | MapLibre React Native, with the platform's vector tiles from `tiles.kiflet.et`, in the style the config names (section 9) | no Google Play services or Google key; day and night styles; tiles cached on the phone |
| Languages | i18next with react-i18next, `en` and `am` | |
| Design tokens | `@kiflet/tokens`, published by Kiflet/web | one source for the web's and the app's colours |
| API | `@kiflet/api`: types from openapi-typescript and a client from openapi-fetch, generated from the backend's `api/openapi/v1.yaml` | one contract for the backend and its clients |
| Crash reports | the Sentry SDK, sending to Sentry or to a self-hosted GlitchTip (decided in `docs/migration.md`, M0) | |
| Builds and updates | EAS Build, EAS Update | |
| Tests | Jest (the domain and the sync engine in Node, on better-sqlite3), React Native Testing Library, Maestro | section 15 |

Left out on purpose: TanStack Query (nothing on a screen comes from the
network), react-native-signature-canvas (a WebView), react-native-maps
(Google Maps needs Play services and a billed key), NativeWind (a dozen
screens don't need a styling compiler; `StyleSheet` and the tokens do).

---

## 3. Inside the app

```mermaid
flowchart TB
  subgraph Screens["app/ (expo-router)"]
    S1["Home, a load, delivery,<br/>report, messages, menu"]
  end
  subgraph Core["src/ (no React)"]
    ACT["actions: depart, arrive, deliver,<br/>report, message, change a setting"]
    DOM["domain: effective(), what the<br/>config offers, distance, GPS intervals"]
    SYNC["sync engine"]
    GPS["location rules"]
    UPL["uploads"]
  end
  DB[("SQLite")]
  FILES[("files")]
  TASK["recorder<br/>(goes on without screens)"]

  S1 -- "live queries" --> DB
  S1 -- "do" --> ACT -- "one transaction:<br/>new state + outbox row" --> DB
  S1 --> DOM
  ACT --> FILES
  TASK --> GPS --> DB
  TASK -. "asks for a sync" .-> SYNC
  SYNC <--> DB
  SYNC --> UPL --> FILES
```

- **Screens read only SQLite**, through `effective()`: the server's copy
  of each load with the driver's changes not yet confirmed applied on top,
  and a "waiting to send" mark. This is the PWA's `effective()` in
  `sync.js`.
- **Every action writes locally first**: the new state and an outbox row
  in one SQLite transaction, then it asks the sync engine to run soon. The
  screen updates at once, signal or not.
- **The core runs in Node.** `src/domain`, `src/data`, `src/sync`,
  `src/actions` and the location rules import no React and no Expo module
  directly; the platform pieces (database, clock, network, files) come in
  through small interfaces. So the parts that must not break are tested
  in Jest without a phone (section 15).
- **Without screens.** The recorder starts with the app, not with its
  screens: swiped away while it records a trip, the app goes on without
  them, and has new ones when it is opened again (`openPhone`). Android
  also starts the app's JavaScript without its UI, for the sync of
  expo-background-task. So nothing the recorder or the sync engine needs
  may live only in memory: SQLite holds the outbox, the cursor, the
  backoff, the active load, where the trip is and the settings. Two
  runtimes can be alive at once, so the sync engine takes a lease in
  SQLite before it runs (section 5).
- **Timers off screen.** React Native stops JavaScript's timers while the
  app is off screen. What must go on there, the sync and a request's time
  limit, uses `after` (`src/domain/timers.ts`), and each position that
  comes rings what is due (`ringDue`).

---

## 4. The local database

Drizzle schema in `src/data/schema.ts`; migrations run at start, before
any screen (`src/data/migrate.ts`; `PRAGMA user_version` counts them). The
database is in WAL mode, so a screen can read while a sync writes, and every
transaction that writes takes the lock as it begins, since the location
task's runtime may write too.

| Table | Main columns | Notes |
|---|---|---|
| `shipments` | `driver_id`, `id`, `tracking_number`, `ref`, `status`, `status_reason`, `priority`, `eta`, `delivered_at`, `updated_at`, `removed_reason`, `json` | the server's copy, replaced whole when a sync brings the load. Columns only for what the app filters, sorts or changes; everything else (the places, the people, the cargo) is read from `json`, the server's whole object, typed by `@kiflet/api`, so it is stored once and a new server field needs no migration. A load taken away that has a draft or items not yet sent stays, with the reason in `removed_reason`, until they are gone. Keyed by driver and load: a load can pass between two drivers who share a phone |
| `outbox` | `seq` (insertion order), `client_id` (UUID, unique), `driver_id`, `kind` (`status`, `pod`, `message`), `shipment_id`, `payload` (JSON), `recorded_at`, `send_after`, `attempts`, `last_error`, `sms` (whether the driver opened a text for the move, or declined to) | sent in `seq` order per load (section 5); a move waits until `send_after`, 5 s, for the driver's Undo (`docs/design.md`, section 5); deleted when the server has answered for good |
| `positions` | `seq`, `client_id`, `driver_id`, `shipment_id`, `lat`, `lng`, `accuracy_m`, `speed_kph`, `heading`, `battery`, `mocked`, `recorded_at` | sent in batches; deleted when accepted; capped (below) |
| `files` | `id`, `driver_id`, `owner` (a draft, or an outbox `client_id`), `kind` (`photo`, `signature`), `uri`, `bytes`, `md5`, `taken_at`, `lat`, `lng`, `storage_key`, `state` (`local`, `uploading`, `uploaded`) | a delivery in the outbox waits until its files are uploaded; a photo keeps when and where it was taken (AC-021.3, AC-021.4) |
| `drafts` | `shipment_id`, `driver_id`, `form` (JSON), `updated_at` | a delivery being recorded (`docs/design.md`, section 6) |
| `messages` | `driver_id`, `id`, `shipment_id`, `tracking_number`, `kind`, `from`, `body`, `note`, `at`, `seen_at` | from the office, and the driver's own once confirmed; the newest 100 |
| `notices` | `id` (the refused item's `client_id`, or the removed load), `driver_id`, `shipment_ref`, `kind` (`refusal`, `removal`), `code`, `message`, `at` | shown until dismissed, across restarts |
| `settings` | `driver_id`, `key`, `value`, `changed_at`, `confirmed` | language, battery saver, vibrate on messages, share location; a change waits for the next sync |
| `meta` | `key`, `value` | each driver's cursor and last sync, the server time offset, the driver's profile, the server's config and its ETag, device ID, the sync lease, the server-object schema version |
| `diag_log` | `seq`, `at`, `kind`, `detail` | the last 500 events (syncs, errors, permission and service changes), with no customer data (section 13) |
| `usage` | `day`, `bytes_up`, `bytes_down` | data used by the app, shown in the menu |

Rules:

- **One action, one transaction:** the state change, the outbox row and
  any `files` rows commit together or not at all.
- **Everything belongs to a driver.** Rows carry `driver_id`. Another
  driver signing in on the phone sees nothing of the last one's work,
  and the last driver's unsent items stay, hidden, until they sign in
  again (section 10).
- **Space:** delivered and cancelled loads, and their messages, are
  deleted 7 days after they finish; files as soon as the server confirms
  the delivery. Positions are capped at 20,000 rows (two weeks at one a
  minute, about 3 MB); past that the older half is thinned to one every 5
  minutes, and the thinning is logged. Once that half is thinned already,
  its oldest are over a month old, which the server refuses: they go. The menu
  shows the space used, as the PWA's does.
- **Migrations are additive:** new tables and new nullable columns only.
  An EAS Update can be rolled back to a bundle older than a migration that
  has already run, and that bundle must still open the database (section
  11). A column or table is removed in two releases: stop using it, then
  drop it.

---

## 5. The outbox and the sync

One operation, `POST /api/v1/driver/sync`, the one the PWA uses today,
sends what the phone recorded and brings back what changed since the
phone's last sync (Kiflet/backend `docs/architecture.md`, section 11, "The
driver sync"). The write side is today's (`internal/service/sync.go`): one
request with many items, each idempotent by its `client_id`, the phone's
clock corrected, the office's decision winning over a move made offline,
a delivery never thrown away. What comes back is new: the backend's phase
1 keeps a change feed per driver, so a sync brings only what changed, and
none can be missed (its audit of 2026-11-19, D1).

- **Request:** `device_time`; the device block (today's `device_id`,
  `app_version`, `battery`, `pending`, `storage_kb`, `tracking_paused` and
  `power_saving`, with what section 13 adds); the settings changed on the
  phone since the server last confirmed them; `since`, the cursor of the
  last sync; and the items: status moves, deliveries with the storage keys
  of their files, messages and positions, each with its `client_id`. The
  field names are the specification's.
- **Server limits per request:** 200 status moves, 20 deliveries, 100
  messages and 5,000 positions. What is beyond gets no answer and is sent
  again next time; the app stays under them. The server applies moves and
  deliveries in the order they happened, after correcting the phone's
  clock by the difference between `device_time` and its own.
- **Response:**

  | Field | What it holds | What the app does |
  |---|---|---|
  | `results` | one per item: `ok`, or refused, with `retry` when it should be sent again, a stable `code` and the driver's words | below, "Applying a response" |
  | `locations_stored` | how many positions were taken | deletes those sent |
  | `shipments` | each load that changed since the cursor, whole, as it is now | replaces its copy |
  | `removed` | each load taken off the phone, with its reason: `reassigned`, `unassigned` or `cancelled` | deletes it, unless it has a delivery draft or items not yet sent, and says why (`docs/design.md`, section 9) |
  | `messages` | new messages from the office, and broadcasts | stores them, and notifies |
  | `driver` | the profile and settings, when they changed | adopts them |
  | `config_etag` | the config's current `ETag` | fetches the config again when it differs from its own (section 9) |
  | `cursor` | an opaque string | sends it back as `since` next time |
  | `full` | a full download: the loads in it are all the driver should hold | replaces its loads (below) |
  | `more` | there is more | syncs again at once |
  | `server_time` | the server's clock | corrects the times it shows (`docs/design.md`, section 13) |

  `removed_shipment_ids`, the removed loads' IDs alone, is for the PWA;
  the app reads `removed`.

### What always holds

1. An item leaves the outbox only when the server has answered for it:
   accepted, or refused for good (`retry: false`), which leaves a notice
   for the driver.
2. A load's items go in the order they were recorded (`seq`, never the
   clock). An item never overtakes an earlier one of the same load that is
   still waiting: a delivery whose photos are still uploading holds back
   that load's later messages. Other loads' items go on.
3. Every item has a `client_id`, and the server ignores one it has
   already applied, so sending twice after a lost response is harmless.
4. A response is applied in one SQLite transaction.
5. The cursor is opaque: stored and sent back, never read.
6. The engine keeps nothing in memory between runs; SQLite is its state.
7. A status move is not sent before its `send_after` (5 s, the driver's
   Undo); the same load's later items wait behind it, by rule 2. One whose
   `send_after` is further off than the Undo lasts goes too: the phone's
   clock was set back since.
8. An item's `recorded_at` is later than that of the load's items still
   waiting, even when the clock was set back between them: the server
   applies a request's moves by their times.

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Scheduled: action, timer, network back,<br/>app shown, push, recorder
  Scheduled --> Running: lease taken
  Scheduled --> Idle: lease held elsewhere
  Running --> Uploading: a delivery's files<br/>not uploaded
  Uploading --> Sending
  Running --> Sending
  Sending --> Applying: 200
  Applying --> Scheduled: more, or items left
  Applying --> Idle: nothing left
  Sending --> Backoff: no network, timeout, 5xx, 429
  Backoff --> Scheduled: delay over, or network back
  Sending --> SignedOut: 401
  Sending --> Paused: 403 company suspended
  Paused --> Scheduled: every 10 minutes
  Sending --> UpdateRequired: 426
```

### When it runs

- Under a second after an action (800 ms, as the PWA's `scheduleSync(800)`);
  for a status move, as its 5-second Undo ends.
- Every 60 s while the app is on screen; every 5 minutes in battery saver.
- When the network comes back, and when the app comes to the screen.
- When a push arrives.
- Off screen while a trip records, as on it: each position rings the
  timer of a sync that is due (section 3), so within a minute of its time
  on the road, and 5 when parked. The recorder never sends anything itself.
- From expo-background-task, about every 15 minutes as Android allows,
  when nothing is recording.
- Again at once while the response says `more` or items are left.

### Building a request

1. **Uploads first:** a delivery whose files aren't uploaded gets them
   uploaded (section 7). One that can't be uploaded stays, and holds back
   only its own load.
2. **The items:** statuses, deliveries and messages in `seq` order under
   rule 2; settings changed since the server last confirmed them; `since`;
   the `device` block; `device_time` taken as the request is built.
3. **Positions:** oldest first, 2,000 a request, 500 on a weak signal, so
   each round trip stays short; a phone back from a day without signal
   sends them over several syncs.
4. **Size:** gzip; under the server's limits. A `413` halves every batch
   and tries again.
5. **One run, many round trips:** a run goes on until nothing is left to
   send or take, at most 50 round trips, then asks to be run again.
6. **No files inline:** a delivery carries the storage keys of its files,
   uploaded first (section 7). Inline photos are the PWA's way, accepted
   until the PWA goes (the backend's phase 6).
7. **Timeouts:** 60 s, 90 s for a file; the server allows 4 minutes, so it
   never cuts a request the app is still waiting for (audit M8).

### Applying a response, in one transaction

1. **Results:** accepted, delete the item. Refused for good (`retry`
   false), delete it and add a notice worded by its `code` (the table
   below), or with the words that came with it for a code the app doesn't
   know. Refused with `retry`, keep it, count the attempt and store the
   error.
2. **Positions sent:** delete them; the server stored them or refused
   them for good.
3. **Loads:** replace those in `shipments`. Delete those in `removed`, with
   their messages, but keep a load that still has a delivery draft or
   items not yet sent (`docs/design.md`, section 9); the removal's reason
   words the driver's notice.
4. **A full download** (`full: true`): the loads in it are all this driver
   should hold, so any other load of theirs on the phone is deleted, with
   the same exception for drafts and items not yet sent.
5. **Messages:** insert the new ones; notify or vibrate for those from the
   office, by the driver's setting.
6. **Profile and settings:** take the server's value for each setting not
   changed on the phone since (the PWA's `adoptSettings`).
7. **Cursor, last sync, server time offset;** and when `config_etag`
   differs from the one stored, the config is fetched again once the
   transaction has committed.

**Refused items** carry one of the backend's stable codes:

| Code | Meaning | Retry | The driver sees (`docs/design.md`, section 9) |
|---|---|---|---|
| `cancelled` | the office cancelled the load | no | "Not applied: the office cancelled …" |
| `reassigned` | the load is another driver's now | no | "Not applied: … is another driver's now" |
| `stale` | the office changed the load after the move was made, and its decision stands | no | "Not applied: … had already changed" |
| `held_for_review` | the delivery is kept, for the office to review | no | "Your delivery for … is with the office to check" |
| `not_found` | no such load for this driver | no | "Not applied: … is no longer yours" |
| `invalid` | the item can't be read | no | "Not applied", with the words that came with it; logged |
| `files_missing` | the storage doesn't have the delivery's photos or signature | yes | nothing: they are uploaded again, then the delivery is sent |
| `server_error` | the server failed | yes | nothing: it is sent again |

### Errors

| What happens | What it means | What the app does |
|---|---|---|
| No connection, or a timeout | no signal, or the server can't be reached | keeps everything; backs off; the pill says **No signal** or **Server not reachable** |
| A round trip over 10 s, or repeated failures while the phone says it's online | weak signal | the pill says **Weak signal**; smaller batches |
| `401`, or `403` with another code than the next row's | signed out elsewhere, PIN reset, token expired; the driver deactivated | deletes the token; hides this driver's loads and messages; keeps the outbox and drafts; the sign-in screen says how many updates wait |
| `403` with code `tenant_suspended` | the company's account is paused | keeps everything; a banner; tries again every 10 minutes |
| `413` | request too big | halves the batches and tries again |
| `426` `app_too_old` | this version is too old | the update screen; keeps everything |
| `429` | too many requests | waits for `Retry-After` |
| `5xx` | the server failed | backs off |
| any answer without one of Kiflet's codes, or a `200` that isn't JSON | not Kiflet: a proxy, or a Wi-Fi's sign-in page | as no answer. It never signs the driver out |

**Backoff:** 30 s, 1, 2, 5 and 10 minutes, then every 10, each ±20% at
random so phones that lost signal together don't come back together (the
burst the backend's architecture plans for). A success, or the network
coming back, resets it.

**Concurrency:** the engine takes a lease in `meta` (the runtime's ID and
an expiry two minutes ahead), renews it while it runs, and skips the run
when another runtime holds it.

**Conflicts:** the server is the judge. When it refuses an item (the
office cancelled the load while the phone was offline), the result says
why; the app drops the item, takes the server's copy of the load and tells
the driver in plain words (`docs/design.md`, section 9). Section 5 of the
backend's `docs/E2E_TEST_GUIDE.md` applies unchanged.

**Full download:** the server answers with one (`full: true`) when the
cursor is missing, can't be read, is another driver's, or is older than
the 30 days its feed keeps. It holds the active loads, those finished in
the last 7 days, the recent messages and the profile. The app asks for one
by sending no cursor: when a driver signs in on the phone for the first
time, when the driver clears saved data, and when the app's
`SERVER_SCHEMA` constant changes (a release that reads fields the stored
objects don't have, as the PWA does on a new `VERSION`). Each driver on
the phone has a cursor of their own.

---

## 6. GPS

The rules are today's (`static/driver/gps.js` in the backend). Their
numbers come from the server's config (section 9), with these defaults,
so they can be tuned after the pilot without a release:

| Situation | Positions | Accuracy asked |
|---|---|---|
| Moving | one a minute once the truck has moved over 75 m; at least one every 5 minutes | high |
| Parked: within 75 m for 10 minutes | the GPS off; a balanced fix every 5 minutes; over 150 m away means moving again | balanced (network) |
| Battery saver: chosen, or under 20% and not charging | one every 15 minutes; parked checks every 15 | balanced; fixes up to 3 km accepted |
| No load assigned or on the road, location sharing off, or signed out | nothing; the service stops | |

A load counts while the config has a move left for its status: before the
phone has the config, nothing is recorded.

Fixes vaguer than 500 m (3 km in battery saver) are dropped. Each position
records whether Android marked it as coming from a mock-location app; the
server stores the mark (`tracking_events.mocked`) and shows it to the
office (the backend's phase 3, by M7).

### How it runs

- `src/location/recorder.ts` decides: whether there is a trip to record,
  with which load, and what to ask of the phone. It looks again after each
  fix, after each change of the database and when the app comes to the
  screen. `src/platform/location.ts` is the only file that knows
  expo-location.
- **expo-location's newer API** (`expo-location/next`): a **foreground
  service** with its notification ("Kiflet is recording your trip"), so
  Android doesn't stop it with the screen off, and a watch on the position
  within it. Changing state (moving, parked, saving) changes what the
  watch asks for, off screen too. The older API,
  `startLocationUpdatesAsync`, can't: it refuses to start again with a
  service while the app is off screen, so a truck that parked with the
  phone locked would not be recorded exactly when it drove on. The newer
  one is still a beta and may change with an Expo SDK, hence the one file.
- The recorder only writes positions to SQLite, tagged with the load on
  the road (or the one assigned), as today. It never calls the network; it
  only rings the sync's timer (section 3).
- **Times** are by the phone's clock, as every other time the phone
  records, since the server puts right what that clock is wrong by. A
  fix's own time is by the satellites', which is right already, so only
  its age is taken from it. A fix over a minute old isn't where the truck
  is, and is dropped.
- A move the driver makes goes with where the truck was last seen, if that
  was within 10 minutes and they share their location.
- **Starts** when a load is assigned or on the road, sharing is on, and
  the app is on screen: Android lets an app with "while using the app"
  permission start a location service only then. In practice that is
  opening the app or tapping **Start trip**, which is when it's needed.
- **Stops** when no load is assigned or on the road, when the driver
  turns sharing off, and at sign-out.

### Permissions

1. **Precise location, "while using the app"**: needed to record, asked on
   the ready check (`docs/design.md`, section 10) with an explanation
   first.
2. With the service started while the app is on screen, Android keeps
   that permission's access with the screen off, so recording needs no
   more. Migration step M4 checks this on Android 10 to 16 with
   expo-location; if expo-location will not start its service without
   background permission, the app asks for it as in 3.
3. **"Allow all the time"** (background location): asked only if M4
   shows recording stops without it, for example when Android restarts
   the service. It brings Play's background-location declaration and
   video, which is why it is not asked by default.
4. **Notifications** (Android 13 and later): for the trip's notification
   and the office's messages.
5. **Battery optimisation:** guidance to exempt Kiflet, by phone maker
   (section 12).

### What the phone may do, and what the app does

| Event | Effect | What the app does |
|---|---|---|
| The app is swiped away | the service keeps running on most phones; some makers stop it | the trip notification stays as long as it runs; the next sync reports whether it was running |
| The maker's battery manager kills the app | recording stops | on the next start the app sees the gap (the last position's age) and shows the battery guidance; the device block reports it |
| The phone restarts | recording stops | a notification after boot: "Open Kiflet to keep recording your trip" (a config plugin, `plugins/boot-reminder`) |
| Location turned off in quick settings | no fixes | the service stays, so that recording goes on by itself once it is on, without opening Kiflet (on a phone without Google Play services, if it was recording before); Home shows a banner with a button to turn it on, and the notification says so, at the next look |
| Permission lowered in settings | recording can't start | the ready check opens on the next start |
| Doze | location keeps coming to a foreground service; the network may be held back | positions wait in SQLite; the next sync sends them |
| Storage nearly full | under 50 MB free, looked at with each sync and when the app is opened | a banner; positions thinned (section 4) |
| Storage full | SQLite can't write, nor open its database | what is tapped says that it wasn't saved; at the start, a page that says what to do, and that opens the app once there is room (`openPhone`, `src/ui/Start.tsx`) |

The backend draws gaps honestly: if the phone was quiet over 20 minutes
while the truck moved, the trail shows a dashed line with how long
(Kiflet/backend PR #46). The app's job is to keep those gaps rare, and to
report why one happened (section 13).

---

## 7. Proof of delivery, drafts and uploads

1. The driver enters who received the load (and their phone, optional),
   takes up to `max_photos` photos (3 today), the receiver signs, and the
   driver may add notes (`docs/design.md`, section 6).
2. **The draft** is saved as the form changes (400 ms after the last
   change, and at once when the app leaves the screen): a `drafts` row, and
   the files under `documentDirectory/drafts/<shipment>/`. Each screen writes
   only what it changed, so the form and the signature pad above it don't undo
   each other's work. It survives the app being killed, the phone restarting
   and the load being taken away. **Cancel** throws it away; going back keeps
   it.
3. **Photos** are taken inside the app, resized to `photo_max_px` on the
   long side (1280 by default) at JPEG quality `photo_quality` (0.6), about
   150 KB each, without EXIF (the place and time are recorded
   separately). The PWA's 800 × 600 at 0.72 is smaller but too small to
   read a waybill's stamp; the server's config sets the trade-off and can
   change it without a release. Each photo keeps the time it was taken and
   the fix at that moment (AC-021.3, AC-021.4), sent with the delivery.
   The camera is asked for a picture a little larger than that, not its
   largest: 48 megapixels in memory would close the app on a 2 GB phone.
   The **signature** is a PNG with a transparent background, at most
   1000 px wide (PNG only, as the server accepts since audit S4).
4. **The location check:** a fresh fix (10 s; a fix up to 10 minutes old
   is accepted, as `fixForEvent` does), compared with the drop-off. A driver
   who paused sharing isn't looked for, and the delivery goes without a place.
   Further than `tolerance_m`, the driver chooses a reason from
   `location_reasons`; "Other" needs a note.
5. **Saving** is one transaction: the load becomes delivered locally, a
   `pod` outbox row is written, the draft's files are handed to it, and the
   draft is deleted.
6. **Uploads:** `POST /api/v1/driver/uploads` sends each file's kind, size
   and MD5, and gets back a storage key and a presigned PUT URL for each, to
   Garage at `files.kiflet.et`. The same file gets the same key when asked
   for again, and the answer says when the storage has it already. The keys are
   bound to the driver and their company, and storage checks each upload
   by its size and MD5, so it refuses a damaged file. Each file is PUT
   whole (they are small) and retried with the sync's backoff; the `files`
   table's `state` lets the queue go on after a restart.
7. The delivery is sent in a sync with its keys and each photo's time and
   place, which the server keeps per file (`pod_media`). When the server
   confirms it, the outbox row and the files are deleted.

The backend's uploads were ready before this screen was built, so the app
never sends files inline: that is the PWA's way,
accepted until the PWA goes.

---

## 8. Push notifications

- **Registering** (`src/push/register.ts`): after the first sync of each
  sign-in, and once a day after that, the app asks Expo for its push token
  and sends it with `POST /api/v1/driver/push-token` (token, platform, the
  sync's device ID). The server keeps it for that sign-in alone. Once a day
  covers a token that has changed, and one the server let go of because Google
  said the phone was gone. When it can't be told, the app tries again 15
  minutes later, and notes why in the diagnostics, without the token.
- **What a push carries:** its type (`load_assigned`, `load_changed`,
  `load_cancelled`, `message`), the load's ID and reference, and a short
  text with no customer name or phone (it may show on a locked screen).
  The app syncs to get the content, so nothing is lost when a push is.
- **Received while the app is on screen:** shown too, and the app syncs at
  once. Off screen, Android shows it without telling the app, which syncs when
  it is opened.
- **Tapped** (`src/push/push.ts`, `src/ui/useTaps.ts`): opens the load or its
  messages, with Home underneath; Home alone for a cancelled load, whose
  notice is there. A load the phone doesn't have yet is "Getting load 7K3M…"
  until the sync brings it. A tap counts once, though Android brings it again
  to an app opened from the recent ones. Nobody signed in, a PIN to choose or
  an update to get comes before what was tapped.
- **Taken away** when the app comes to the screen, since Home says the same,
  and when the driver leaves the phone.
- **Channels** (Android), named in the driver's language: New work (`work`,
  high), Messages (`messages`, high), Your account (`app`, default: signing in
  again). The server names the first two; without its channel a push isn't
  shown. The trip's (low, ongoing) is expo-location's, which names it after the
  app. Android lets an app say how a channel vibrates only when it makes it, so
  the **Vibrate** setting is about what the app does itself, and a push's
  vibration is changed in Android's settings.
- **Allowed or not:** Android 13 and later show none until the driver allows
  it. Home has a banner with **Allow**, which asks, or opens Android's settings
  once Android asks no more.
- **What it needs:** a project at Expo and one at Firebase
  (`docs/migration.md`, M0), named to the build by `KIFLET_EXPO_PROJECT` and
  `GOOGLE_SERVICES_JSON` (README.md). A build without them registers nothing
  and gets no pushes; all else works.
- **Phones without Google Play services** never receive a push. The
  60-second sync while the app is open, the background task, and the
  backend's text to a driver whose app hasn't synced for 15 minutes cover
  them.

---

## 9. Configuration from the server

`GET /api/v1/driver/config` is fetched at start, and again when a sync's
`config_etag` differs from the `ETag` the app holds. It is kept in `meta`,
so the app works offline with the last copy, words included. A field
missing or not valid falls back to the app's built-in default (the PWA's
values), and the problem is logged.

Fields today: `app_name`, `version`, `sms_number`, `statuses`,
`transitions` (what a driver may change each status to), `pod_from`
(statuses a delivery can be recorded from), `delay_reasons`,
`issue_reasons`, `location_reasons`, `max_photos`, `tile_url`,
`tile_credit`.

Added by the backend's phase 3, each before the milestone that needs it
(section 17). The names are this plan's; the specification fixes them.

| Field | What for | By |
|---|---|---|
| `labels` | the driver's words for every code (statuses, reasons, moves such as "Start trip", refusal and removal codes) in English and Amharic, from the backend's one catalogue (`internal/platform/text`), so a reason added on the server reads right on phones that haven't updated. The backend's phase 1 moves the PWA's own Amharic for them (`STATUS_AM`, `REASON_AM` in `text.js`) into that catalogue | M3 |
| `transitions`, ordered | the first move listed for a status is the one shown as the main button | M3 |
| the config's `ETag` | fetching it again only when it changed | M3 |
| `gps` | the numbers in section 6's table | M4 |
| `photo_max_px`, `photo_quality` | section 7 | M4 |
| `sync_interval_s`, `sync_interval_saving_s` | section 5 | M4 |
| `sms_commands`, `sms_fallback_after` | the text a driver can send for each move without data (`ET {ref} 1` and so on), and how long without data before the app offers it (15 minutes), for the one-tap SMS (`docs/design.md`, section 5) | M4 |
| `map_styles` | the map's style URLs, one for day and one for night, replacing `tile_url` for MapLibre | M4 |
| `min_app_version`, `recommended_app_version`, for each platform | the update screen and banner (section 11) | M6 |

The buttons on a load's screen come from `transitions` for its effective
status. The app has no list of statuses of its own: the API's enums are
open, so a status it doesn't know shows with the server's label and offers
what `transitions` says.

**The map** comes from `tiles.kiflet.et`: the platform's vector tiles, an
extract of Ethiopia and the Djibouti corridor rebuilt monthly from
OpenStreetMap, in day and night styles built from `@kiflet/tokens`, and
cached a day on the phone. The backend serves them from its phase 5,
before Kiflet/web's wave 5. Until the config names a style, the load
screen shows distance and direction only, as the PWA does offline. A
style can be raster or vector, so moving to `tiles.kiflet.et` needs no
release.

---

## 10. Security and privacy

- **The token** (from phone and PIN) lives in expo-secure-store, never in
  SQLite, logs or crash reports. One per device, revocable from the
  dashboard (the driver's page). Signing in on another phone signs this
  one out, as today; from M7, when this phone last reported updates
  waiting, only once the driver confirms (the two-step sign-in,
  `docs/migration.md`, M7).
- **Signed out** (a `401`, or **Sign out** in the menu): the token is
  deleted, and this driver's loads, messages and customers' details are
  hidden. Their unsent items and delivery drafts stay, hidden, and are
  sent when the same driver signs in again. A different driver signing in
  gets an empty app; the first driver's unsent items are kept 30 days,
  then deleted, and the deletion is logged. The days are counted by the
  server's clock, from the other driver's first sync: a phone's own may be
  years off after a flat battery. **Delete everything on this
  phone** (menu, storage) removes them sooner, after a second confirmation
  that says how many deliveries would be lost. The database's file is then
  written anew (`VACUUM`), since deleted rows stay in it, and a sync that was
  running stops without saving its answer.
- **Customers' names and phone numbers** are in SQLite only: not in logs,
  crash reports, diagnostics, or notifications on the lock screen.
- **No cloud backup:** `android:allowBackup` is off, so the database
  isn't copied to Google Drive or to a new phone.
- **Photos** stay in the app's private storage, never the gallery.
- **HTTPS only** (`usesCleartextTraffic` off).
- **Not done, on purpose:** an encrypted database (SQLCipher adds about
  3 MB; the app's sandbox and Android's file encryption cover a lost
  phone that is locked; revisit if a customer asks), and certificate
  pinning (certificates rotate, and a mistake would strand every phone).

---

## 11. Updates and versions

- **EAS Update** carries JavaScript changes to phones without the store.
  An update downloads in the background and applies when the app next
  starts, or when the driver comes back to it with no form open, as the
  PWA's service worker does; never in the middle of a delivery. Native
  changes (permissions, SDK upgrades, native modules) need a store
  release.
- **Runtime versions** come from Expo's fingerprint, so an update never
  reaches a binary it doesn't fit.
- **Channels:** `preview` (internal testers) and `production`. A
  production update goes to 10% of phones first, and to everyone after a
  day without new crashes. Rolling back is republishing the previous
  update.
- **An update changes the database only by adding** (section 4), so a
  rollback can always open it.
- **Every request carries** `X-App-Version`, `X-App-Build` and
  `X-App-Platform`. Below the minimum version for its platform the backend
  answers `426` `app_too_old`, and the app shows the update screen with the
  Play and website links while keeping everything waiting. The phone notes
  which version was refused (`too_old`, `src/data/version.ts`), at the
  sign-in as in a sync: an updated app opens to work at once, without a
  signal too, and an answer that isn't a `426` clears it. Below the
  recommended version, a banner. Both versions come in the config (the
  backend's phase 3, by M6), and the banner with them.
- **The backend serves the app versions still on phones:** the last two
  releases, or 90 days, whichever is longer. Its CI fails a breaking
  change to a `driver` operation (oasdiff), and it tests against the
  previous app version.
- **Distribution:** Google Play (internal, closed, then production with a
  staged rollout), and a signed APK on the website for phones without
  Play, built per ABI (`arm64-v8a`, `armeabi-v7a`) to stay small. An APK
  install can't update itself: its update screen links to the website.
  iOS through TestFlight and the App Store when wanted.

---

## 12. Android specifics

| Permission | Asked | Why |
|---|---|---|
| `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` | ready check, after an explanation | the trail and the delivery's place |
| `ACCESS_BACKGROUND_LOCATION` | only if step M4 shows it's needed (section 6) | recording after Android restarts the service |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION` | manifest | the recording service, of type `location` |
| `POST_NOTIFICATIONS` (Android 13+) | Home's banner, and the ready check | the trip's notification, messages |
| `CAMERA` | the first photo | proof of delivery |
| `RECEIVE_BOOT_COMPLETED` | manifest | the reminder after a restart |
| `VIBRATE`, `INTERNET` | manifest | a tap felt, a message from the office; the sync |

Libraries add a few of their own that Android grants without asking
(network state, staying awake for a push, the number on the icon). What a
library adds and the app doesn't use is blocked in `app.config.ts`: the
microphone, shared storage, the fingerprint, the Wi-Fi's state (NetInfo's).
`scripts/check-manifest.mjs` lists them, and CI fails an APK that asks for
anything else.

- **Target and minimum SDK:** target the API level Google Play requires
  (it rises each August); minimum, Expo's (Android 7). Test on Android 9
  and up; most cheap phones on the road today run 10 to 14.
- **16 KB memory pages:** Play requires apps targeting Android 15 and later
  to run on them, so Expo's SDK and every native library must support
  them; checked at each upgrade.
- **ABIs:** `arm64-v8a` and `armeabi-v7a`. Many cheap phones run 32-bit
  Android Go.
- **Phone makers that stop background apps:**

  | Maker (system) | What the driver changes |
  |---|---|
  | Tecno (HiOS), Infinix (XOS), Itel | allow auto-start; battery: "no restrictions" or "allow background activity" |
  | Xiaomi, Redmi (MIUI, HyperOS) | autostart on; battery saver: "no restrictions" |
  | Samsung (One UI) | battery: "unrestricted"; take Kiflet off "sleeping apps" |
  | Others | Android's battery optimisation: "don't optimise" |

  The ready check opens the right settings screen where Android allows
  it and shows the steps where it doesn't (dontkillmyapp.com keeps them
  current). The pilot confirms them on the phones drivers own.
- **Play Console:** an organization account, which needs a D-U-N-S number
  (and is exempt from the closed test with 12 testers over 14 days that
  new personal accounts must run before production); the foreground
  service declaration (type `location`) with a short video; the background
  location declaration, only if section 6's point 3 applies; the data
  safety form (location; photos; the names and phone numbers of the
  company's customers).

---

## 13. Observability and support

- **Crash reports** through the Sentry SDK, tagged with the release and
  the update's ID, with names, phone numbers, addresses and coordinates
  scrubbed before they leave the phone. Breadcrumbs come from `diag_log`'s
  event kinds, never from screen contents.
- **The device block,** sent with each sync: app version, build and
  update ID; OS version and model; location permission (precise or not,
  while using or always), notifications allowed, battery optimisation
  exempt or not; whether the recording service is running and the age of
  its last fix; positions waiting and the oldest waiting item's age; data
  used today. The backend stores it per device (`driver_devices`), with
  which app it is, and shows it on the driver's page, so the office can
  see why a trail has gaps; it raises an alert when recording has stopped
  on a load that is on the road (its phase 3, by M6). For the pilot, that
  page is the Go dashboard's.
- **Diagnostics:** Menu → Help → **Send a report** posts `diag_log` and the
  device block to `POST /api/v1/driver/diagnostics`, with an
  `Idempotency-Key` and no customer data, for support to read on the
  driver's page. The backend keeps a report 30 days.
- **Request IDs:** each answer's `X-Request-Id`, and an error's
  `request_id`, go into `diag_log`, so support can find the request in
  the backend's logs.
- **On the server,** sync failures by reason and app version (the backend's
  metrics; the app version is a short, fixed list of labels).

---

## 14. Budgets

Measured on a phone with 2 GB of memory running Android Go, in CI where
possible and in the pilot otherwise.

| Measure | Budget |
|---|---|
| Cold start to Home, from SQLite, with no signal | 2 s (the PWA opens within about 3) |
| An action to "saved on the phone" | 100 ms |
| Opening **Record delivery** with the camera ready | 1.5 s |
| APK size, per ABI | 30 MB |
| Memory in use | 250 MB |
| Data a day, a 10-hour trip, without photos | 3 MB (about 600 syncs of 1–2 KB each, and the positions gzipped); under 10 MB with deliveries' photos, the requirements' ceiling |
| Battery while recording | under 15% over an 8-hour shift, the requirements' target, measured in the pilot |
| Offline | everything works after 24 hours without signal, and after a week (positions thinned past two weeks, section 4) |
| Catching up | 99% of what waited is sent within an hour of signal returning |

---

## 15. Testing

| Kind | Tool | What |
|---|---|---|
| Unit, in Node | Jest, with the Drizzle schema on better-sqlite3 | `effective()`, the GPS interval choice, distances; the sync engine against a fake API: lost responses, a refused item, a load removed while offline with each reason, a draft kept for a removed load, a full download keeping items not yet sent, each refusal code, `config_etag` changed, `more`, `401`, `403`, `413`, `426`, `429`, the per-load order, a day of positions, two runtimes racing for the lease; every past schema migrating to the current one; the en/am key check |
| Contract | the fake API's answers (`test/server.ts`) typed by `@kiflet/api`, at the version the app uses, so `npm run typecheck` checks them | the fake can't drift from the real API |
| Against the backend | the real sync engine against the backend's published image (`ghcr.io/kiflet/backend`, with `ghcr.io/kiflet/sandbox`), started at a pinned commit with the demo data by the backend's `deployments/clients/compose.yml` (`test/conformance`, nightly, and on a pull request that changes the core) | the cases of the conformance gate (`docs/migration.md`, M2). The office is played through the dashboard's forms until the API has its operations |
| Components | React Native Testing Library | each screen's states: offline, waiting, refused, empty, paused, update required |
| End to end | Maestro on an Android emulator, against the backend's published image with the demo data; against staging before a release | sign in, start the trip, go offline, deliver with a photo and a signature, come back online, see the delivery through the API; a conflict (cancelled while offline); a forced update; the position set with `adb emu geo fix` |
| Upgrades | the previous production build, then the new one | items left waiting in the old build send from the new one; a rolled-back update opens the database |
| On real phones | the field tests and the pilot (`docs/migration.md`) | a cheap phone, weak signal, the screen locked for hours; one each of Tecno, Infinix or Itel, Samsung A, and a 2 GB Android Go phone |

---

## 16. Repository layout

```
app/                       expo-router screens
  _layout.tsx              opens the database (src/ui/Start.tsx), then which screens can be open (src/ui/Screens.tsx)
  language.tsx  sign-in.tsx  forgot-pin.tsx  choose-pin.tsx
  index.tsx                Home
  ready.tsx                the ready check
  loads/[id]/index.tsx  …/deliver.tsx  …/photo.tsx  …/signature.tsx  …/saved.tsx  …/report/[to].tsx  …/messages.tsx
  menu.tsx  messages.tsx  sending.tsx  recording.tsx  sms-codes.tsx  change-pin.tsx  storage.tsx  delete-all.tsx  sign-out.tsx
  update.tsx               update required
  debug.tsx                the sync engine by hand; not in the store's build
src/
  actions/                 move (every status, from the config) and its undo, a delivery's draft, deliver, message, settings
  domain/                  effective(), config helpers, geo, GPS rules (no I/O)
  data/                    schema.ts, migrations, queries
  platform/                what the core takes from the phone: the database file, the clock, IDs, the token, the battery; a photo made small, a delivery's files; where the phone is; notifications and their channels; when to sync
  session/                 signing in and out, the PIN, whose token it is
  sync/                    engine, request building, applying, backoff, lease, scheduler
  location/                the recorder: whether there is a trip, what to ask of the phone
  uploads/                 presigned uploads
  push/                    token registration, what a push says and opens
  api/                     client over @kiflet/api, version headers, gzip, byte counts
  i18n/                    en.json, am.json
  ui/                      theme from @kiflet/tokens, components
  state/                   what screens take from the phone (usePhone, useLive, useWork); Zustand stores
assets/                    icon, splash, fonts
plugins/                   Expo config plugins (boot reminder, manifest flags)
app.config.ts              Expo config (package, permissions, plugins, updates)
eas.json                   build profiles
.maestro/                  end-to-end flows
docs/                      this file, design.md, migration.md
test/                      what the tests share: a phone in memory, a driver, a fake API
  conformance/             the engine against the real backend
```

---

## 17. What this needs from the backend

The backend goes first (Kiflet/backend `docs/migration.md`): its phase 1
puts the data and the flow right, its phase 2 publishes one API with its
contract, and its phase 3 delivers the driver's part of that API a step
ahead of each milestone (M2–M7, `docs/migration.md`). The app is built on
what each step delivers, not ahead of it.

### In the backend's plan

| What the backend delivers | Its phase | Why | Needed by |
|---|---|---|---|
| Images on `ghcr.io/kiflet/backend` and `ghcr.io/kiflet/sandbox`, and a compose file that starts a given tag with the demo data | 0 | testing against the real backend (section 15) | M2 |
| The change feed per driver: an opaque cursor, only what changed, removals with their reasons, full downloads (its audit's D1) | 1 | a sync that can't miss a change, and doesn't resend a week of loads on the driver's data | M2 |
| One catalogue of the words for codes, the driver's among them, in English and Amharic (D8) | 1 | the words in the config's `labels` | M3 |
| `pod_media`: each file of a delivery, with when and where it was taken (D6) | 1 | uploads by key; AC-021.3, AC-021.4 | M5 |
| `api/openapi/v1.yaml` with the driver's operations (sign-in, PIN and its reset, config, sync, sign-out), published as `@kiflet/api`; the API's conventions (section 1) | 2 | types and a client, none written by hand | M2 |
| The sync's new response in the specification (the feed, `full`, `removed` with its reasons); stable refusal codes and `tenant_suspended`; `413` for a request too large | 3 | section 5 | M2 |
| In the config: `labels`; `transitions` in order; an `ETag`, and `config_etag` in each sync | 3 | the screens' words; the main button | M3 |
| In the config: `gps`; photo size and quality; the sync intervals; the SMS commands and when to offer them; the map's style | 3 | tuning without a release | M4 |
| `POST /api/v1/driver/uploads`: presigned PUTs to Garage, bound to the company and the driver, checked by size and MD5; deliveries sent with storage keys and each photo's time and place | 3 | no base64 in the sync; files checked on arrival | M5 |
| `POST /api/v1/driver/push-token`; Expo pushes for a new load, a change, a cancellation and a message | 3 | waking the app (section 8) | M5 |
| `X-App-Version`, `X-App-Build` and `X-App-Platform` on every request; `426` below the minimum version, and the recommended one in the config | 3 | forcing and suggesting updates | M6 |
| The device block stored per device (`driver_devices`), with which app it is, and shown on the driver's page; an alert when recording has stopped on a load on the road | 3 | knowing who has moved, and why a trail has gaps | M6 |
| `POST /api/v1/driver/diagnostics`, kept 30 days | 3 | support | M6 |
| The two-step sign-in: when the driver's other device last reported items waiting, sign-in says how many and keeps that device's session until the driver confirms | 3 | switching phones, or from the PWA, without stranding a delivery (`docs/migration.md`, M7) | M7 |
| Positions attributed by the server to every load the driver carries; mock locations stored (`tracking_events.mocked`) and shown | 3 | attribution is a rule, so it belongs to the server; a delivery recorded with a mock location is worth a look | M7 |
| Map tiles at `tiles.kiflet.et`, in the day and night styles | 5 | the load screen's map (section 9) | none: distance and direction until then |

Already done: positions go through RabbitMQ (`tracking.ingest`), so a
burst of phones coming back into signal waits in a queue. And a move the
driver also told by SMS is no conflict when the sync brings it: it dates the
text (Kiflet/backend#67). A delivery whose receiver's phone number can't be
read is kept without the number; the delivery screen checks it before saving,
so that a slip can still be put right.

### Asked for, not yet in the backend's plan

| Ask | Why | Until then |
|---|---|---|
| `files.kiflet.et` open to phones by M5: the backend's plan puts it through Caddy in phase 5, but M5's presigned uploads need it | phones upload straight to storage | no presigned uploads |
| The device block stored from M4, not M6 | reading the field test from the server | the field test's figures are read on each phone |
| The update screen's links in the config (`update_urls`: Play, and the website's APK) | changing them without a release | built into the app (`updateUrls`, `app.config.ts`) |
| Pushes that carry no customer's name or phone | they show on a locked screen | |
| A sign-in refused with codes that tell a wrong PIN from an office account (both `401` `unauthorized` today), and a locked account from a deactivated one (both `403` `forbidden`), with the time the lock ends | the app chooses its words by `code`, and says until when an account is locked (the parity checklist) | a `401` reads "The phone number or the PIN is wrong"; for a `403` the sign-in screen shows the server's English words, without a time |
| Each town's name in the other language, with the loads (`destination_city` is as the office typed it) | the road sign has both, as on the road (`docs/design.md`, section 14) | the sign has the one name |
| When the office last changed a load's destination | the load marks it (`docs/design.md`, section 5; AC-017.7) | the new destination is shown, unmarked |
| Location sharing among the settings the server keeps and returns | it follows the driver to another phone (`docs/design.md`, section 11) | it is said with every sync (`tracking_paused`) but stays with the phone |
