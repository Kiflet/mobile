# Kiflet mobile: design

What a driver sees and does in the app, screen by screen, and the rules
behind it. `docs/architecture.md` is how it is built; `docs/migration.md`
is how it replaces the driver PWA.

The PWA in Kiflet/backend (`internal/web/static/driver`) is the reference
for behaviour. This design keeps what the PWA does, and changes it only
where this document says so and why: mostly where a web app couldn't do
better (recording with the screen off, the camera, storage that Android
won't clear). Requirement numbers (FR-…, AC-…) are those of the backend's
`docs/functional_requirements.md`; audit findings (M1, R2, …) are those of
its `docs/audit-2026-11.md`.

Contents:

1. [Who uses it, and where](#1-who-uses-it-and-where)
2. [Principles](#2-principles)
3. [The screens](#3-the-screens)
4. [Home](#4-home)
5. [A load](#5-a-load)
6. [Recording a delivery](#6-recording-a-delivery)
7. [Delays, problems and messages](#7-delays-problems-and-messages)
8. [Signal, sending and GPS](#8-signal-sending-and-gps)
9. [When something goes wrong](#9-when-something-goes-wrong)
10. [Signing in and the ready check](#10-signing-in-and-the-ready-check)
11. [Menu and settings](#11-menu-and-settings)
12. [Notifications](#12-notifications)
13. [Words, numbers, dates and times](#13-words-numbers-dates-and-times)
14. [The look](#14-the-look)
15. [Accessibility](#15-accessibility)
16. [A day with the app](#16-a-day-with-the-app)
17. [Where this differs from the requirements](#17-where-this-differs-from-the-requirements)
18. [Open questions](#18-open-questions)

---

## 1. Who uses it, and where

**Drivers** of trucks between Addis Ababa, Djibouti and the regional
towns. A trip can last days. Data signal is good in the cities and comes
and goes on the corridors, with long stretches of none; voice and SMS
reach further than data. Trucks wait at checkpoints and stop for long
hours outside towns.

**Their phones** are cheap Android phones (Tecno, Itel, Infinix, Samsung's
A series), often with 2 GB of memory, storage nearly full, a cracked
screen, and an older Android. They are read in bright sun, in a cab that
shakes, by someone who has just been driving for hours. Batteries are
charged from the truck or a power bank. The driver may pay for the data,
and the company may not pay them back.

**Their language** is Amharic or English. The documents say nothing about
literacy, so the app does not rely on reading: one obvious button per
step, icons with words, reasons chosen from lists, numbers large.

**The phone may be shared** or change hands: it may belong to the company
or to the driver (an open question, section 18), and two drivers may use
one phone on different days.

**Drivers without a smartphone** report by SMS (FR-024). The app keeps SMS
as its own fallback when there is voice signal but no data (section 5).

**The office** (dispatchers) watches the dashboard and calls drivers when
it can't see what is happening. The product's goal is to halve those
calls, so the app's job is to tell the office, without the driver
thinking about it, where the truck is and what happened.

---

## 2. Principles

1. **Nothing waits on the network.** Every tap is saved on the phone at
   once and says so. Sending happens afterwards, by itself.
2. **One obvious next step.** Each load shows one main button, the next
   move, at the bottom of the screen where a thumb reaches.
3. **Say what happened and what to do,** in the driver's language, in
   plain words. Never a code, never "Error".
4. **Never lose a driver's work.** Drafts, the outbox and photos stay until
   the server has them or the driver deletes them on purpose, after being
   told exactly what will be lost.
5. **Big and high-contrast** for sun and a moving cab: 64 dp main buttons,
   48 dp minimum, 18 sp text (section 14).
6. **Spend the driver's data and battery with care,** and show what was
   spent.
7. **The server decides** statuses, moves, reasons, their words and the
   limits (`/api/v1/driver/config`). The app never works out a rule.
8. **Same as the PWA** unless this document says otherwise, so drivers who
   switch find what they know.

---

## 3. The screens

```mermaid
flowchart TB
  LANG["Choose language<br/>(first start)"] --> SIGNIN["Sign in"]
  SIGNIN --> PIN["Choose your PIN<br/>(first sign-in, after a reset)"]
  SIGNIN --> FORGOT["Forgot PIN<br/>(SMS code)"]
  PIN --> READY
  SIGNIN --> READY["Ready check"]
  READY --> HOME["Home"]
  HOME --> LOAD["A load"]
  LOAD --> DELIVER["Record delivery"]
  DELIVER --> CAMERA["Camera"]
  DELIVER --> SIGN["Signature<br/>(full screen)"]
  LOAD --> REPORT["Report a delay<br/>or a problem"]
  LOAD --> MSG["Message the office"]
  HOME --> MESSAGES["Messages"]
  HOME --> MENU["Menu"]
  MENU --> SETTINGS["Settings, storage,<br/>help, sign out"]
  HOME -. "tap the pill" .-> SHEET["Sending sheet"]
  UPDATE["Update required<br/>(full screen)"]
```

- **One stack, no tabs.** A driver has one job; tabs add choices. Home is
  the root, and Android's back button goes back from every screen.
- **A notification opens** the load or the messages it is about, with Home
  underneath, so back still lands somewhere sensible.
- **A form is never lost to navigation:** leaving the delivery screen by
  back keeps its draft; only **Cancel** throws it away, after asking.

| Screen | Replaces in the PWA | Section |
|---|---|---|
| Sign in, Choose your PIN, Forgot PIN | `screens/login.js`, `screens/pin.js` | 10 |
| Ready check | (new) | 10 |
| Home | `screens/list.js` | 4 |
| A load | `screens/detail.js` | 5 |
| Record delivery, Camera, Signature | `screens/deliver.js`, `signature.js` | 6 |
| Report a delay or a problem | `screens/report.js` | 7 |
| Message the office, Messages | `screens/message.js` | 7 |
| Sending sheet | the PWA's status line | 8 |
| Menu and settings | `screens/menu.js`, `settings.js` | 11 |
| Update required | (new; the PWA updates itself) | 9 |

---

## 4. Home

```
┌──────────────────────────────────────┐
│ Kiflet      [◷ 2 waiting]  [◉]  [☰]  │  sending pill, GPS, menu
│ <driver> · <plate>                   │
├──────────────────────────────────────┤
│ ⚠ Location is off.        [Turn on]  │  one banner at most
├──────────────────────────────────────┤
│ ✕ Not applied: the office cancelled  │  notices, kept until
│   7K3M before your update arrived.   │  dismissed (audit M4)
│                           [Dismiss]  │
├──────────────────────────────────────┤
│ ✉ From the office: "Unload at…"   ›  │  newest unseen message
├──────────────────────────────────────┤
│ ON THE ROAD                          │
│ 7K3M · In transit                    │
│ To Adama · 42 km north-east          │
│ Due today 16:00                      │
│ ┌──────────────────────────────────┐ │
│ │           I've arrived           │ │  the main move
│ └──────────────────────────────────┘ │
├──────────────────────────────────────┤
│ NEXT                                 │
│ ▲ 9QX2 · Assigned     To Dire Dawa   │
│   <receiver> · due Thu 10:00     ◷   │  ◷ waiting to send
│   4FJ8 · Assigned     To Mojo        │
│   <receiver> · due Fri               │
├──────────────────────────────────────┤
│ DONE THIS WEEK (5)                ›  │
└──────────────────────────────────────┘
```

- **The header** shows the sending pill and the GPS indicator (section 8),
  and the signed-in driver's name and vehicle plate, so a shared phone
  shows at a glance whose app it is.
- **Banners,** at most one, the most urgent first: company paused,
  location off or not allowed, storage low, notifications not allowed,
  battery saver on, a newer version recommended. Each has the one button that fixes it. Being signed
  out has a screen of its own (section 10).
- **Notices** stay until dismissed, across restarts (audit M4): an update
  the server refused, or a delivery held for review (section 9).
- **The newest unseen message** from the office, if any.
- **Unfinished deliveries,** when there are any on a load that is no longer
  the driver's, or is over (section 6).
- **On the road:** a card for each load on the road (in transit, delayed,
  arrived, problem), with the destination, the distance and direction from
  the last fix, the due time, and the main move. Usually one, sometimes
  two when a truck carries more than one load.
- **Next:** assigned loads, by priority and then due time (AC-016.2). Each
  row has the reference, the status in words, the destination, the
  receiver (or the customer when no receiver is named), the due time, a
  priority mark, and a "waiting to send" mark when it has changes not yet
  sent (AC-016.4).
- **Done this week:** delivered and cancelled loads, folded.
- **Pull down** sends and fetches at once (AC-016.7). The list changes by
  itself when a sync brings news (AC-016.6).
- **Empty:** "No loads yet. When the office gives you one, it appears here."
  and a **Call the office** button. Until the first sync after signing in is
  over, "Getting your loads…" instead: nobody knows yet that there are none.

AC-016.3 asks for filters (all, waiting for pickup, in transit, completed).
A driver has a handful of loads at a time, so the three sections are those
filters, already applied.

---

## 5. A load

```
┌──────────────────────────────────────┐
│ ‹                                ⋮   │
│ 7K3M                     ▲ Urgent    │  the SMS reference, large
│ ET-20261119-7K3M                     │
│ ● In transit                         │  status in words and colour
├──────────────────────────────────────┤
│ TO   Adama                           │
│      <address>                       │
│      42 km · north-east              │
│      [ Directions ]                  │
│      [ map, when there is signal ]   │
├──────────────────────────────────────┤
│ RECEIVER   <name>                    │
│ ┌──────────────────────────────────┐ │
│ │        Call the receiver         │ │
│ └──────────────────────────────────┘ │
│ CUSTOMER   <name>          [ Call ]  │
├──────────────────────────────────────┤
│ Cargo   <cargo> · 152 bales · 9 t    │
│ ! Instructions from the office       │
│ Pickup  Tue 08:00   Due  Thu 16:00   │
├──────────────────────────────────────┤
│ From the office (2)               ›  │
├──────────────────────────────────────┤
│ [ Report a delay ] [Report a problem]│
│ [ Message the office ]               │
│ ┌──────────────────────────────────┐ │
│ │           I've arrived           │ │  pinned to the bottom
│ └──────────────────────────────────┘ │
└──────────────────────────────────────┘
```

**The heading** is the reference in large type: the last four characters
of the tracking number, which is also what the driver texts by SMS
(`ET 7K3M 3`). The full tracking number is below, smaller. Then the
status, in words with its colour and icon, the priority, and a "waiting
to send" line while changes are on the phone only.

**Where to:**

- The destination town and address, and the distance and compass direction
  from the last fix ("42 km, north-east"), as the PWA shows (AC-017.2, as
  changed by Appendix D, D4).
- **Directions** hands the destination to the phone's map app (a `geo:`
  link: Google Maps or another; the browser if none) (AC-017.3).
- The map, when there is signal or the area's map is still cached; without
  either, the distance and direction stand alone.
- A destination changed by the office is marked "Changed by the office"
  with the time (AC-017.7), once the API says so (`docs/architecture.md`,
  section 17).

**People** (AC-017.1, AC-017.6, D5): the receiver first, with the large
**Call the receiver** button, then the customer with a smaller **Call**.
Without a named receiver, the customer gets the large button. Numbers are
shown in full: the driver needs them to call, as the product does today.

**The load:** cargo, pieces, weight, vehicle, instructions (highlighted
when present), planned pickup, due time, and when it was picked up.

**From the office:** the last message about this load, and how many there are;
**Message the office** opens them all (section 7). **Call the office** is below
it.

The full tracking number can be copied by holding a finger on it.

### The moves

The buttons come from the config: `transitions` for the load's status as
the driver sees it (its effective status, section 3 of the architecture),
with `pod_from` deciding when **Record delivery** appears. The first move
listed is the main button, pinned to the bottom; the others are smaller
buttons above it.

| Status | Main button | Others (today's rules) |
|---|---|---|
| Assigned | Start trip | Report a problem |
| In transit | I've arrived | Report a delay, Report a problem, Record delivery |
| Delayed | Back on the road | Update the delay, I've arrived, Report a problem, Record delivery |
| Problem | Back on the road | Update the problem, Report a delay, I've arrived, Record delivery |
| Arrived | Record delivery | Report a problem |
| Delivered, Cancelled | none | Message the office |

The table only illustrates; the server's `transitions` decide, and a
status or move the app doesn't know is shown with the server's words
(section 13).

**One tap, saved at once** (AC-018.1, AC-018.5). Start trip, I've arrived
and Back on the road record the move with the phone's last fix (AC-018.2),
change the screen, vibrate once, and show "7K3M: In transit · **Undo**" for
5 seconds (AC-018.6). The move is sent once the 5 seconds are over, so an
accidental tap in a moving cab costs nothing, and an "arrived" text
doesn't reach the receiver by mistake. Undo is only offered until the
move is sent.

**Report a delay** and **Report a problem** open their screen (section 7).
**Record delivery** opens section 6.

### No data? Send it by SMS

When a move has waited 15 minutes for data (the server's
`sms_fallback_after_s`), the load shows:

```
┌──────────────────────────────────────┐
│ "Arrived" hasn't reached the office. │
│ It has waited since today 10:40.     │
│ [ Send it by SMS ]                   │
│   Not now                            │
└──────────────────────────────────────┘
```

- **Send it by SMS** opens the phone's messaging app with the company's
  number and the text filled in from the config's `sms_commands` (here
  `ET 7K3M 3`), and after it a delay's or a problem's reason; the driver
  presses Send. The app asks for no SMS permission and sends nothing itself.
  It can't know whether the text went, so the card then says that it is
  written, and opens it again.
- The latest move the office would take is offered: the server takes a text by
  the same rules as the buttons, so a trip both started and ended without data
  needs two, the start first. A delay that is over isn't told. The app reads
  those rules from the config's `moves`.
- The move stays in the outbox and is sent with the next sync, which brings
  its true time; the server knows it for the one that was texted.
- **Not now** takes the card off the load; the sending sheet still has it.
- Not offered: a delivery, or any move of a load with one waiting, until
  section 18 decides; anything while the company's account is paused.
- The server texts back to confirm (AC-024.4), so the driver knows it
  arrived.
- The same button is in the sending sheet (section 8). The menu's help has
  the SMS codes for when the app itself can't be used (FR-024).

### The menu (⋮)

The SMS codes for this load.

### When it is gone

The office may take a load away while its screen is open. The screen then says
"This load isn't with you any more", with the way back to Home, where a notice
says why.

---

## 6. Recording a delivery

One screen, four parts in the order they happen, and a **Save delivery**
button pinned to the bottom. The form is saved as a draft as it changes
(audit M3), so a phone that kills the app while the camera is open loses
nothing.

```
┌──────────────────────────────────────┐
│ ‹  Record delivery          Cancel   │
│ 7K3M to Adama                        │
├──────────────────────────────────────┤
│ ⌖ You are at the drop-off, 120 m     │  or the warning below
├──────────────────────────────────────┤
│ Who received it?                     │
│ Name                                 │
│ [                                  ] │
│ ( <receiver> ) ( <recent> ) ( … )    │  suggestions
│ Phone, if you have it                │
│ [                                  ] │
├──────────────────────────────────────┤
│ Photos                       0 of 3  │
│ The goods, and the signed or stamped │
│ delivery paper.                      │
│ [ Take a photo ]                     │
├──────────────────────────────────────┤
│ Signature                            │
│ [ Hand the phone over to sign ]      │
├──────────────────────────────────────┤
│ Notes                                │
│ (Left with security)                 │
│ (Left at reception)                  │
│ (Part delivered) (Damaged)           │
│ [                                  ] │
├──────────────────────────────────────┤
│ ┌──────────────────────────────────┐ │
│ │          Save delivery           │ │
│ └──────────────────────────────────┘ │
└──────────────────────────────────────┘
```

**Who received it** (AC-020.4, AC-020.5). The name is required. Under it,
one-tap suggestions: the receiver named on the load, or the customer when
none is, and people who signed for this receiver before
(`recent_recipients`), as the PWA offers. The phone number is optional, with
the number keypad. One that isn't an Ethiopian mobile number is said to be
wrong before the delivery is saved, "Correct it, or leave it empty": the
server would leave it out, and nobody would know. Name limits count
characters, not bytes, so Amharic names get their full length (audit W9).

**Photos** (FR-021). Up to `max_photos` (3 today), optional.

- The camera opens inside the app (AC-021.2), full screen and dark, with a
  large shutter button, the flash (auto, on, off), and the hint "The goods,
  and the signed or stamped delivery paper".
- After each shot: the photo large, as it will be sent, with **Retake** and
  **Use photo** (AC-021.7).
- Each photo records the time and the phone's position when taken
  (AC-021.3, AC-021.4), is made smaller on the phone (section 7 of the
  architecture), and shows as a thumbnail with a remove button.
- Camera not allowed: "Kiflet needs the camera to photograph the
  delivery", and **Allow the camera**, or **Open settings** once Android no
  longer asks. The delivery can still be saved without photos.

**Signature** (FR-020). A button opens the pad full screen, sideways if the
phone is turned, also when its rotation is locked: "<name>, please sign that
you received this load", what the load is, a white pad with a line to sign on,
**Clear** (AC-020.3) and **Done**. The drawing survives turning the phone
(audit M7) and the app being closed. **Done** needs more than a dot. The
signature then shows as a picture on the form, with **Sign again**. Required,
as in the PWA.

**Notes** (FR-023). Ready-made notes as chips that add their words, once
(AC-023.3), and free text up to 500 characters with a counter (AC-023.2).

### The place check

On opening, the app asks for a fresh fix (15 s at most, or one up to a minute
old) and compares it with the drop-off (FR-022), and again when the driver
comes back to it from another app. `tolerance_m` comes with each
load: 500 m for a pinned drop-off, 15 km for a town.

- **Close enough:** "You are at the drop-off, 120 m" in green.
- **Too far:** a yellow card instead, with the distance and the two choices of
  AC-022.2:

  ```
  ┌──────────────────────────────────────┐
  │ You are 2.4 km from the drop-off     │
  │ [ I'll go there ]                    │
  │ Delivering here? Say why:            │
  │ ( Met the receiver elsewhere )       │
  │ ( The address on the load is wrong ) │
  │ ( The phone's location is wrong )    │
  │ ( Other )                            │
  └──────────────────────────────────────┘
  ```

  The reasons are the config's `location_reasons`; "Other" needs a note.
  **I'll go there** goes back to the load and keeps what was written.
- **No fix:** "Can't find your location. You can still save: the office
  will see it was saved without one." The PWA does the same.
- **Sharing is paused** (section 11): the app doesn't look, and says so. The
  PWA sends the place all the same; the menu says that nothing is sent.
- **The load has no pin:** nothing to compare with, and nothing said.

**Save** checks again with a fix up to 10 s old (or one up to 10 minutes
old if no fresh one comes within 10 s), then saves. A driver who has moved
closer since needs no reason, and the one chosen is left out; one who has
moved off is asked for it. A missing name, signature or reason scrolls to that
part and says what is needed, in one line, next to it.

### Saving

Saving is one step on the phone: the load becomes delivered, the delivery
goes into the outbox with its photos and signature, and the draft is
deleted. The whole screen turns green with a check mark, to be read at arm's
length, and the phone vibrates twice: "Delivery saved. It's safe on this phone,
and goes to the office when there is signal.", which becomes "Delivery sent"
once the office has it. It stays until **Back to my loads**: a driver who puts
the phone down to unload still finds it.

### The draft

- Kept as the form changes, 400 ms after the last change, and at once when
  the app leaves the screen; with the photos, and the signature stroke by
  stroke. Opening the screen and writing nothing keeps nothing.
- Survives the app being killed, the phone restarting, and the load being
  taken away by the office (section 9).
- Reopening the screen restores it, with "Your unfinished delivery is
  back."
- **Back** keeps it. **Cancel** asks first: "Delete this delivery? The
  name, photos and signature will be deleted." **Delete it** and **Keep it**.
- Home and the load mark it: "Delivery started".
- **Unfinished deliveries** on Home, above the loads on the road, lists those
  begun on a load that was taken away or that the office has finished
  meanwhile. They can still be saved, and the office checks them.

---

## 7. Delays, problems and messages

### Report a delay, report a problem

```
┌──────────────────────────────────────┐
│ ‹  Report a delay                    │
│ 7K3M to Adama                        │
├──────────────────────────────────────┤
│ Why are you late?                    │
│ ( Road conditions                  ) │
│ ( Weather                          ) │
│ ( Security checkpoint              ) │
│ ( Mechanical problem               ) │
│ ( Traffic                          ) │
│ ( Other                            ) │
│ Add a note, if you like              │
│ [                                  ] │
├──────────────────────────────────────┤
│ ┌──────────────────────────────────┐ │
│ │          Tell the office         │ │
│ └──────────────────────────────────┘ │
└──────────────────────────────────────┘
```

- The reasons are the config's `delay_reasons` or `issue_reasons`, in the
  driver's language from the config's `labels` (AC-018.3). One tap
  chooses; each row is a full-width 56 dp target.
- "Other" needs a note, and asks "What happened?"; otherwise the note is
  optional (AC-018.4).
- **Tell the office** saves at once, as any move does, and returns to the load
  with "7K3M: Delayed · **Undo**".
- **Report a problem** has **Call the office** at the top: a problem often
  needs a call more than a form.
- A new report with a different reason replaces the open alert in the
  office (Appendix D, D12); the driver need not undo anything.

### Messages

The messages about a load are one conversation, the office's on the left and
the driver's on the right, oldest first, all by the server's clock.

- **From the office:** each message with who sent it and when. When the
  office cancelled or reopened the load, the app says so in the driver's
  language (the message's `kind`) with the office's note under it.
- **To the office** (AC-035.3): below them a text box, with quick messages as
  chips: "On my way", "Waiting to
  unload", "Please call me", "The road ahead is closed". A chip goes
  into the box after what is written already; the driver can add to it and
  sends.
- A sent message shows at once with "waiting to send" until the server has
  it.
- **Messages** (from Home's menu) lists them all, newest first, by load. The
  message card on Home opens the load's conversation, with **Reply**.
- A new message vibrates (if the driver chose it), shows a notification,
  and stays marked as new until opened. The office's messages also go by
  SMS when the app hasn't synced for 15 minutes, so a driver may get one
  twice.

---

## 8. Signal, sending and GPS

The driver should never wonder whether the office has seen what they did.
Two indicators in Home's header answer that: the sending pill and the GPS
indicator. Both are icon plus words, never colour alone (AC-015.2).

### The sending pill

| State | Pill | When |
|---|---|---|
| All sent | ✓ All sent | nothing waiting |
| Sending | ⟳ Sending… | a sync is running |
| Waiting, no signal | ◷ 3 waiting · No signal | no connection |
| Waiting, weak signal | ◷ 3 waiting · Weak signal | slow round trips (section 5 of the architecture) |
| Waiting, server | ◷ 3 waiting · Can't reach Kiflet | connected, but the server doesn't answer |
| Paused | ⏸ Paused · Call the office | the company's account is paused (403) |
| Signed out | ⚠ Sign in to send 3 | the session ended (401) |

The number counts what the driver did (moves, deliveries, messages), not
GPS positions.

### The sending sheet

Tapping the pill opens it, a screen of its own:

```
┌──────────────────────────────────────┐
│ ← Waiting to send                    │
│ 3 things are waiting to go           │
│ No signal. It is safe on this phone, │  why, and that nothing is lost
│ and goes by itself when there is one.│
│                                      │
│ Arrived                today 10:52   │
│ 7K3M                                 │
│ Delivery, photos: 3    today 11:30   │
│ Files sent: 2 of 4                   │  progress (AC-039.6)
│ 7K3M                                 │
│ Message to the office  today 11:34   │
│ Waiting at the gate                  │
│ 7K3M                                 │
│                                      │
│ Last sent today 10:38                │
│ Data used today: 1.2 MB              │
│                                      │
│ [ Send now ]                         │  AC-015.4
└──────────────────────────────────────┘
```

A delay or a problem says its reason too: both read "Delayed" (the
customers' word). A paused company has **Call the office** under the reason.
A move that has waited long enough has **Send it by SMS** under it (section
5). How many positions wait is said under the rest: they are the phone's
doing, not the driver's.

### The GPS indicator

| State | Indicator | Tap explains |
|---|---|---|
| Recording | ◉ Recording | "The office sees where your truck is, with the screen off too." |
| Parked | P Parked | "You have stood still for 10 minutes or more. It goes on by itself when you drive." |
| Saving battery | ◐ Saving battery | "Battery saver is on, or the battery is below 20%: the office sees where you are every 15 minutes." |
| Paused by the driver | ⏸ Location paused | "The office sees 'location paused', not where you are." with **Share again** |
| Off, not allowed, or only roughly | ⚠ Location off | why, and **Turn on** |
| The phone wouldn't start it | ⚠ Not recording | "Your phone didn't let Kiflet record your trip." with **Try again** |
| Not needed | (hidden) | no load assigned or on the road |

Every one of them also says "Kiflet records where you are only while you
have a load." What keeps a trip from being recorded is a banner on Home too.

### How the app tells the driver things

| Kind | Looks like | Stays | Used for |
|---|---|---|---|
| Toast | a line at the bottom | 4 s (5 s with Undo, 8 s for what went wrong) | "Trip started", "Message saved" |
| Notice | a card on Home with **Dismiss** | until dismissed | refused updates, deliveries held for review |
| Banner | a card at the top of Home, one at a time | while the cause lasts | paused, location off, storage low, notifications not allowed |
| Full screen | replaces the app | until resolved | update required, no space at all, sign in |

Each change is also announced to TalkBack (section 15). A save vibrates
once, a delivery twice, a refusal three short times, when the driver has
vibration on.

---

## 9. When something goes wrong

What the driver sees in each case. The rule: say what happened, that
their work is safe if it is, and the one thing to do. The backend's
`docs/E2E_TEST_GUIDE.md`, section 5, walks through these.

| Situation | What the driver sees | What they can do |
|---|---|---|
| A move refused because the office changed the load first (cancelled, reassigned) | a notice: "Not applied: the office cancelled 7K3M before your update arrived." The load shows the office's version | Dismiss; call the office |
| A move refused as out of date | "Not applied: 7K3M had already changed. The latest is shown." | Dismiss |
| A load taken off the driver: given to another driver, or unassigned | the load leaves Home, and a notice says why, in the words for the removal's reason: "The office gave 4FJ8 to another driver." A cancellation is told by the office's message, so it adds no notice. A load with a delivery draft stays, as in the next rows | Dismiss; call the office |
| A delivery recorded on a load cancelled or given to someone else meanwhile | "Your delivery for 7K3M is with the office to check. You don't need to do anything." The server never throws a delivery away (it holds it for review) | Dismiss |
| The office took a load away while a delivery was being recorded | the load stays under "Unfinished deliveries" with its draft, marked "Taken off you by the office". Saving still sends it, and the office reviews it | Save, or Delete the draft |
| A message to the office refused | a notice with the server's reason | Dismiss |
| Signed out: elsewhere, PIN reset, deactivated | the sign-in screen: "You were signed out. 3 updates are saved on this phone and will be sent after you sign in." Customers' names and numbers are hidden | Sign in |
| Another driver signs in on this phone | they see none of the first driver's loads, messages or customers; the first driver's unsent work is kept for 30 days, for when they sign in again | |
| The company's account is paused (403) | banner: "Your company's Kiflet account is paused. Call the office." Everything still saves on the phone; the app tries again every 10 minutes (audit M5) | Call the office |
| This version is too old (426) | full screen: "Update Kiflet to keep sending. This version of Kiflet is too old. 3 updates are safe on this phone, and go once Kiflet is updated." And, with anything unsent on the phone: "Don't delete the old Kiflet first: what hasn't been sent would be lost." It goes by itself once Kiflet is updated, without a signal too, or if the server takes the version after all | Update (Google Play, or the website on a phone without it); the website; call the office |
| A newer version recommended | banner: "A newer Kiflet is ready." | Update; Not now |
| Location not allowed, or turned off | banner, and the GPS indicator says so | Turn on |
| Notifications not allowed (Android 13 and later ask) | banner: "Kiflet isn't allowed to tell you about new loads and messages." | Allow (Android's question, or its settings once it asks no more) |
| Recording stopped by the phone (battery manager) | on the next start: "Your phone stopped Kiflet from recording at 11:20." and the steps for this phone's maker | Fix it; Not now |
| The phone restarted during a trip | a notification: "Open Kiflet to keep recording your trip." | Open the app |
| Storage low: under 50 MB free on the phone | banner: "Your phone is almost full. Kiflet may stop recording your trip." with what Kiflet itself uses, so that nobody deletes it for the space | Free space (Android's storage settings) |
| No space at all | what is tapped can't be saved: "Not saved: your phone is full. Free some space, then try again.", and the app stays open. Started in that state, Kiflet can't open its database: a full screen, in both languages since the one the driver reads is in there: "Your phone is full. Kiflet can't open until there is some space. What you recorded is safe: don't delete Kiflet." It goes on by itself when the driver comes back with some | Free space; Try again |
| The phone's clock is wrong | nothing: the server corrects times it receives (audit R2), and the app shows due times and "ago" by the server's clock | |
| No fix when recording a delivery | "Can't find your location. You can still save." | Save |
| Camera not allowed | "Kiflet needs the camera to photograph the delivery." | Open settings; save without photos |
| Wrong PIN | "The phone number or the PIN is wrong." (the same for both, audit S5) | Try again; Forgot PIN |
| Five wrong PINs | "Too many tries. Try again after 10:45, or ask the office to reset your PIN." (audit R1) | Wait; call the office |

Refusals are worded by their `code`, one of the backend's stable codes
(`cancelled`, `reassigned`, `stale`, `held_for_review`, `not_found`,
`invalid`; `server_error` is sent again, unseen); a code the app doesn't
know shows the words that came with it. The codes and their meanings are
in section 5 of the architecture.

---

## 10. Signing in and the ready check

### Signing in

1. **Language** (first start only): two large buttons, **አማርኛ** and
   **English**, with the phone's language filled in. A tap is the choice:
   there is nothing to confirm. It can be changed on the sign-in screen,
   which has the other language's name under its buttons, and later from the
   menu; it goes with the driver who signs in next, as their setting.
2. **Sign in:** phone number (the number keypad; `09…`, `07…` and `+251…`
   are all accepted) and PIN (4 to 6 digits, the number keypad, a
   show/hide button). **Forgot PIN?** under them.
3. **Forgot PIN:** the phone number, then a 6-digit code sent by SMS, then
   a new PIN twice. Same answer whether or not the number has an account
   (audit S5).
4. **Choose your PIN:** after the first sign-in with the PIN the office
   gave, or after a reset (`must_change_pin`): a new PIN, twice.
5. **Switching phones or from the PWA** (the backend's two-step sign-in,
   by M7): when the server says the driver's other device last reported
   updates waiting, sign-in warns: "Your other phone still has 2 updates
   that haven't been sent. Open Kiflet on it with signal and wait for 'All
   sent', or they will reach the office late." **Continue** goes on, and
   only then is the other phone signed out.

Signing in on this phone signs the driver out on any other phone, as
today (AC-003.4). The session lasts as long as the server says
(`expires_at`); when it ends, the PIN is asked again and nothing waiting
is lost.

**After signing out,** the sign-in screen says what waits. When the session
was ended for the driver: "Sign in to send 3 updates", with their number
filled in, so only the PIN is missing. When they signed out themselves, the
phone may be another driver's next: the screen is the usual one, without
their number, and a line says that the last driver's updates are safe and go
when that driver signs in. Neither names a customer.

### The ready check

Shown after the first sign-in, and again when something it checks is
lost. It is what makes recording with the screen off work on cheap
phones, so it is a screen of its own rather than a string of system
prompts.

```
┌──────────────────────────────────────┐
│ Ready for the road                   │
│ Kiflet records your trip while a     │
│ load is assigned to you, even with   │
│ the screen off.                      │
│                                      │
│ ✓ Location: allowed, precise         │
│ ✕ Notifications        [ Allow ]     │
│ ✕ Battery: Kiflet may be stopped     │
│   by your phone        [ Fix this ]  │
│ ✓ Location is on                     │
│                                      │
│ [ Done ]           [ Not now ]       │
└──────────────────────────────────────┘
```

| Check | Why it matters (as the driver reads it) | The button |
|---|---|---|
| Location, precise, while using the app | "So the office sees where the truck is without calling you." | Android's prompt, after this explanation; settings if it was refused for good |
| Location services on | "Your phone's location is off." | Android's location switch |
| Notifications (Android 13+) | "To show that your trip is recording, and messages from the office." | Android's prompt |
| Battery | "Some phones stop apps to save battery. This keeps Kiflet recording." | Android's "ignore battery optimisation" request; then the maker's steps (section 12 of the architecture) |
| Background location (only if the pilot shows it's needed) | "So recording continues after your phone restarts the app." | Android's settings ("Allow all the time") |

- **Not now** is allowed for every check: the app never blocks the
  driver's work. What is missing shows as a banner on Home.
- The check opens again when a permission is withdrawn, or when recording
  was stopped twice in a week.
- The steps for each phone maker have a picture of the setting, in both
  languages.

---

## 11. Menu and settings

Each setting is changed where it is; the rest are screens of their own.

| Item | What it does |
|---|---|
| The driver | name, phone, company, vehicle |
| Messages | how many are new; a line for each load, newest first, which opens its messages, and in full what was written to every driver or about a load no longer on the phone |
| Language | አማርኛ or English. Follows the driver to a new phone (AC-026.6) |
| Battery saver | Off, or On. It also turns on by itself below 20% when not charging, as today |
| Vibrate | On or Off: when a sync brings a message, and when something is saved. How a notification vibrates is set in Android's settings, which an app can't change |
| Share my location | On, or Paused: "The office will see 'location paused'." (AC-019.6). Paused lasts until turned on again; starting a trip opens "Location paused", with **Share again** |
| Colours | As the phone, Day, Night; for this phone, whoever drives with it |
| Storage and data | space used by Kiflet; updates waiting; data used today and this month (AC-026.3, AC-014.6) |
| Delete everything on this phone | a second confirmation that lists what would be lost, another driver's with it: deliveries, moves and messages, unfinished deliveries (AC-026.4). **Keep it** is the main button. The phone keeps its language and colours |
| Change PIN | old PIN, new PIN twice |
| Call the office | the company's number from the profile |
| No data? Use SMS | the SMS codes, written out for each of this driver's loads (FR-024) |
| Help | short pages with pictures: your day with Kiflet; no signal; recording a delivery; keep Kiflet recording (this phone's maker); **Send a report to Kiflet** (diagnostics, no customer data) |
| About | version, build and update; what the app records and why |
| Sign out | "You need a signal and your PIN to sign in again. 3 updates have not been sent. They stay on this phone and go when you sign in again." **Stay**, the main button, and **Sign out** |

**Send now** is in the sending sheet (section 8), which the pill opens.
**Help** and the report to Kiflet come later.

After a driver signs out, or deletes everything, the phone stays in their
language, so that they can read how to sign in again.

The language, battery saver and vibration settings are saved on the server
and follow the driver (AC-026.6), as they do today. Sharing the location
should too, once the server returns it (`docs/architecture.md`, section
17); until then each phone has its own.

---

## 12. Notifications

No customer names or phone numbers in any notification, since they show
on the lock screen.

| Notification | Channel | Text (English) | Tap opens |
|---|---|---|---|
| Trip recording (ongoing, while recording) | Trip recording | "Kiflet is recording your trip · 7K3M to Adama" / "· Parked" / "· Location is off" | the load |
| New load | New work | "New load 9QX2", "To Dire Dawa, due Thu 10:00" | the load; "Getting load 9QX2…" until the phone has it |
| Load changed | New work | "Load 7K3M changed" | the load |
| Load cancelled, or no longer the driver's | New work | "Load 7K3M is no longer yours" | Home, where the notice says why |
| Message | Messages | "Message from the office", "About load 7K3M. Open Kiflet to read it." | the load's messages; all of them for one to every driver |
| Restart reminder | Your account | "Open Kiflet to keep recording your trip" | Home |
| Signed out, while the app is off screen | Your account | "Sign in to send 3 updates" | sign in |

The middle four are the server's words, in the driver's language; the rest are
the app's. They go when the app comes to the screen, but for the trip's.
The channels and their importance are in section 8 of the architecture.
A driver can turn a channel down in Android's settings; the ready check
warns if **Trip recording** or **Messages** is turned off.

---

## 13. Words, numbers, dates and times

### Languages

- Every word a driver reads is in Amharic and English, with the same keys
  (a test checks). Amharic is not a translation done last: a screen is
  designed with both, since Amharic text is often longer and its script
  needs more line height.
- The Amharic was written without a native speaker (audit W1). A review
  by one, with drivers, comes before the pilot (`docs/migration.md`, M6):
  the backend's catalogue and the app's own words, with the glossary below
  beside them, as the backend's ROADMAP plans.
- **Words for the server's codes** (statuses, reasons, moves, refusals,
  removals) come from the config's `labels` in both languages, so a reason
  added on the server reads right on phones that haven't updated. They are
  the driver's words in the backend's one catalogue
  (`internal/platform/text`), which also holds the office's and the
  customers' (its phase 1). The app's own words are the fallback for codes
  it knows; a code it doesn't know shows the label that comes with it,
  since every code in the API comes as `{ code, label }`.
- The app's words are for drivers. The same status can read differently
  to a customer (the tracking page says "Preparing" for assigned) and to
  the office: each audience has its own words for a code.

### Glossary

The terms to settle in the review. The current Amharic comes from the
PWA's `text.js`.

| English in the app | Meaning | Amharic today | For the review |
|---|---|---|---|
| Load | one shipment the driver carries | ጭነት (ጭነቶቼ, "my loads") | The PWA says "shipment" in English; drivers say "load". ጭነት is also used for "cargo" |
| Cargo | what the load is | ጭነት | Clashes with "load" |
| Receiver | who takes delivery | ተቀባይ | |
| Customer | who booked | ደንበኛ | |
| Record delivery | the proof of delivery | ርክክብ መዝግብ | |
| Signature | | ፊርማ | |
| Start trip | assigned → in transit | ጉዞ ጀምር | |
| Back on the road | delayed or problem → in transit | ጉዞ ቀጥል | |
| I've arrived | → arrived | ደርሻለሁ | |
| Report a delay | → delayed | መዘግየት አሳውቅ | |
| Report a problem | → problem | ችግር አሳውቅ | |
| Message the office | | ለቢሮ መልዕክት | |
| No signal | | ኔትወርክ የለም | |
| All sent | | ሁሉም ተልኳል | |
| Battery saver | | ባትሪ ቆጣቢ | |
| Vehicle | | ተሽከርካሪ | |
| Due | when it should arrive | የሚደርስበት | |
| Pickup | when it is loaded | የሚጫንበት | |
| Assigned / In transit / Delayed / Problem / Arrived / Delivered / Cancelled | statuses, as drivers read them | ተመድቧል / በጉዞ ላይ / ዘግይቷል / ችግር አለ / መድረሻ ደርሷል / ተረክቧል / ተሰርዟል | The PWA's English says "Issue" (the office's word); "Problem" matches "Report a problem" and ችግር አለ. Customers read different words for some (`internal/platform/text`) |

The reasons' Amharic is in `REASON_AM` in the PWA's `text.js`. The
backend's phase 1 moves it, with `STATUS_AM`, into its catalogue, and the
config's `labels` bring it to the app.

### Numbers, money, distance

- Western digits, as on Ethiopian phones and documents.
- Distances in km with one decimal under 10 km ("2.4 km", "42 km");
  metres under 1 km ("120 m").
- Weight in kg, or tonnes from 1,000 kg ("9 t").
- Thousands with a comma.

### Dates and times

- **Relative first:** "in 2 hours", "40 minutes ago", "today", "tomorrow",
  computed with the server's clock (the phone's may be wrong, audit R2).
- **Clock times are 24-hour** in both languages ("16:00"), never a bare
  12-hour time. In Ethiopia a bare "4:00" can be read in Ethiopian time,
  which counts the hours from 6 in the morning, so it is ambiguous.
- **Dates** are the Gregorian calendar, with the day's name ("Thu 21
  Nov"), as the dashboard and the paperwork use.
- Whether the Amharic app shows Ethiopian time of day ("ከሰዓት 10:00") and
  the Ethiopian calendar is for the review and the pilot (section 18).
  The date code supports both, so the answer is a setting, not a rewrite.
- The time zone is the company's (Ethiopia has one, without summer time).

### Text input

- Names accept Ethiopic and Latin; length limits count characters.
- Numbers (phone, PIN, codes) open the number keypad.
- Nothing typed is ever thrown away by an error: the field keeps it and
  says what is needed beside it.

---

## 14. The look

By day and by night, from `@kiflet/tokens`, the same as the web app's
(Kiflet/web's `docs/design.md`, section 16): number plates, road signs and
the road. It replaced Desk and Night on 2026-12-24. The app follows the
phone's setting; the driver can fix it to one (section 11). Day is the
better choice in sun. Every screen is on the design canvas, on its page
"Driver app": [Kiflet redesign](https://claude.ai/artifact/96yLdNtfBkvqcDpYVq6AKi)
(private to the product owner until shared). It shows the look; where it
and this document differ on what a screen does, this document wins.

- **The green bar** at the top of Home holds the sending pill, the GPS
  sign, the driver and their plate; on other screens, the way back and the
  title.
- **The road sign** says where to go: the town, large enough to read from
  the driver's seat, with its other name above it once the API sends one
  (`docs/architecture.md`, section 17).
- **The number plate** is how the vehicle is written, laid out as on the
  truck.
- **The road,** two lanes and a truck, fills Home when there is no load.

### Type

| Use | Size (sp) | Weight | Notes |
|---|---|---|---|
| The town on the road sign | 48 | 600 | Barlow Condensed |
| Screen title | 36 | 600 | Barlow Condensed; 27 in the bar |
| Section heading, load reference (7K3M) | 24 | 600 | Barlow Condensed |
| Main button | 26 | 600 | Barlow Condensed |
| Body | 18 | 400 | Barlow; line height 1.4, 1.55 for Ethiopic |
| Secondary | 16 | 400 | Barlow; never smaller |

Barlow is drawn from highway signs and number plates, and its condensed
cut lets a town's name be large and still fit a 360 dp phone. Both are
bundled. Ethiopic uses the phone's own font (Noto Sans Ethiopic on most
Android phones), tried on the pilot's phones before deciding whether to
bundle one.

### Sizes

| Element | Size |
|---|---|
| Main button | full width, 76 dp tall, at the bottom |
| Other buttons, list rows, reasons | 56 dp tall |
| Any tap target | 48 × 48 dp at least, 8 dp apart |
| Screen padding | 16 dp |
| Grid | 4 dp |

### Colour

- What a driver must read in sun has a contrast of 7:1 or more by day and
  by night (WCAG AAA): the text, the main button, the bar, what is late.
  Everything else has 4.5:1 at least. Tests check both.
- Each status has its look in the package's `status` and always shows with
  its word and its icon.
- Green is what to press and what is going well; yellow says late or
  waiting on the driver, and is the road's line; red is kept for trouble
  that needs action now.

### Icons, motion, sound

- lucide icons (`lucide-react-native`), the dashboard's set, always with a
  word beside them.
- Motion only to show where something went (a sheet rising); none when
  Android's "remove animations" is on.
- No sounds of the app's own; vibration as in section 8.

---

## 15. Accessibility

The documents name no standard. The app aims at WCAG 2.2 AA as it applies
to native apps, and AAA contrast for what matters most.

- Every control has a TalkBack label and role; the sending pill, the GPS
  indicator, toasts and notices are announced when they change.
- Text scales with Android's font size up to 200% without clipping;
  screens are tested at 100%, 130% and 200%.
- Nothing is told by colour alone (the map's and the list's status colours
  have words, unlike the requirements' AC-028.1 and AC-029.5 on the
  dashboard).
- Tap targets of 48 dp at least (section 14).
- Focus moves to the new screen's title, or to the first problem in a
  form.
- Plain words, short sentences, one idea a line; icons never alone.

---

## 16. A day with the app

The flows the design must make easy; each becomes an end-to-end test or a
pilot task (`docs/migration.md`).

1. **Morning at the depot, on Wi-Fi.** The driver opens Kiflet. Home shows
   two loads from yesterday evening's sync, at once, without waiting. The
   pull-down brings a third. They tap **Start trip** on the first; it says
   "Trip started · Undo", and the trip notification appears.
2. **Six hours without data.** The phone stays in a pocket, screen off.
   Positions are recorded every minute while moving, the GPS turns off at
   a long stop, and nothing is sent. The pill says "No signal". At the
   destination the driver taps **I've arrived**; after 15 minutes the load
   offers **Send it by SMS**, and they send it. The office sees the
   arrival from the SMS.
3. **The delivery, with weak signal.** **Record delivery**: the receiver's
   name from the suggestions, two photos, the signature, a quick note
   "Part delivered". Saved. The pill shows "2 waiting · Weak signal", and
   the sheet shows the delivery sending. Twenty minutes later: "All sent".
4. **The office cancels while the phone is offline.** The driver reports a
   delay on a load the office cancelled an hour before. When signal comes
   back, a notice: "Not applied: the office cancelled 4FJ8 before your
   update arrived." The load moves to Done as cancelled.
5. **The phone restarts at night.** The trip notification is gone; a
   reminder appears after boot. The driver opens Kiflet; recording starts
   again. The office sees a dashed gap in the trail with its length.
6. **Another driver takes the phone.** The first signs out ("2 updates have
   not been sent…"); the second signs in and sees only their own loads.
   The next day the first driver signs in on the same phone, and their two
   updates are sent.

---

## 17. Where this differs from the requirements

To be added to Appendix D of the backend's `docs/functional_requirements.md`
when the app ships.

| Requirement | What the app does | Why |
|---|---|---|
| AC-019.2 background tracking (D8 says "while the driver app is open") | records with the screen off, as the requirement asks | D8's reason was the web app; this app removes the departure |
| D8's "keep the screen on while charging" | dropped | only needed because the PWA records with the screen on |
| AC-021.5 photos at most 800 × 600 at 70% | 1280 px on the long side at 60%, about 150 KB, set by the server's config | 800 px is too small to read a stamped delivery paper; the file stays under the requirement's 500 KB |
| AC-014.4 encrypted data on the phone (D7) | not encrypted, still | D7's first reason (the web app) is gone; what remains: Android encrypts the phone's storage, the app's files are private to it, customers' details are hidden at sign-out, and an encryption key lost to a fault on a cheap phone would lose unsent deliveries. Reconsider if a customer asks |
| FR-025 offline maps (D4) | still not downloaded; the map caches what was viewed | storage on cheap phones; vector tiles may make a corridor small enough to reconsider after the pilot |
| AC-016.3 filters | three sections: on the road, next, done | a driver has a handful of loads |
| AC-039.1 a sync every 5 minutes online | every minute while open, as the PWA does; every 5 minutes in battery saver | each sync is small (1–2 KB) |
| AC-039.3 at most 50 events a batch | the server's limits (section 5 of the architecture) | as the PWA does today |
| Logistics.md: show drivers only the last 4 digits of customers' phones | full numbers | the driver calls them (AC-017.6) |

---

## 18. Open questions

| Question | Who answers | By |
|---|---|---|
| Ethiopian time of day and the Ethiopian calendar in the Amharic app | the native-speaker review, then drivers in the pilot | M6 |
| "Load" or "shipment" in English, and the Amharic for load and cargo | the review | M6 |
| Who owns the phones: the company or the driver? It decides how shared phones, data costs and lost phones are handled | the pilot company | M0 |
| What a paper proof of delivery looks like today: who signs, whether a stamp is used, which copy is kept. It decides whether to ask for a photo of the stamped paper | watching five deliveries in the pilot | M6 |
| Should a delivery by SMS (code 4) be offered in the app's SMS fallback? It records a delivery without a signature | the product owner | M3 |
| Drivers who read little: are pictures and words enough, or are spoken prompts needed? | the pilot | M6 |
| Fingerprint unlock instead of the PIN after the first sign-in | after the pilot | |
| iOS with Android, or later | the product owner (the backend's `docs/migration.md`, section 11) | M0 |
