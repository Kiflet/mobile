#!/usr/bin/env bash
# Installs the APK on the running emulator, turns the network off, chooses a
# language, and shows the sign-in screen in each language and theme. Fails
# unless its words are there; keeps a picture of each in screens/. The choice
# must outlive the app being stopped. Then opens the debug screen and
# tries to sign in, and checks the database the app made. Last, signs a driver
# in by writing to it (scripts/sample-loads.sql), records a trip with the screen
# off (scripts/record-on-emulator.sh), taps notifications
# (scripts/notify-on-emulator.sh), and shows Home, a load, a report, the
# messages, and the menu with what it opens; records a delivery with the camera
# and a finger (scripts/deliver-on-emulator.sh); fills the phone, for the
# warning and Android's settings behind it; asks for an update; deletes
# everything on the phone, and checks that it is gone. Needs an emulator image
# that allows `adb root`, one without Google Play.
#
#   scripts/open-on-emulator.sh <apk>
set -euo pipefail

apk="$1"
app="et.kiflet.driver"
mkdir -p screens

words() { node -p "require('./src/i18n/$1.json').${2:-signIn.help}"; }

# Waits until the screen has these words, and takes its picture.
see() {
  local expected="$1" name="$2"
  for _ in $(seq 30); do
    adb shell uiautomator dump /data/local/tmp/ui.xml > /dev/null 2>&1 || true
    if adb exec-out cat /data/local/tmp/ui.xml | grep -F "$expected" > /dev/null; then
      sleep 1
      adb exec-out screencap -p > "screens/$name.png"
      echo "Seen: $name."
      return
    fi
    sleep 2
  done
  adb exec-out screencap -p > "screens/failed-$name.png"
  echo "\"$expected\" never came on the screen ($name)."
  adb logcat -d -t 300 AndroidRuntime:E ReactNativeJS:V '*:F' '*:S'
  exit 1
}

# The left, top, right and bottom of what has these words, on the screen `see`
# last saw. A field has the same words as its label, and comes last:
# `box <words> '$'`.
box() {
  adb exec-out cat /data/local/tmp/ui.xml | grep -oE "<node [^>]*\"$1\"[^>]*>" | sed -n "${2:-1}p" |
    grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | tr -c '0-9\n' ' ' || {
    echo "There is no \"$1\" on the screen." >&2
    return 1
  }
}

# Taps its middle.
tap() {
  local at x1 y1 x2 y2
  at="$(box "$@")"
  read -r x1 y1 x2 y2 <<< "$at"
  adb shell input tap $(((x1 + x2) / 2)) $(((y1 + y2) / 2))
}

# Starts the app, by night or not.
start() {
  adb shell am force-stop "$app"
  adb shell cmd uimode night "$1"
  adb logcat -c
  adb shell am start -W -n "$app/.MainActivity"
}

adb install "$apk"
adb shell cmd connectivity airplane-mode enable
start no
see "አማርኛ" language
tap "English"
see "$(words en)" en-day
tap "አማርኛ"
see "$(words am)" am-day
start yes
see "$(words am)" am-night
tap "English"
see "$(words en)" en-night

# Signing in without a network goes through all the app takes from the phone
# (src/platform/phone.ts), and must end in words, not in a crash.
adb shell am start -W -a android.intent.action.VIEW -d kiflet://debug "$app"
see "Sync, by hand" debug
tap "Sign in"
see "the network failed" debug-no-network

# The tests run the database code on Node's SQLite; this is the phone's.
migrations="$(node -p "require('./src/data/migrations/meta/_journal.json').entries.length")"
database="/data/data/$app/files/SQLite/kiflet.db"
adb root
adb wait-for-device
found="$(adb shell "sqlite3 $database \
  'PRAGMA user_version; PRAGMA journal_mode; SELECT count(*) FROM outbox;'" | tr -d '\r' | xargs)"
if [ "$found" != "$migrations wal 0" ]; then
  echo "The database is not as expected: \"$found\", not \"$migrations wal 0\"."
  exit 1
fi
echo "The database has its $migrations migration(s)."

# Opens a screen by its link.
follow() { adb shell am start -W -a android.intent.action.VIEW -d "kiflet://$1" "$app"; }

adb shell settings put secure show_ime_with_hard_keyboard 1
adb shell am force-stop "$app"
adb shell "sqlite3 -bail $database" < scripts/sample-loads.sql
start no
see "Unload at gate 3, not gate 1." home-day
. scripts/record-on-emulator.sh
start no
see "Unload at gate 3, not gate 1." home-recording-day
. scripts/notify-on-emulator.sh
follow loads/load-1
see "Start trip" load-day
tap "Start trip"
see "$(words en home.toSend)" load-started
follow loads/load-1/report/delayed
see "$(words en report.whyDelay)" report-day
tap "$(words en report.note)" '$'
sleep 3
see "$(words en report.send)" report-keyboard
follow loads/load-1/messages
see "Road works near Debre Markos. Take it slowly." messages-day
tap "$(words en messages.box)"
sleep 3
see "Unload at gate 3, not gate 1." messages-keyboard

adb shell am force-stop "$app"
# In Amharic, and with the trip started 20 minutes ago and no data for 30: the
# load offers to tell the office by SMS.
adb shell "sqlite3 -bail $database" << 'SQL'
UPDATE meta SET value = json_set(value, '$.code', 'am') WHERE key = 'language';
UPDATE outbox SET recorded_at = recorded_at - 1200000;
UPDATE meta SET value = json_set(value, '$.lastSyncAt', value ->> '$.lastSyncAt' - 1800000)
WHERE key = 'sync:driver-1';
SQL
start yes
see "$(words am home.road)" home-night
follow loads/load-1
see "$(words am sms.send)" load-night
follow menu
see "$(words am menu.look)" menu-night
tap "English"
see "$(words en menu.look)" menu-night-en
tap "$(words en menu.lookDay)"
sleep 3
see "$(words en menu.look)" menu-day
follow sending
see "1 thing is waiting to go" sending-day
# Android's own messages, with the text written and nothing sent. The
# emulator's are so old that Android says so first, over the text.
tap "$(words en sms.send)"
see "built for an older version of Android" sms-notice
tap "OK"
see "ET 4F2K 1" sms-written
follow loads/load-1
see "$(words en sms.again)" load-texted-day
follow messages
see "Unload at gate 3, not gate 1." all-messages-day
follow sms-codes
see "ET 4F2K 1" sms-day
follow change-pin
see "$(words en changePin.old)" change-pin-day
follow sign-out
see "$(words en leave.one)" sign-out-day
. scripts/deliver-on-emulator.sh

# Leaves the apps this many KB. What df counts as free, root alone may use.
fill() {
  local left
  left="$(adb shell stat -f -c "'%a %S'" /data | tr -d '\r' | awk '{ print int($1 * $2 / 1024) }')"
  adb shell fallocate -l $(((left - $1) * 1024)) "/data/local/tmp/full-$1"
}
# Takes what is left, and what Android frees after that, until the file that
# says so has gone: a phone this full empties the apps' caches when it next
# looks. And 4 MB of what is kept for root, since at exactly nothing Kiflet still
# opens: SQLite empties a file of 32 KB first, and writes it anew in that room.
keep_full() {
  adb shell 'cd /data/local/tmp && touch keep-full && n=0
    kb=$(($(stat -f -c %S /data) / 1024))
    keep=$(($(stat -f -c %f /data) - $(stat -f -c %a /data) - 4096 / kb))
    while [ -e keep-full ]; do
      left=$((($(stat -f -c %f /data) - keep) * kb))
      if [ $left -gt 0 ]; then fallocate -l ${left}k full-0-$n 2> /dev/null; fi
      n=$((n + 1))
      sleep 0.3
    done' &
}
fill 30000
start no
see "$(words en home.full)" home-full-day
tap "$(words en home.freeSpace)"
see 'package="com.android.settings"' storage-settings

# Nothing left. What is tapped can't be saved, and must not close the app; an
# app that is started can't open its database, until there is room again.
start no
follow loads/load-1
see "ve arrived" load-before-full
fill 0
keep_full
tap 'I[^ "]*ve arrived'
see "$(words en toast.full)" not-saved-day
# As Android does by itself, sooner or later.
adb shell pm trim-caches 999G
sleep 1
adb shell stat -f -c "'Blocks free: %a for the apps, %f for root.'" /data
start no
see "$(words en phoneFull.title)" phone-full-day
adb shell rm /data/local/tmp/keep-full
wait
adb shell rm "/data/local/tmp/full-*"
tap "[^\"]*$(words en phoneFull.again)"
see "$(words en home.road)" room-again-day

# As the server's 426 leaves it, for the version installed.
version="$(adb shell dumpsys package "$app" | tr -d '\r' | sed -n 's/.*versionName=//p')"
adb shell am force-stop "$app"
adb shell "sqlite3 -bail $database" <<< \
  "INSERT INTO meta (key, value) VALUES ('too_old', '\"$version\"');"
start no
see "$(words en update.title)" update-day
# There is no Google Play here: the website, in whatever opens it. For the eye.
tap "$(words en update.now)"
sleep 3
adb exec-out screencap -p > screens/update-website.png
adb shell am force-stop "$app"
adb shell "sqlite3 -bail $database" <<< "DELETE FROM meta WHERE key = 'too_old';"
start no
see "$(words en home.road)" home-again

# What is deleted must be gone from the file too, which only the phone's own
# SQLite can show.
follow storage
see "$(words en storage.month)" storage-day
tap "$(words en storage.delete)"
see "$(words en wipe.lost)" delete-all-day
tap "$(words en wipe.yes)"
see "$(words en signIn.help)" deleted-day
found="$(adb shell "sqlite3 $database" << 'SQL' | tr -d '\r' | tr '\n' ' '
SELECT count(*) FROM shipments;
SELECT count(*) FROM outbox;
SELECT trim(kind || ' ' || ifnull(detail, '')) FROM diag_log;
SQL
)"
if [ "$found" != "0 0 all_deleted " ]; then
  echo "Deleting everything left something, or failed to: \"$found\"."
  exit 1
fi
if adb shell "cat $database $database-wal" |
  grep -aE "Sheba Construction|Hawassa Textile" > /dev/null; then
  echo "A customer's name is still in the database's file."
  exit 1
fi
if [ -n "$(delivery_files)" ]; then
  echo "A delivery's photo or signature is still on the phone."
  exit 1
fi
echo "Everything was deleted."
