// The one file that knows expo-location. Its newer API, `next`, which is still
// a beta: the older one can't change what it asks for while the app is off
// screen, where most of a trip is recorded (docs/architecture.md, section 6).
import {
  Location,
  LocationAccuracy,
  LocationProfile,
  PositionWatchHandle,
  type Position as Fix,
} from "expo-location/next";
import { Linking } from "react-native";

import type { Position } from "@/data/positions";
import type { Gps } from "@/location/recorder";
import type { AppPhone } from "@/state/phone";

let watch: { handle: PositionWatchHandle; asked: string } | null = null;

const positionOf = (fix: Fix): Position => ({
  lat: fix.coordinates.latitude,
  lng: fix.coordinates.longitude,
  accuracyM: fix.horizontalAccuracy,
  speedKph: fix.speed === null ? null : fix.speed * 3.6,
  heading: fix.heading,
  mocked: fix.mocked,
  at: fix.timestamp,
});

/** The service that Android lets go on with the screen off, and a watch in it. */
export function createGps(onError: (error: unknown) => void): Gps {
  return {
    async blocked() {
      const { granted, accuracy } = await Location.getForegroundPermissions();
      if (!granted) return "denied";
      if (accuracy !== LocationAccuracy.FULL) return "imprecise";
      return Location.hasLocationServicesEnabled() ? null : "off";
    },

    isRunning: () => watch !== null && Location.getBackgroundSessionStatus().unthrottled,

    async start({ exact, everyS }, { title, body }, onFix) {
      await Location.ensureBackgroundSessionStarted({
        notificationTitle: title,
        notificationBody: body,
      });
      const profile = exact
        ? LocationProfile.AUTOMOTIVE_NAVIGATION
        : LocationProfile.DEFAULT;
      const asked = `${profile} ${everyS}`;
      // Asked again, the phone would answer at once, each time.
      if (watch?.asked === asked) return;
      const handle = watch?.handle ?? new PositionWatchHandle(profile);
      const taken = handle.withProfile(profile).withInterval(everyS).restart();
      // It starts with its listener.
      if (!watch) handle.addListener((fix) => onFix(positionOf(fix)), onError);
      // Refused because it is turned off, it goes on by itself once it is on.
      const isFine = taken || !Location.hasLocationServicesEnabled();
      watch = { handle, asked: isFine ? asked : "" };
      if (!isFine) throw new Error("the phone refused to watch its location");
    },

    async stop() {
      watch?.handle.dispose();
      watch = null;
      await Location.stopBackgroundSession();
    },
  };
}

/** The truck may have moved on since. */
const PAST_MS = 10 * 60_000;

export const findPlace: AppPhone["findPlace"] = async ({ knownS, waitS }) => {
  try {
    const fix = await Location.getPosition({ maxCachedAge: knownS, timeout: waitS });
    if (!fix || Math.abs(Date.now() - fix.timestamp) > PAST_MS) return null;
    return { lat: fix.coordinates.latitude, lng: fix.coordinates.longitude };
  } catch {
    return null; // not allowed, or turned off, which Home says
  }
};

/**
 * Puts right, with the driver, what keeps Kiflet from recording: asks for the
 * permission, or opens the settings where Android asks no more.
 */
export async function turnOnLocation(): Promise<void> {
  const before = await Location.getForegroundPermissions();
  if (!before.granted || before.accuracy !== LocationAccuracy.FULL) {
    const after = await Location.requestForegroundPermissions();
    if (!after.granted || after.accuracy !== LocationAccuracy.FULL) {
      if (!after.canAskAgain) await Linking.openSettings();
      return;
    }
  }
  if (Location.hasLocationServicesEnabled()) return;
  const isOn = await Location.enableLocationServices().catch(() => null);
  // A phone without Google Play services can't ask; it has the settings.
  if (isOn === null) {
    await Linking.sendIntent("android.settings.LOCATION_SOURCE_SETTINGS");
  }
}
