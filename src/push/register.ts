import type { Schema } from "@kiflet/api";

import { ApiError } from "@/api/errors";
import { tryNote } from "@/data/diag";
import { getMeta, setMeta, syncStateOf } from "@/data/meta";
import {
  currentToken,
  deviceId,
  signedInDriver,
  type SessionWork,
} from "@/session/session";

export interface RegisterWork extends SessionWork {
  platform: Schema<"PushToken">["platform"];
  /**
   * Where Expo finds this phone; null for a build that has no project there.
   * Rejects without a signal, and on a phone without Google Play services.
   */
  pushAddress(): Promise<string | null>;
}

/**
 * How long the server is taken to know the address. Expo may give the phone
 * another, and the server lets go of one that Google says is gone.
 */
const KNOWN_MS = 24 * 60 * 60_000;
/** After it couldn't be told. */
const FAILED_MS = 15 * 60_000;

/**
 * Tells the server where to notify this phone: after each sign-in, since the
 * server keeps it for as long as the sign-in lasts, and once a day after that
 * (docs/architecture.md, section 8). `look` sees whether it is time: call it
 * after a sync, which has just shown whether the server can be reached.
 */
export function createRegistrar(work: RegisterWork) {
  const { db } = work;
  let running = false;
  let failed = { driverId: "", at: 0 };
  /** The last reason, so that a phone that can never have pushes says so once. */
  let noted = "";

  const isWithin = (ms: number, at: number) =>
    // A clock put back must not make it wait for years.
    Math.abs(work.now().getTime() - at) < ms;

  function isDue(driverId: string) {
    const { trouble, lastSyncAt } = syncStateOf(db, driverId);
    if (trouble || lastSyncAt === null) return false;
    if (failed.driverId === driverId && isWithin(FAILED_MS, failed.at)) return false;
    const told = getMeta(db, `push:${driverId}`);
    return told === null || !isWithin(KNOWN_MS, told);
  }

  /** Whether the server has it now. */
  async function register(driverId: string): Promise<boolean> {
    const address = await work.pushAddress();
    const session = await currentToken(work);
    if (!address || session?.driverId !== driverId) return false;
    await work.api.registerPush(session.token, {
      token: address,
      platform: work.platform,
      device_id: deviceId(work),
    });
    // Signed in anew meanwhile, the server doesn't know it for that sign-in.
    if ((await currentToken(work))?.token !== session.token) return false;
    setMeta(db, `push:${driverId}`, work.now().getTime());
    return true;
  }

  /** Never rejects. */
  async function look(): Promise<void> {
    if (running) return;
    running = true;
    let driverId: string | null = null;
    try {
      driverId = signedInDriver(db);
      if (!driverId || !isDue(driverId)) return;
      const isTold = await register(driverId);
      if (!isTold) failed = { driverId, at: work.now().getTime() };
    } catch (error) {
      failed = { driverId: driverId ?? "", at: work.now().getTime() };
      const why = reasonOf(error);
      if (why !== noted) tryNote(db, work.now(), "push_not_registered", why);
      noted = why;
    } finally {
      running = false;
    }
  }
  return { look };
}

/** Its code alone: what Expo and Google say may name the address. */
function reasonOf(error: unknown): string {
  if (error instanceof ApiError) return `${error.status} ${error.code}`.trim();
  const { code, name } = Object(error) as { code?: unknown; name?: unknown };
  return String(code ?? name ?? "unknown");
}
