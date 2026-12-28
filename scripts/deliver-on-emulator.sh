# Records a delivery on the emulator, part of open-on-emulator.sh: with the
# phone's camera and a finger on its glass, the phone turned round, and the app
# closed before it is saved. Then looks at what is left in the app's files.
# None of this can a test in Node show (docs/architecture.md, section 7).

delivery_files() {
  adb shell "find /data/data/$app/files/drafts /data/data/$app/cache/ImageManipulator \
    -type f 2> /dev/null" | tr -d '\r'
}

delivery_failed() {
  echo "Delivery: $1."
  adb exec-out screencap -p > screens/failed-delivery.png
  ask "SELECT kind, detail FROM diag_log ORDER BY seq DESC LIMIT 5;"
  adb logcat -d -t 300 AndroidRuntime:E ReactNativeJS:V CameraX:W '*:F' '*:S'
  exit 1
}

look() { adb shell uiautomator dump /data/local/tmp/ui.xml > /dev/null 2>&1 || true; }

# Scrolls down until what has these words is on the screen, clear of the button
# at its bottom, or as far up as it goes. A tap in the middle of one half behind
# that button would press the button.
reach() {
  local at bottom before=""
  for _ in $(seq 12); do
    look
    at="$(box "$1" 2> /dev/null | head -1)" || at=""
    read -r _ _ _ bottom <<< "$at"
    if [ -n "$at" ] && { [ "$bottom" -lt 1900 ] || [ "$at" = "$before" ]; }; then
      return
    fi
    before="$at"
    adb shell input swipe 540 1500 540 900 400
    sleep 1
  done
  delivery_failed "\"$1\" is nowhere on the screen"
}

# Waits until what has these words can be pressed.
ready() {
  for _ in $(seq 30); do
    look
    if adb exec-out cat /data/local/tmp/ui.xml | grep -oE "<node [^>]*\"$1\"[^>]*>" |
      grep -F 'enabled="true"' > /dev/null; then
      return
    fi
    sleep 1
  done
  delivery_failed "\"$1\" can't be pressed"
}

# Where the truck is, on the meridian of the drop-off, which is at 8.70.
truck_at() { adb emu geo fix 39.12 "$1" > /dev/null; }

# A line on the pad, between two points in hundredths of its width and height.
stroke() {
  local x1 y1 x2 y2 w h
  read -r x1 y1 x2 y2 <<< "$pad"
  w=$((x2 - x1)) h=$((y2 - y1))
  adb shell input swipe $((x1 + w * $1 / 100)) $((y1 + h * $2 / 100)) \
    $((x1 + w * $3 / 100)) $((y1 + h * $4 / 100)) 300
}

# Turns the phone on its side, or back, by what its sensor feels.
turn() {
  local left right is
  adb emu sensor set acceleration "$1" > /dev/null
  for _ in $(seq 20); do
    sleep 1
    look
    pad="$(box "$(words en sign.box)")" || continue
    read -r left _ right _ <<< "$pad"
    is=upright
    if [ $((right - left)) -gt 1080 ]; then is=sideways; fi
    if [ "$is" = "$2" ]; then return; fi
  done
  delivery_failed "the pad didn't turn with the phone"
}

# The driver's language, and the colours: both were chosen in the menu.
prefer() {
  ask "UPDATE settings SET value = json_quote('$1') WHERE key = 'language';
    UPDATE meta SET value = json_quote('$2') WHERE key = 'look';"
}

adb shell am force-stop "$app"
ask "UPDATE shipments SET status = 'arrived' WHERE id = 'load-2';
  UPDATE meta SET value = json_set(value, '\$.retryAt',
    CAST(strftime('%s', 'now') AS INTEGER) * 1000 + 840000) WHERE key = 'sync:driver-1';"
truck_at 8.60
start no
reach "$(words en deliver.title)"
see "$(words en deliver.title)" home-arrived-day
tap "$(words en deliver.title)"
see " km from the drop-off" deliver-far-day
truck_at 8.701

reach "$(words en deliver.take)"
tap "$(words en deliver.take)"
see permission_allow_foreground_only_button camera-asked
tap '[^"]*permission_allow_foreground_only_button'
see "$(words en photo.shoot)" camera
# Not before the camera is.
ready "$(words en photo.shoot)"
tap "$(words en photo.shoot)"
see "$(words en photo.use)" photo-taken
tap "$(words en photo.use)"
see "1 of 3" deliver-photo-day

reach "$(words en deliver.sign)"
tap "$(words en deliver.sign)"
see "$(words en sign.title)" sign-day
pad="$(box "$(words en sign.box)")"
stroke 15 70 35 20
stroke 35 20 50 75
turn 9.81:0:0 sideways
stroke 40 45 80 60
see "$(words en sign.title)" sign-turned-day
turn 0:9.81:0 upright
see "$(words en sign.title)" sign-turned-back-day
tap "$(words en sign.done)"
reach "$(words en deliver.signAgain)"
see "$(words en deliver.signAgain)" deliver-signed-day

# Android closes an app whenever it needs the memory: all of it is still there.
adb shell am force-stop "$app"
prefer am night
near="$(words am deliver.near)"
start yes
follow loads/load-2/deliver
see "${near%%\{*}" deliver-night
reach "$(words am deliver.signAgain)"
see "$(words am deliver.signAgain)" deliver-signed-night
adb shell am force-stop "$app"
prefer en day
near="$(words en deliver.near)"
start no
reach "$(words en deliver.title)"
see "$(words en deliver.started)" home-begun-day
tap "$(words en deliver.title)"
see "${near%%\{*}" deliver-near-day
tap "Hawassa Textile"
sleep 1
tap "$(words en deliver.save)"
see "$(words en saved.saved)" saved-day

found="$(ask "SELECT payload ->> '\$.recipientName', payload ->> '\$.locationReason',
  round(payload ->> '\$.place.lat', 3) FROM outbox WHERE kind = 'pod';")"
if [ "$found" != "Hawassa Textile||8.701" ]; then
  delivery_failed "what is saved is \"$found\""
fi
kept="$(ask "SELECT kind, md5, bytes, uri FROM files ORDER BY kind;")"
if [ "$(cut -d'|' -f1 <<< "$kept" | xargs)" != "photo signature" ] ||
  [ "$(delivery_files | wc -l)" != 2 ]; then
  delivery_failed "the files are \"$kept\", and on the phone \"$(delivery_files)\""
fi
while IFS='|' read -r kind md5 bytes uri; do
  picture="screens/delivery-$kind.${uri##*.}"
  adb exec-out cat "${uri#file://}" > "$picture" < /dev/null
  if [ "$(md5sum < "$picture" | cut -d' ' -f1) $(wc -c < "$picture")" != "$md5 $bytes" ]; then
    delivery_failed "the $kind isn't the file it was, $bytes bytes and $md5"
  fi
  # A photo says nothing of the phone or the place beside its picture.
  is="$(file --brief "$picture")"
  echo "The $kind: $bytes bytes, $is."
  case "$kind: $is" in
    *Exif*) delivery_failed "the $kind carries what the camera wrote" ;;
    "photo: JPEG image"* | "signature: PNG image data, 1000 x"*) ;;
    *) delivery_failed "the $kind isn't a picture as it should be" ;;
  esac
done <<< "$kept"
tap "$(words en saved.home)"
see "$(words en home.road)" home-delivered-day
