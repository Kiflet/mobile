import NetInfo from "@react-native-community/netinfo";
import * as Battery from "expo-battery";
import Constants from "expo-constants";
import { randomUUID } from "expo-crypto";
import { File } from "expo-file-system";
import { getLocales } from "expo-localization";
import { AppState, Platform, Vibration } from "react-native";

import { createApi } from "@/api/client";
import { countBytes, note } from "@/data/diag";
import { settingsOf } from "@/data/settings";
import { preferredLanguage } from "@/i18n";
import { signedInDriver } from "@/session/session";
import type { AppPhone } from "@/state/phone";
import { fetchConfig, runSync, type SyncWork } from "@/sync/engine";
import { createScheduler } from "@/sync/scheduler";

import { db, onDatabaseChange, storageKb } from "./database";
import { tokens } from "./tokens";

const app = Constants.expoConfig;
const appVersion = app?.version ?? "";
const now = () => new Date();
const settings = () => settingsOf(db, signedInDriver(db) ?? "");

const api = createApi({
  baseUrl: `${app?.extra?.apiUrl}/api/v1`,
  fetch: (input, init) => fetch(input, init),
  app: {
    version: appVersion,
    build: String(app?.android?.versionCode ?? ""),
    platform: Platform.OS,
  },
  language: () => settings().language || preferredLanguage(getLocales()),
  onBytes: (up, down) => countBytes(db, now(), up, down),
});

const work: SyncWork = {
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
  onMessages() {
    if (settings().vibrate) Vibration.vibrate([0, 120, 80, 120]);
  },
};

/** The phone the app runs on, for the screens. */
export const phone: AppPhone = {
  ...work,
  onChange: onDatabaseChange,
  sync: createScheduler(
    (why) => runSync(work, why),
    (error) => note(db, now(), "sync_broke", String(error)),
  ),
};

/**
 * Syncs now, when the network comes back, and when the app comes to the
 * screen; in between, each sync says when the next is due.
 */
export function startSync(): () => void {
  // NetInfo would otherwise ask a server of Google's, again and again, whether
  // the internet can be reached. Whether Kiflet can is what the sync finds out.
  NetInfo.configure({ reachabilityShouldRun: () => false });
  let connected = true;
  const network = NetInfo.addEventListener((state) => {
    const back = !connected && state.isConnected === true;
    connected = state.isConnected !== false;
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
