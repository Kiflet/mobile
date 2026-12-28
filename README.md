# Kiflet mobile

**The driver app for Kiflet**: shipment tracking and proof of delivery for
Ethiopian trucking companies. This repository will hold the React Native
app (built with Expo) that drivers use to see their loads, report
progress, record deliveries with a signature and photos, and send their
GPS trail, with or without signal.

Kiflet is three repositories:

| Repository | What |
|---|---|
| [Kiflet/backend](https://github.com/Kiflet/backend) | The Go backend, its API, workers and infrastructure. Today it also serves the driver app as a web app (PWA), which this repository will replace. |
| [Kiflet/web](https://github.com/Kiflet/web) | The Next.js web app |
| **Kiflet/mobile** (this one) | The driver app |

## Status

Started. Its database, what a driver can do offline and the sync engine are
built, and pass against the real backend (milestone M2 of
[`docs/migration.md`](docs/migration.md)). The screens are under way (M3): the
language, sign-in and the PIN, Home, a load, reports, messages, the menu with
its settings, and what waits to be sent, in both languages and both themes. Drivers use the PWA served by Kiflet/backend at
`/driver/`, frozen since 2026-11-19 except for fixes and what the pilot needs. The backend goes first: this app is built on its
API, `/api/v1`, through the `@kiflet/api` package generated from its
specification.

- [`docs/design.md`](docs/design.md): what the driver sees and does,
  screen by screen: the states, the words in both languages, the look, and
  where the app departs from the requirements.
- [`docs/architecture.md`](docs/architecture.md): how the app works
  offline, syncs, records GPS in the background and records deliveries.
- [`docs/migration.md`](docs/migration.md): the plan, milestone by
  milestone, from the PWA to this app, with its gates, the parity
  checklist and the pilot.
- The whole system: [Kiflet/backend `docs/architecture.md`](https://github.com/Kiflet/backend/blob/main/docs/architecture.md)
  and [`docs/migration.md`](https://github.com/Kiflet/backend/blob/main/docs/migration.md).

## Running it

You need Node 22 or later, and a GitHub token that may read packages
(`read:packages`), for `@kiflet/api`. In your own `~/.npmrc`, never in this
folder's:

```
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

```bash
export NODE_AUTH_TOKEN=...   # with the GitHub CLI: $(gh auth token)
npm ci
npm run lint && npm run format:check && npm run typecheck && npm test
npm run check:manifest   # the permissions Android is told about
npm run doctor           # the versions the Expo SDK works with
```

**On a phone, as it is:** every run of CI keeps an APK for 14 days, one for
64-bit phones (`arm64-v8a`) and one for 32-bit (`armeabi-v7a`), under the
run's artifacts. It is signed with a debug key: for trying, never for a
store.

**On a phone, while changing it:** a development build, then `npm start`.
Expo Go won't do: the app uses native code Expo Go doesn't have. With the
Android SDK and Java 17, `npx expo run:android` builds one and installs it
on the phone plugged in. Without them, Expo's servers build it
(`eas build --profile development`), once the organization has an account
(`docs/migration.md`, M0).

**With pushes:** they reach a phone through a project at Expo and one at
Firebase (`docs/migration.md`, M0). Name them to the build:

```bash
export KIFLET_EXPO_PROJECT=...    # the project's ID at Expo
export GOOGLE_SERVICES_JSON=...   # the path of Firebase's google-services.json
```

Without them the app works and gets no pushes.

## Against the backend

The sync engine's own tests use a fake API. These run it against the real
one, with the demo company:

```bash
(cd ../backend && make clients-up)   # http://localhost:8080
npm run conformance                  # KIFLET_URL for another address
(cd ../backend && make clients-down)
```

They change that company's data and suspend it for a moment, so never point
them at a server someone uses. CI runs them every night against the commit
named in `.github/workflows/conformance.yml`.

To try the engine by hand, build the app with `KIFLET_API_URL` set to a
backend the phone can reach over HTTPS, and open `kiflet://debug`: sign in,
move a load without a signal, send.
