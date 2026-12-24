#!/usr/bin/env bash
# Installs the APK on the running emulator, turns the network off, and opens
# the app in each language and theme. Fails unless Home's words are on the
# screen; keeps a picture of each in screens/. Then checks the database the app
# made. Needs an emulator image that allows `adb root`, one without Google Play.
#
#   scripts/open-on-emulator.sh <apk>
set -euo pipefail

apk="$1"
app="et.kiflet.driver"
mkdir -p screens

words() { node -p "require('./src/i18n/$1.json').home.empty"; }

open() {
  local language="$1" night="$2" expected
  expected="$(words "$language")"
  adb shell am force-stop "$app"
  adb shell cmd locale set-app-locales "$app" --user 0 --locales "$language"
  adb shell cmd uimode night "$night"
  adb logcat -c
  adb shell am start -W -n "$app/.MainActivity"
  for _ in $(seq 30); do
    adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true
    if adb exec-out cat /sdcard/ui.xml | grep -F "$expected" > /dev/null; then
      sleep 1
      adb exec-out screencap -p > "screens/$language-night-$night.png"
      echo "Opened in $language, night mode $night."
      return
    fi
    sleep 2
  done
  adb exec-out screencap -p > "screens/failed-$language-night-$night.png"
  echo "The app opened in $language, night mode $night, without \"$expected\"."
  adb logcat -d -t 300 AndroidRuntime:E ReactNativeJS:V '*:F' '*:S'
  exit 1
}

adb install "$apk"
adb shell cmd connectivity airplane-mode enable
open en no
open en yes
open am no
open am yes

# The tests run the database code on Node's SQLite; this is the phone's.
migrations="$(node -p "require('./src/data/migrations/meta/_journal.json').entries.length")"
adb root
adb wait-for-device
found="$(adb shell "sqlite3 /data/data/$app/files/SQLite/kiflet.db \
  'PRAGMA user_version; PRAGMA journal_mode; SELECT count(*) FROM outbox;'" | tr -d '\r' | xargs)"
if [ "$found" != "$migrations wal 0" ]; then
  echo "The database is not as expected: \"$found\", not \"$migrations wal 0\"."
  exit 1
fi
echo "The database has its $migrations migration(s)."
