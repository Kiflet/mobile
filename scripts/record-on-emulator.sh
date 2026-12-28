# Records a trip on the emulator, part of open-on-emulator.sh, which has just
# shown Home to a driver with a load who has allowed neither their location nor
# notifications. Allows both, then turns the screen off and drives: the positions must go on, less often
# when parked and as before after it, also once the app is swiped away. This is
# what no test in Node can show, nor the PWA do (docs/architecture.md, section 6).

ask() { adb shell "sqlite3 -cmd '.timeout 5000' $database \"$1\"" | tr -d '\r'; }
recorded() { ask "SELECT count(*) FROM positions;"; }
parked() { ask "SELECT value ->> '\$.parked' FROM meta WHERE key = 'trip:driver-1';"; }

# The truck is so many hundredths of a degree (1.1 km each) north of Mojo.
at() { adb emu geo fix 39.12 "8.$((60 + $1))" > /dev/null; }

# Waits until the command prints what is expected.
until_it_is() {
  local expected="$1" found
  shift
  for _ in $(seq 40); do
    found="$("$@")"
    if [ "$found" = "$expected" ]; then return; fi
    sleep 1
  done
  recording_failed "$* is still \"$found\", not \"$expected\""
}

recording_failed() {
  echo "Recording: $1."
  adb exec-out screencap -p > screens/failed-recording.png
  ask "SELECT kind, detail FROM diag_log ORDER BY seq DESC LIMIT 5;"
  ask "SELECT value FROM meta WHERE key LIKE 'trip:%';"
  adb shell dumpsys activity services "$app" | head -40
  adb shell dumpsys location | grep -F "$app" | head -20
  adb logcat -d -t 300 AndroidRuntime:E ReactNativeJS:V ExpoLocation:V '*:F' '*:S'
  exit 1
}

# Drives on from there, and says so once positions have come from it.
drive() {
  local before after
  before="$(recorded)"
  for i in 0 1 2 3 4 5; do
    at $(($1 + i))
    sleep 3
  done
  after="$(recorded)"
  if [ $((after - before)) -lt 3 ]; then
    recording_failed "$((after - before)) positions $2"
  fi
  echo "Recorded $((after - before)) positions $2."
}

at 0
tap "$(words en gps.turnOn)"
# Its "While using the app", which some Androids write in capitals.
see permission_allow_foreground_only_button location-asked
tap '[^"]*permission_allow_foreground_only_button'
see "$(words en home.silent)" silent-day
tap "$(words en home.allow)"
see permission_allow_button notices-asked
tap '[^"]*permission_allow_button'
see "$(words en gps.recording)" recording-day
if adb exec-out cat /data/local/tmp/ui.xml | grep -F "$(words en home.silent)" > /dev/null; then
  recording_failed "Home still says that notifications aren't allowed"
fi
follow recording
see "$(words en gps.recordingHelp)" recording-page-day
drive 1 "with the app on screen"

adb shell cmd statusbar expand-notifications
see "$(words en gps.notice)" recording-notice
adb shell cmd statusbar collapse

adb shell input keyevent KEYCODE_HOME
adb shell input keyevent KEYCODE_SLEEP
sleep 2
drive 10 "with the screen off"
until_it_is 1 parked
echo "Parked, with the screen off."
at 20
until_it_is 0 parked
drive 21 "after parking, with the screen still off"

# The sync is due in 15 seconds, on a timer that Android stops off screen. With
# no token it ends the session, which shows that it ran.
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb shell am force-stop "$app"
ask "UPDATE meta SET value = json_set(value, '\$.retryAt',
  CAST(strftime('%s', 'now') AS INTEGER) * 1000 + 15000) WHERE key = 'sync:driver-1';"
start no
sleep 3
adb shell input keyevent KEYCODE_HOME
drive 30 "while the sync waits, off screen"
until_it_is 0 ask "SELECT count(*) FROM meta WHERE key = 'driver';"
echo "The sync ran off screen."
adb shell am force-stop "$app"
adb shell "sqlite3 -bail $database" < scripts/sample-loads.sql

start no
see "$(words en gps.recording)" recording-again-day
task="$(adb shell dumpsys activity activities | grep -F "$app" |
  grep -oE 'Task\{[^ ]+ #[0-9]+' | head -1 | grep -oE '[0-9]+$')"
adb shell am stack remove "$task"
sleep 2
drive 40 "after the app was swiped away"
adb shell am start -W -n "$app/.MainActivity"
see "$(words en gps.recording)" reopened-day

adb shell cmd location set-location-enabled false
start no
see "$(words en gps.offHelp)" location-off-day
adb shell cmd location set-location-enabled true
see "$(words en gps.recording)" location-on-day
drive 50 "once the location was turned on again"
