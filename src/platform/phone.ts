import NetInfo from "@react-native-community/netinfo";
import * as Battery from "expo-battery";
import Constants from "expo-constants";
import { randomUUID } from "expo-crypto";
import { File } from "expo-file-system";
import { getLocales } from "expo-localization";
import { AppState, Linking, Platform, Vibration } from "react-native";

import { createApi } from "@/api/client";
import type { Db } from "@/data/db";
import { countBytes, tryNote } from "@/data/diag";
import { settingsOf } from "@/data/settings";
import { noteVersion } from "@/data/version";
import { isAlmostFull } from "@/domain/home";
import { preferredLanguage, resources } from "@/i18n";
import { chosenLanguage } from "@/session/language";
import { createRecorder } from "@/location/recorder";
import { signedInDriver } from "@/session/session";
import { createActivity, type AppPhone, type Opened } from "@/state/phone";
import { LONG_TOAST_MS, useToasts } from "@/state/toast";
import { fetchConfig, runSync, type SyncWork } from "@/sync/engine";
import { createScheduler } from "@/sync/scheduler";

import { freeKb, onDatabaseChange, openDatabase, storageKb } from "./database";
import { createGps, findPlace, turnOnLocation } from "./location";
import { media } from "./media";
import { tokens } from "./tokens";

const app = Constants.expoConfig;
const appVersion = app?.version ?? "";
const now = () => new Date();
/** With less, SQLite may fail to write. */
const NOTHING_LEFT_KB = 1024;

async function power() {
  const { batteryLevel, batteryState } = await Battery.getPowerStateAsync();
  return {
    battery: batteryLevel < 0 ? null : batteryLevel, // -1 when not known
    charging:
      batteryState === Battery.BatteryState.CHARGING ||
      batteryState === Battery.BatteryState.FULL,
  };
}

/** Opens the first of these links that something on the phone can. */
async function openLink(links: string[]) {
  for (const link of links) {
    try {
      await Linking.openURL(link);
      return;
    } catch {
      // No app for it: the next one.
    }
  }
}

/** Android's storage settings, or all of them on a phone that hides those. */
export async function freeSpace() {
  try {
    await Linking.sendIntent("android.settings.INTERNAL_STORAGE_SETTINGS");
  } catch {
    // Not Linking.openSettings: that page is Kiflet's, with "Clear storage" on it.
    await Linking.sendIntent("android.settings.SETTINGS").catch(() => undefined);
  }
}

/**
 * What a driver taps throws when it can't be saved, and the app would close. On
 * a phone with nothing left, `say` tells them why it wasn't saved instead.
 */
function catchFullPhone(say: () => void) {
  const otherwise = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error, isFatal) => {
    if (freeKb() < NOTHING_LEFT_KB) say();
    else otherwise(error, isFatal);
  });
}

let opened: Opened | null = null;

/**
 * The phone the app runs on, for the screens, and what starts its sync. Null
 * when the phone is so full that the database can't be opened. Once for as long
 * as Android keeps the app: swiped away while it records a trip, it goes on
 * without its screens, and opened again, has new ones.
 */
export const openPhone = (): Opened | null => (opened ??= open());

function open(): Opened | null {
  let db: Db;
  try {
    db = openDatabase();
  } catch (error) {
    if (isAlmostFull(freeKb())) return null;
    throw error;
  }

  /** This many short times, a moment apart. */
  function buzz(times: number) {
    if (!settingsOf(db, signedInDriver(db) ?? "").vibrate) return;
    Vibration.vibrate(Array.from({ length: times }, () => [80, 120]).flat());
  }

  const language = () =>
    chosenLanguage(db, signedInDriver(db)) ?? preferredLanguage(getLocales());

  const api = createApi({
    baseUrl: `${app?.extra?.apiUrl}/api/v1`,
    fetch: (input, init) => fetch(input, init),
    app: {
      version: appVersion,
      build: String(app?.android?.versionCode ?? ""),
      platform: Platform.OS,
    },
    language,
    onBytes: (up, down) => countBytes(db, now(), up, down),
    onVersion: (taken) => noteVersion(db, appVersion, taken),
  });

  const work = {
    db,
    api,
    tokens,
    now,
    appVersion,
    newId: randomUUID,
    random: Math.random,
    device: async () => ({ ...(await power()), storageKb: storageKb() }),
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
  const recordingBroke = (error: unknown) =>
    tryNote(db, now(), "recording_broke", String(error));

  const recorder = createRecorder({
    ...work,
    power,
    gps: createGps((error) => {
      recordingBroke(error);
      void recorder.look();
    }),
    notice(recording) {
      const words = resources[language()].translation.gps;
      if (recording === "off") return { title: words.off, body: words.offHelp };
      const isMore = recording === "parked" || recording === "saving";
      return { title: words.notice, body: words[isMore ? recording : "noticeHelp"] };
    },
    tell: (recording) => activity.setState({ recording }),
    onError: recordingBroke,
  });

  const phone: AppPhone = {
    ...work,
    onChange: onDatabaseChange,
    sync: createScheduler(
      (why) => runSync(work, why),
      (error) => tryNote(db, now(), "sync_broke", String(error)),
      // Every minute or so, and when the driver comes back to the app.
      (syncing) => activity.setState({ syncing, freeKb: freeKb() }),
    ),
    activity,
    buzz,
    dial: (number) => void openLink([`tel:${number}`]),
    open: (links) => void openLink(links),
    storageKb,
    freeSpace: () => void freeSpace(),
    turnOnLocation: () => void turnOnLocation().catch(recordingBroke).then(recorder.look),
    updateUrls: app?.extra?.updateUrls,
    media,
    findPlace,
    openSettings: () => void Linking.openSettings(),
  };

  catchFullPhone(() => {
    activity.setState({ freeKb: freeKb() });
    const words = resources[language()].translation.toast.full;
    useToasts.getState().say(words, undefined, LONG_TOAST_MS);
  });

  // Not with the screens, as the sync is: a trip goes on without them.
  onDatabaseChange(() => void recorder.look());
  AppState.addEventListener("change", (state) => {
    if (state === "active") void recorder.look();
  });
  void recorder.look();

  /**
   * Syncs now, when the network comes back, and when the app comes to the
   * screen; in between, each sync says when the next is due.
   */
  function startSync(): () => void {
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
  return { phone, startSync };
}
