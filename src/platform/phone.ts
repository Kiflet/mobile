import NetInfo from "@react-native-community/netinfo";
import * as Battery from "expo-battery";
import Constants from "expo-constants";
import { randomUUID } from "expo-crypto";
import { File } from "expo-file-system";
import { getLocales } from "expo-localization";
import { AppState, Linking, Platform, Vibration } from "react-native";

import { createApi } from "@/api/client";
import { countBytes, note } from "@/data/diag";
import { settingsOf } from "@/data/settings";
import { preferredLanguage } from "@/i18n";
import { chosenLanguage } from "@/session/language";
import { signedInDriver } from "@/session/session";
import { createActivity, type AppPhone } from "@/state/phone";
import { fetchConfig, runSync, type SyncWork } from "@/sync/engine";
import { createScheduler } from "@/sync/scheduler";

import { db, onDatabaseChange, storageKb } from "./database";
import { tokens } from "./tokens";

const app = Constants.expoConfig;
const appVersion = app?.version ?? "";
const now = () => new Date();

/** This many short times, a moment apart. */
function buzz(times: number) {
  if (!settingsOf(db, signedInDriver(db) ?? "").vibrate) return;
  Vibration.vibrate(Array.from({ length: times }, () => [80, 120]).flat());
}

/** Opens the first of these links that something on the phone can. */
async function open(links: string[]) {
  for (const link of links) {
    try {
      await Linking.openURL(link);
      return;
    } catch {
      // No app for it: the next one.
    }
  }
}

const api = createApi({
  baseUrl: `${app?.extra?.apiUrl}/api/v1`,
  fetch: (input, init) => fetch(input, init),
  app: {
    version: appVersion,
    build: String(app?.android?.versionCode ?? ""),
    platform: Platform.OS,
  },
  language: () =>
    chosenLanguage(db, signedInDriver(db)) ?? preferredLanguage(getLocales()),
  onBytes: (up, down) => countBytes(db, now(), up, down),
});

const work = {
  db,
  api,
  tokens,
  now,
  appVersion,
  newId: randomUUID,
  random: Math.random,
  async device() {
    const { batteryLevel, batteryState } = await Battery.getPowerStateAsync();
    return {
      battery: batteryLevel < 0 ? null : batteryLevel, // -1 when not known
      charging:
        batteryState === Battery.BatteryState.CHARGING ||
        batteryState === Battery.BatteryState.FULL,
      storageKb: storageKb(),
    };
  },
  readFile: (uri) => new File(uri).bytes(),
  deleteFiles(uris) {
    for (const uri of uris) {
      const file = new File(uri);
      if (file.exists) file.delete();
    }
  },
  onMessages: () => buzz(2),
} satisfies SyncWork;

const activity = createActivity();

/** The phone the app runs on, for the screens. */
export const phone: AppPhone = {
  ...work,
  onChange: onDatabaseChange,
  sync: createScheduler(
    (why) => runSync(work, why),
    (error) => note(db, now(), "sync_broke", String(error)),
    (syncing) => activity.setState({ syncing }),
  ),
  activity,
  buzz,
  dial: (number) => void open([`tel:${number}`]),
  open: (links) => void open(links),
  storageKb,
};

/**
 * Syncs now, when the network comes back, and when the app comes to the
 * screen; in between, each sync says when the next is due.
 */
export function startSync(): () => void {
  // NetInfo would otherwise ask a server of Google's, again and again, whether
  // the internet can be reached. Whether Kiflet can is what the sync finds out.
  NetInfo.configure({ reachabilityShouldRun: () => false });
  const network = NetInfo.addEventListener((state) => {
    const back = !activity.getState().connected && state.isConnected === true;
    activity.setState({ connected: state.isConnected !== false });
    if (back) void phone.sync.run("woken");
  });
  const screen = AppState.addEventListener("change", (state) => {
    if (state === "active") void phone.sync.run("woken");
  });
  // Before anyone signs in, too: that screen says where to send a text.
  fetchConfig(work).catch(() => undefined);
  void phone.sync.run("woken");
  return () => {
    network();
    screen.remove();
  };
}
