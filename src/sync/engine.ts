import type { Schema } from "@kiflet/api";

import { ApiError, NoAnswer } from "@/api/errors";
import { configOf } from "@/data/config";
import type { Db } from "@/data/db";
import { note } from "@/data/diag";
import { forgetLongGone } from "@/data/forget";
import {
  changeSyncState,
  getMeta,
  setMeta,
  syncStateOf,
  type SyncState,
} from "@/data/meta";
import { settingsOf } from "@/data/settings";
import { isTooOld } from "@/data/version";
import { readConfig } from "@/domain/config";
import {
  currentToken,
  deviceId,
  endSession,
  isSignedOut,
  signedInDriver,
  type SessionWork,
  type Token,
} from "@/session/session";
import { deliveriesToUpload, uploadDelivery, type UploadWork } from "@/uploads/upload";

import { applyResponse } from "./apply";
import { TOLD_TO_WAIT_MS, backoffMs, waitLeft } from "./backoff";
import { releaseLease, takeLease } from "./lease";
import {
  buildRequest,
  hasMore,
  nextUndo,
  type BatchOptions,
  type Device,
} from "./request";

/** A round trip slower than this means a weak signal (AC-015.1). */
const WEAK_MS = 10_000;
/** The longest a `retryAt` can be ahead. */
const LONGEST_WAIT_MS = 15 * 60_000;
/** One run's round trips, a week's positions among them, need far fewer. */
const MOST_TRIPS = 50;
/** Enough to bring the largest batch down to one of each. */
const MOST_HALVINGS = 11;

export interface SyncWork extends SessionWork, UploadWork {
  api: SessionWork["api"];
  appVersion: string;
  device(): Promise<Device>;
  random(): number;
  /** The office's messages this phone hadn't, once they are stored. */
  onMessages?(messages: Schema<"DriverMessage">[]): void;
  /** Files on the phone that nothing needs any more. */
  deleteFiles?(uris: string[]): void;
}

/**
 * Why a sync is asked for. `asked`: the driver tapped Send now, so nothing
 * holds it back. `woken`: the network came back or the app was opened, which
 * ends the wait after failures, though not one the server asked for. `due`:
 * a timer or an action, which waits its turn.
 */
export type Why = "asked" | "woken" | "due";

/** When to run again, in milliseconds; null when nobody is signed in. */
export type Next = number | null;

/**
 * One run: sends all that may go and takes what changed, in as many round
 * trips as that needs. It keeps nothing in memory between runs: SQLite is its
 * state (docs/architecture.md, section 5).
 */
export async function runSync(work: SyncWork, why: Why): Promise<Next> {
  const { db } = work;
  const driverId = signedInDriver(db);
  if (!driverId) return null;

  const { trouble, retryAt } = syncStateOf(db, driverId);
  const told =
    trouble === "busy" ||
    trouble === "paused" ||
    // Not once Kiflet is updated: the server refused the version before.
    (trouble === "update" && isTooOld(db, work.appVersion));
  if (why === "due" || (why === "woken" && told)) {
    const left = waitLeft(retryAt, work.now(), LONGEST_WAIT_MS);
    if (left > 0) return left;
  }

  const holder = work.newId();
  const heldFor = takeLease(db, holder, work.now());
  if (heldFor > 0) return heldFor;
  try {
    const token = await currentToken(work);
    if (!token) {
      await endSession(work, null);
      return null;
    }
    return await new Run(work, token, holder).go();
  } finally {
    releaseLease(db, holder);
  }
}

/**
 * Another run took over while this one waited for an answer, or everything on
 * the phone was deleted.
 */
class LeaseLost extends Error {
  constructor(readonly heldFor: number) {
    super("the lease went to another run");
  }
}

class Run {
  private readonly driverId: string;
  /** Items the server will take later, or whose files wouldn't upload. */
  private readonly notNow = new Set<string>();

  constructor(
    private readonly work: SyncWork,
    private readonly token: Token,
    private readonly holder: string,
  ) {
    this.driverId = token.driverId;
  }

  async go(): Promise<Next> {
    const { db } = this.work;
    try {
      for (let trip = 0; trip < MOST_TRIPS; trip++) {
        await this.upload();
        if (!(await this.roundTrip())) break;
      }
    } catch (error) {
      return this.failed(error);
    }
    const { clockOffset } = syncStateOf(db, this.driverId);
    const serverNow = new Date(this.work.now().getTime() + clockOffset);
    const gone = forgetLongGone(db, this.driverId, serverNow);
    if (gone.length > 0) this.work.deleteFiles?.(gone);

    const saving = settingsOf(db, this.driverId).batterySaver;
    const { sync_interval_s, sync_interval_saving_s } = configOf(db);
    const interval = (saving ? sync_interval_saving_s : sync_interval_s) * 1000;
    return Math.min(interval, nextUndo(db, this.driverId, this.work.now()) ?? interval);
  }

  /** Whether this run may still write: the lease goes with all else deleted. */
  private isOurs() {
    return getMeta(this.work.db, "lease")?.holder === this.holder;
  }

  private checkOurs() {
    if (!this.isOurs()) throw new LeaseLost(0);
  }

  private renew() {
    this.checkOurs();
    const heldFor = takeLease(this.work.db, this.holder, this.work.now());
    if (heldFor > 0) throw new LeaseLost(heldFor);
  }

  /**
   * The files first: a delivery goes once they are all there. One whose files
   * can't be taken holds back its own load only.
   */
  private async upload() {
    const { db } = this.work;
    for (const delivery of deliveriesToUpload(db, this.driverId)) {
      if (this.notNow.has(delivery)) continue;
      this.renew();
      try {
        await uploadDelivery(this.work, this.token.token, delivery);
      } catch (error) {
        const server = error instanceof ApiError && error.status >= 500;
        if (error instanceof NoAnswer || server || isAboutUs(error)) throw error;
        this.notNow.add(delivery);
        note(db, this.work.now(), "upload_failed", `${delivery}: ${describe(error)}`);
      }
    }
  }

  /** Returns whether there is more to do at once. */
  private async roundTrip(): Promise<boolean> {
    const { db, api } = this.work;
    const device = await this.work.device();
    this.renew();
    const options = () => ({
      driverId: this.driverId,
      deviceId: deviceId(this.work),
      appVersion: this.work.appVersion,
      device,
      config: configOf(db),
      state: syncStateOf(db, this.driverId),
      now: this.work.now(),
      notNow: this.notNow,
    });

    const asked = options();
    const { config, state, now: started } = asked;
    const batch = buildRequest(db, asked);
    let answer;
    try {
      answer = await api.sync(this.token.token, batch.body);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 413) throw error;
      const halvings = smaller(db, asked, batch.body);
      if (halvings === null) throw error;
      changeSyncState(db, this.driverId, () => ({ halvings }));
      return true;
    }

    this.checkOurs();
    const now = this.work.now();
    const { received, later, spent } = applyResponse(db, answer, {
      driverId: this.driverId,
      batch,
      config,
      now,
      state: {
        weak: now.getTime() - started.getTime() > WEAK_MS,
        halvings: state.halvings,
      },
    });
    for (const id of later) this.notNow.add(id);
    // One the server gave no answer for waits for the next run, or it would
    // keep this one going for ever.
    const answered = new Set((answer.results ?? []).map((r) => r.client_id));
    for (const id of sentIn(batch.body)) if (!answered.has(id)) this.notNow.add(id);

    if (spent.length > 0) this.work.deleteFiles?.(spent);
    if (received.length > 0) this.work.onMessages?.(received);
    await this.refreshConfig(answer.config_etag);
    this.checkOurs();

    const uploads = deliveriesToUpload(db, this.driverId);
    if (answer.more || hasMore(db, options())) return true;
    if (uploads.some((id) => !this.notNow.has(id))) return true;
    // Everything went: the next batches start whole again.
    changeSyncState(db, this.driverId, () => ({ halvings: 0 }));
    return false;
  }

  /** Fetches the config when the server names another than the one held. */
  private async refreshConfig(etag: string) {
    const { db, now } = this.work;
    if (getMeta(db, "config")?.etag === etag) return;
    try {
      await fetchConfig(this.work);
    } catch (error) {
      // The last one serves until the next sync asks again.
      note(db, now(), "config_failed", describe(error));
    }
  }

  private async failed(error: unknown): Promise<Next> {
    const { db, random } = this.work;
    if (error instanceof LeaseLost) return error.heldFor;
    if (!this.isOurs()) return 0;
    const now = this.work.now();
    note(db, now, "sync_failed", describe(error));
    if (error instanceof ApiError && isSignedOut(error)) {
      await endSession(this.work, this.token);
      return null;
    }
    const wait = (trouble: SyncState["trouble"], ms: number) => {
      changeSyncState(db, this.driverId, ({ failures, weak }) => ({
        trouble,
        failures: failures + 1,
        retryAt: now.getTime() + ms,
        // Nothing gets through again and again: whatever the phone says of its
        // network, it is weak.
        weak: weak || (trouble === "no_answer" && failures >= 1),
      }));
      return ms;
    };
    const { failures } = syncStateOf(db, this.driverId);
    const backoff = backoffMs(failures + 1, random);
    if (!(error instanceof ApiError)) {
      return wait(error instanceof NoAnswer ? "no_answer" : "server", backoff);
    }
    if (error.code === "tenant_suspended") return wait("paused", TOLD_TO_WAIT_MS);
    if (error.status === 426) return wait("update", TOLD_TO_WAIT_MS);
    if (error.status === 429) {
      return wait("busy", Math.min(error.retryAfterMs ?? backoff, LONGEST_WAIT_MS));
    }
    return wait("server", backoff);
  }
}

/** The IDs of the driver's items in a request. */
const sentIn = ({ statuses, pods, messages }: Schema<"SyncRequest">) =>
  [...(statuses ?? []), ...(pods ?? []), ...(messages ?? [])].map((i) => i.client_id);

const carried = (body: Schema<"SyncRequest">) =>
  sentIn(body).length + (body.locations?.length ?? 0);

/** The halvings that make a refused request smaller; null when none does. */
function smaller(db: Db, asked: BatchOptions, body: Schema<"SyncRequest">) {
  const { state } = asked;
  for (let halvings = state.halvings + 1; halvings <= MOST_HALVINGS; halvings++) {
    const next = buildRequest(db, { ...asked, state: { ...state, halvings } });
    if (carried(next.body) < carried(body)) return halvings;
  }
  return null;
}

/** Whether the server refused the phone or the driver, not what was sent. */
const isAboutUs = (error: unknown) =>
  error instanceof ApiError &&
  (isSignedOut(error) ||
    error.code === "tenant_suspended" ||
    error.status === 426 ||
    error.status === 429);

/** For the diagnostics: what went wrong, without what was in it. */
function describe(error: unknown): string {
  if (error instanceof ApiError) {
    return `${error.status} ${error.code} ${error.requestId}`.trim();
  }
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

/** Takes the server's config, when it isn't the one the phone has. */
export async function fetchConfig(
  work: Pick<SyncWork, "api" | "db" | "now">,
): Promise<void> {
  const held = getMeta(work.db, "config");
  const fresh = await work.api.config(held?.etag ?? null);
  if (!fresh) return;
  setMeta(work.db, "config", fresh);
  const { problems } = readConfig(fresh.config);
  if (problems.length) {
    note(work.db, work.now(), "config_problem", problems.join(", "));
  }
}
