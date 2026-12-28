import { configOf } from "@/data/config";
import type { Db } from "@/data/db";
import { loadsOf } from "@/data/loads";
import { syncStateOf } from "@/data/meta";
import { recordFix, restTrip, tripOf, type Position } from "@/data/positions";
import { settingsOf } from "@/data/settings";
import { isUnderWay } from "@/domain/config";
import { ageOf, askFor, isSaving, type Asked, type Recording } from "@/domain/gps";
import { sortLoads } from "@/domain/home";
import { after, ringDue } from "@/domain/timers";
import { signedInDriver } from "@/session/session";

/** What stands on the phone, in its notifications, while a trip is recorded. */
export interface Notice {
  title: string;
  body: string;
}

/** The phone's location (src/platform/location.ts). */
export interface Gps {
  /** What the driver has to put right first, if anything. */
  blocked(): Promise<"denied" | "imprecise" | "off" | null>;
  /**
   * Starts, or changes what is asked for, off screen too; but Android lets it
   * start only while the app is on screen. A fix's `at` is its own time.
   */
  start(asked: Asked, notice: Notice, onFix: (fix: Position) => void): Promise<void>;
  isRunning(): boolean;
  stop(): Promise<void>;
}

export interface Power {
  /** The phone's charge, from 0 to 1, when known. */
  battery: number | null;
  charging: boolean;
}

export interface RecorderWork {
  db: Db;
  now(): Date;
  newId(): string;
  gps: Gps;
  power(): Promise<Power>;
  /** In the driver's language. */
  notice(recording: Recording): Notice;
  /** Called when how the trip is recorded has changed. */
  tell(recording: Recording | null): void;
  onError(error: unknown): void;
}

/** A fix older than this isn't where the truck is: the phone had it by it. */
const OLD_MS = 60_000;
const AGAIN_MS = 5000;

/**
 * Records the trip while there is one (docs/architecture.md, section 6).
 * `look` sees whether there is, and what to ask of the phone's location for it:
 * call it when the database has changed and when the app comes to the screen.
 * It looks after each fix by itself.
 */
export function createRecorder(work: RecorderWork) {
  const { db, gps } = work;
  /** What the phone was last asked; null when nothing, or not known. */
  let given: string | null = null;
  /** Nothing runs: not known at first, as an earlier run of the app may have left it. */
  let idle = false;
  let told: Recording | null | undefined;
  let looking: Promise<void> | null = null;
  let again = false;
  let cancelRetry = () => undefined as void;
  /** How many times the notification was to be shown anew. */
  let shown = 0;

  /** Whose trip, and with which load; null when there is none to record. */
  function current() {
    const driverId = signedInDriver(db);
    if (!driverId) return null;
    const config = configOf(db);
    const theirs = loadsOf(db, driverId).filter(
      (load) => load.removedReason === null && isUnderWay(config, load.status),
    );
    const { road, next } = sortLoads(config, theirs);
    const load = road[0] ?? next[0];
    return load ? { driverId, shipmentId: load.id } : null;
  }

  function tell(recording: Recording | null) {
    if (recording !== told) work.tell(recording);
    told = recording;
  }

  async function stop() {
    if (idle) return;
    await gps.stop();
    idle = true;
    given = null;
  }

  const isSavingWith = (driverId: string, power: Power) => {
    const chosen = settingsOf(db, driverId).batterySaver;
    return isSaving(configOf(db).gps, { chosen, ...power });
  };

  async function lookOnce() {
    const [blocked, power] = await Promise.all([gps.blocked(), work.power()]);
    // Nothing is waited for from here until the phone is asked: the driver may
    // sign out, or delete everything, in between.
    const trip = current();
    if (!trip) {
      await stop();
      return tell(null);
    }
    const { driverId } = trip;
    if (!settingsOf(db, driverId).shareLocation) {
      await stop();
      return tell("paused");
    }
    if (blocked === "denied" || blocked === "imprecise") {
      await stop();
      return tell(blocked);
    }
    if (!gps.isRunning()) {
      given = null;
      restTrip(db, driverId);
    }
    const { parked } = tripOf(db, driverId);
    const saving = isSavingWith(driverId, power);
    // Turned off, it is asked for all the same: it goes on by itself then, when
    // the driver turns it on, which may be without opening Kiflet.
    const recording: Recording =
      blocked ?? (parked ? "parked" : saving ? "saving" : "recording");
    const asked = askFor(configOf(db).gps, { parked }, saving);
    const notice = work.notice(recording);
    const wanted = JSON.stringify([driverId, asked, notice, shown]);
    // Nothing says when it is turned on.
    if (blocked === "off") lookSoon();
    if (wanted !== given) {
      idle = false;
      try {
        await gps.start(asked, notice, (fix) => void onFix(fix).catch(work.onError));
        given = wanted;
      } catch (error) {
        // Without Google's services, a phone can't start while it is off.
        if (blocked !== "off") throw error;
        given = null;
      }
    }
    tell(recording);
  }

  function lookSoon() {
    cancelRetry();
    cancelRetry = after(AGAIN_MS, () => void look());
  }

  /** Sees what is to be recorded now, and how. Never rejects. */
  function look(): Promise<void> {
    again = true;
    looking ??= (async () => {
      try {
        while (again) {
          again = false;
          await lookOnce();
        }
      } catch (error) {
        given = null;
        if (told !== "stopped") work.onError(error);
        tell("stopped");
        lookSoon();
      } finally {
        looking = null;
      }
    })();
    return looking;
  }

  /** Android has dropped the notification, if it wasn't allowed to show any. */
  function showNotice(): Promise<void> {
    shown++;
    return look();
  }

  async function onFix(fix: Position) {
    // Off screen, the sync's own timers wait for this.
    ringDue();
    const power = await work.power();
    const trip = current();
    if (trip && settingsOf(db, trip.driverId).shareLocation) {
      const { driverId, shipmentId } = trip;
      const now = work.now().getTime();
      const age = ageOf(fix.at, now, syncStateOf(db, driverId).clockOffset);
      if (age <= OLD_MS) {
        const saving = isSavingWith(driverId, power);
        const position = { ...fix, at: now - age };
        const { battery } = power;
        recordFix({ ...work, driverId }, position, { shipmentId, saving, battery });
      }
    }
    await look();
  }

  return { look, showNotice };
}

export type Recorder = ReturnType<typeof createRecorder>;
