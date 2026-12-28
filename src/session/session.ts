import type { Api, SignedIn } from "@/api/client";
import { ApiError } from "@/api/errors";
import { write, type Db } from "@/data/db";
import { note } from "@/data/diag";
import { forgetAll } from "@/data/forget";
import { dropMeta, getMeta, setMeta, type Profile } from "@/data/meta";
import { waitingCount } from "@/data/outbox";
import { chooseSetting } from "@/data/settings";

import { keepLanguage } from "./language";

/** The driver's token, and whose it is. */
export interface Token {
  driverId: string;
  token: string;
}

/** Where the token is kept: SecureStore on the phone, never SQLite. */
export interface TokenStore {
  get(): Promise<Token | null>;
  set(token: Token): Promise<void>;
  clear(): Promise<void>;
}

export interface SessionWork {
  db: Db;
  api: Api;
  tokens: TokenStore;
  now(): Date;
  /** A new UUID. */
  newId(): string;
}

/** The driver signed in on this phone. */
export const signedInDriver = (db: Db): string | null => getMeta(db, "driver");

/** The app's ID for this phone, the same for every driver who uses it. */
export function deviceId(work: Pick<SessionWork, "db" | "newId">): string {
  return write(work.db, (tx) => {
    const known = getMeta(tx, "device_id");
    if (known) return known;
    const id = work.newId();
    setMeta(tx, "device_id", id);
    return id;
  });
}

/** Signs in with the phone number and PIN. Returns the driver's ID. */
export async function signIn(work: SessionWork, phone: string, pin: string) {
  const device_id = deviceId(work);
  return begin(work, await work.api.signIn({ phone, pin, device_id }));
}

/** Asks for a code by SMS. The answer is the same for a number nobody has. */
export async function requestPinReset(work: SessionWork, phone: string) {
  await work.api.requestPinReset(phone);
}

/** Sets a new PIN with the code, and signs in. Returns the driver's ID. */
export async function resetPin(
  work: SessionWork,
  phone: string,
  code: string,
  pin: string,
) {
  const device_id = deviceId(work);
  return begin(work, await work.api.confirmPinReset({ phone, code, pin, device_id }));
}

/**
 * The token first, then the driver: if the app dies between the two, the
 * token's driver isn't the one signed in, so nobody is (`currentToken`), and
 * one driver's work is never sent as another's.
 */
async function begin(work: SessionWork, answer: SignedIn): Promise<string> {
  const { driver, must_change_pin, token } = answer;
  await work.tokens.set({ driverId: driver.id, token });
  write(work.db, (tx) => {
    const known = getMeta(tx, `profile:${driver.id}`);
    setMeta(tx, `profile:${driver.id}`, {
      ...(known ?? noProfile),
      ...driver,
      must_change_pin,
    });
    // How the last session's syncs went says nothing of this one's.
    dropMeta(tx, `sync:${driver.id}`);
    dropMeta(tx, `left:${driver.id}`);
    // The server notifies a phone for as long as one sign-in lasts.
    dropMeta(tx, `push:${driver.id}`);
    setMeta(tx, "driver", driver.id);
    dropMeta(tx, "last_driver");
    const language = getMeta(tx, "language");
    if (language?.fresh) {
      chooseSetting(tx, driver.id, "language", language.code, work.now());
      setMeta(tx, "language", { ...language, fresh: false });
    }
    note(tx, work.now(), "signed_in");
  });
  return driver.id;
}

// The rest of the profile comes with the first sync.
const noProfile: Omit<Profile, "id" | "name" | "phone" | "company" | "must_change_pin"> =
  {
    vehicle: "",
    sms_number: "",
    office_phone: "",
    settings: { language: "", battery_saver: false, vibrate: true },
  };

/** The signed-in driver's token; null when it is missing or another's. */
export async function currentToken(
  work: Pick<SessionWork, "db" | "tokens">,
): Promise<Token | null> {
  const driverId = signedInDriver(work.db);
  if (!driverId) return null;
  const token = await work.tokens.get();
  return token?.driverId === driverId ? token : null;
}

/**
 * Changes the PIN. The office's temporary one, just used to sign in, is not
 * asked for again: `current` is then null.
 */
export async function changePin(work: SessionWork, current: string | null, next: string) {
  const token = await currentToken(work);
  if (!token) throw new ApiError(401, "unauthorized", "Not signed in");
  try {
    await work.api.changePin(token.token, { current_pin: current ?? "", new_pin: next });
  } catch (error) {
    if (error instanceof ApiError && isSignedOut(error)) await endSession(work, token);
    throw error;
  }
  write(work.db, (tx) => {
    const profile = getMeta(tx, `profile:${token.driverId}`);
    if (profile) {
      setMeta(tx, `profile:${token.driverId}`, { ...profile, must_change_pin: false });
    }
  });
}

/**
 * Signs out, at once: the driver's loads, messages and customers are hidden,
 * and what they did and hasn't been sent stays for their next sign-in. The
 * server is told when it can be reached; the token is gone either way.
 */
export async function signOut(work: SessionWork): Promise<void> {
  const token = await currentToken(work);
  await endSession(work, token, false);
  if (token) await work.api.signOut(token.token).catch(() => undefined);
}

/**
 * Deletes everything on this phone, every driver's, and signs out. What wasn't
 * sent is lost: the driver has been told how much that is.
 */
export async function deleteEverything(
  work: SessionWork & { deleteFiles(uris: string[]): void },
): Promise<void> {
  const token = await currentToken(work);
  await work.tokens.clear();
  const driverId = signedInDriver(work.db);
  if (driverId) keepLanguage(work.db, driverId);
  work.deleteFiles(forgetAll(work.db, work.now()));
  if (token) await work.api.signOut(token.token).catch(() => undefined);
}

/**
 * Whether the server's answer means this phone's session is over: ended from
 * elsewhere, or the driver deactivated. Only when Kiflet itself says so, with
 * its code: a captive portal's 401 must not sign a driver out.
 */
export function isSignedOut({ status, code }: ApiError): boolean {
  if (status === 401) return code !== "";
  return status === 403 && code !== "" && code !== "tenant_suspended";
}

/**
 * Ends the session `token` belonged to, on this phone. A session begun since,
 * while a request of the old one was on its way, is left alone. `ended` is
 * false when the driver signed out themselves.
 */
export async function endSession(
  work: Pick<SessionWork, "db" | "tokens" | "now">,
  token: Token | null,
  ended = true,
): Promise<void> {
  const kept = await work.tokens.get();
  if (token && kept && kept.token !== token.token) return;
  await work.tokens.clear();
  write(work.db, (tx) => {
    const driverId = getMeta(tx, "driver");
    if (!driverId) return;
    dropMeta(tx, "driver");
    setMeta(tx, "last_driver", { id: driverId, ended });
    keepLanguage(tx, driverId);
    note(tx, work.now(), "signed_out", `${waitingCount(tx, driverId)} waiting`);
  });
}

/**
 * What the sign-in screen says of the last session: whether it was ended for
 * the driver, how much of their work waits on the phone, and then their
 * number, so they only need the PIN.
 */
export function lastSession(db: Db) {
  const last = getMeta(db, "last_driver");
  return {
    ended: last?.ended ?? false,
    waiting: last ? waitingCount(db, last.id) : 0,
    phone: last?.ended ? (getMeta(db, `profile:${last.id}`)?.phone ?? "") : "",
  };
}
