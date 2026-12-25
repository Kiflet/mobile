#!/usr/bin/env bash
# Installs the APK on the running emulator, turns the network off, chooses a
# language, and shows the sign-in screen in each language and theme. Fails
# unless its words are there; keeps a picture of each in screens/. The choice
# must outlive the app being stopped. Then opens the debug screen and
# tries to sign in, and checks the database the app made. Needs an emulator
# image that allows `adb root`, one without Google Play.
#
#   scripts/open-on-emulator.sh <apk>
set -euo pipefail

apk="$1"
app="et.kiflet.driver"
mkdir -p screens

words() { node -p "require('./src/i18n/$1.json').signIn.help"; }

# Waits until the screen has these words, and takes its picture.
see() {
  local expected="$1" name="$2"
  for _ in $(seq 30); do
    adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true
    if adb exec-out cat /sdcard/ui.xml | grep -F "$expected" > /dev/null; then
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

# Taps the middle of what has these words, on the screen `see` last saw.
tap() {
  local bounds x1 y1 x2 y2
  bounds="$(adb exec-out cat /sdcard/ui.xml | grep -oE "<node [^>]*\"$1\"[^>]*>" | sed -n 1p |
    grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | tr -c '0-9\n' ' ')" || {
    echo "There is no \"$1\" to tap."
    exit 1
  }
  read -r x1 y1 x2 y2 <<< "$bounds"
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
adb root
adb wait-for-device
found="$(adb shell "sqlite3 /data/data/$app/files/SQLite/kiflet.db \
  'PRAGMA user_version; PRAGMA journal_mode; SELECT count(*) FROM outbox;'" | tr -d '\r' | xargs)"
if [ "$found" != "$migrations wal 0" ]; then
  echo "The database is not as expected: \"$found\", not \"$migrations wal 0\"."
  exit 1
fi
echo "The database has its $migrations migration(s)."
