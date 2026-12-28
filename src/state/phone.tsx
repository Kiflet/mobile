import { sql } from "drizzle-orm";
import type { PictureRef } from "expo-camera";
import {
  createContext,
  use,
  useEffect,
  useMemo,
  useReducer,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";

import type { KeptFile } from "@/actions/draft";
import type { Work } from "@/actions/work";
import { rowOf, type Db } from "@/data/db";
import { syncStateOf } from "@/data/meta";
import type { Recording } from "@/domain/gps";
import type { Place } from "@/domain/outbox";
import type { Language } from "@/i18n";
import type { Push } from "@/push/push";
import { signedInDriver, type SessionWork } from "@/session/session";
import type { Scheduler } from "@/sync/scheduler";

/** What the screens show that isn't in SQLite, being true only now. */
export interface Activity {
  /** The phone has a network, whatever it is worth. */
  connected: boolean;
  syncing: boolean;
  /** Free on the phone, in KB, when last looked; null before that. */
  freeKb: number | null;
  /** How the trip is being recorded; null when there is none to record. */
  recording: Recording | null;
  /** Whether Kiflet may show notifications; null until it is known. */
  mayNotify: boolean | null;
}

export const createActivity = () =>
  createStore<Activity>(() => ({
    connected: true,
    syncing: false,
    freeKb: null,
    recording: null,
    mayNotify: null,
  }));

/** The files of a delivery (src/platform/media.ts). */
export interface Media {
  /** Makes the camera's picture small enough to send. It is no one's yet. */
  shrink(picture: PictureRef, to: { maxPx: number; quality: number }): Promise<string>;
  /** Moves such a picture to where the phone never clears it away. */
  keepPhoto(uri: string, shipmentId: string): Promise<KeptFile>;
  /** Keeps a signature, from a PNG in base64. */
  keepSignature(png: string, shipmentId: string): Promise<KeptFile>;
}

/** What the screens need of the phone (src/platform/phone.ts). */
export interface AppPhone extends SessionWork {
  /** Calls the listener after the database has changed. */
  onChange(listener: () => void): () => void;
  sync: Scheduler;
  activity: StoreApi<Activity>;
  /** Vibrates this many times, if the driver wants vibration at all. */
  buzz(times: number): void;
  /** Opens the phone's dialler with the number; the driver makes the call. */
  dial(number: string): void;
  /** Opens the first of these links that something on the phone can. */
  open(links: string[]): void;
  /** What Kiflet keeps on the phone, in KB. */
  storageKb(): number;
  /** Opens the phone's own storage settings, where the driver can free some. */
  freeSpace(): void;
  /** Asks for what recording the trip needs, or opens the settings that have it. */
  turnOnLocation(): void;
  /** Asks to be allowed notifications, or opens the settings that allow them. */
  allowNotices(): void;
  /** Names the kinds of notification, as Android's settings list them. */
  nameNotices(language: Language): void;
  /**
   * Calls the listener with each notification the driver taps, once, the one
   * that opened the app too; with null for one that is about nothing.
   */
  onTapped(listener: (push: Push | null) => void): () => void;
  /** Where a newer Kiflet is: its page on Google Play, and the website's. */
  updateUrls: { store: string; website: string };
  /** The app's own version. */
  appVersion: string;
  deleteFiles(uris: string[]): void;
  media: Media;
  /**
   * Where the phone is: as it knew it so many seconds ago at most, or as it
   * finds out within `waitS`, or else as it knew it in the last ten minutes.
   * Null when it can't tell. Never rejects.
   */
  findPlace(how: { knownS: number; waitS: number }): Promise<Place | null>;
  /** Opens the phone's own settings for Kiflet, where it can be allowed more. */
  openSettings(): void;
}

/** The phone once its database is open. */
export interface Opened {
  phone: AppPhone;
  /** Syncs now and from then on; returns what stops it. */
  startSync(): () => void;
}

const PhoneContext = createContext<AppPhone | null>(null);

export function PhoneProvider(props: { phone: AppPhone; children: ReactNode }) {
  return <PhoneContext value={props.phone}>{props.children}</PhoneContext>;
}

export function usePhone(): AppPhone {
  const phone = use(PhoneContext);
  if (!phone) throw new Error("No PhoneProvider above this screen");
  return phone;
}

/** How many rows were ever changed: another number after every change. */
const changes = (db: Db) => rowOf<{ n: number }>(db, sql`SELECT total_changes() AS n`).n;

/**
 * Reads from the database, and again after every change to it: a load as the
 * driver sees it comes from several tables. Reads are quick, and on the phone.
 */
export function useLive<T>(read: (db: Db) => T): T {
  const { db, onChange } = usePhone();
  useSyncExternalStore(onChange, () => changes(db));
  return read(db);
}

/**
 * The time by the server's clock, which due times are told by: the phone's may
 * be wrong. Later every minute, on a screen left open.
 */
export function useServerTime(driverId: string): Date {
  const { now } = usePhone();
  const [, tick] = useReducer((minutes: number) => minutes + 1, 0);
  useEffect(() => {
    const everyMinute = setInterval(tick, 60_000);
    return () => clearInterval(everyMinute);
  }, []);
  const offset = useLive((db) => syncStateOf(db, driverId).clockOffset);
  return new Date(now().getTime() + offset);
}

export const useActivity = (): Activity => useStore(usePhone().activity);

/** What the signed-in driver's actions need; null when nobody is signed in. */
export function useWork(): Work | null {
  const phone = usePhone();
  const driverId = useLive(signedInDriver);
  return useMemo(() => {
    if (!driverId) return null;
    const { db, now, newId, sync } = phone;
    return { db, driverId, now, newId, requestSync: sync.request };
  }, [phone, driverId]);
}
