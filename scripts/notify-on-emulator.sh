# Taps notifications on the emulator, part of open-on-emulator.sh, which shows
# Home to a driver with load-1. The emulator has no Google Play to bring a push,
# so this starts the app as Android does when one is tapped: with what the push
# carried. And checks the channels, without which Android shows no push.

notify_failed() {
  echo "Notifications: $1."
  adb exec-out screencap -p > screens/failed-notification.png
  adb logcat -d -t 300 AndroidRuntime:E ReactNativeJS:V '*:F' '*:S'
  exit 1
}

# Taps the push with this ID, which carried this.
tap_push() {
  local data="${2//\"/\\\"}"
  adb shell "am start -W -n $app/.MainActivity --es google.message_id $1 --es body \"$data\""
}

channels="$(adb shell dumpsys notification | tr -d '\r' | grep -F "mId='")"
for channel in work messages; do
  if ! grep -E "mId='$channel'.*mImportance=4" <<< "$channels" > /dev/null; then
    notify_failed "there is no channel \"$channel\" that is shown at once: $channels"
  fi
done
echo "The channels are there."

# The app wasn't running.
adb shell am force-stop "$app"
tap_push push-1 '{"type":"load_assigned","load_id":"load-1","ref":"4F2K"}'
see "Industrial park, gate 3" push-load-day
adb shell input keyevent KEYCODE_BACK
see "$(words en home.road)" push-home-day

# It was.
adb shell input keyevent KEYCODE_HOME
message='{"type":"message","load_id":"load-1","ref":"4F2K"}'
tap_push push-2 "$message"
see "Road works near Debre Markos. Take it slowly." push-message-day
adb shell input keyevent KEYCODE_BACK
see "$(words en home.road)" push-home-again-day

# Brought again, as when the app is opened from the recent ones: not a tap.
tap_push push-2 "$message"
sleep 3
see "$(words en home.road)" push-once-day

# A load that no sync has brought yet, and there is no signal.
tap_push push-3 '{"type":"load_assigned","load_id":"load-9","ref":"9ZZ9"}'
coming="$(words en load.coming)"
see "${coming/\{\{ref\}\}/9ZZ9}" push-coming-day
