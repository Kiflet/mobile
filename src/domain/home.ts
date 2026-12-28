import type { SyncState } from "@/data/meta";

import { isFinished, type Config } from "./config";
import type { Recording } from "./gps";

interface Listed {
  status: string;
  priority: string;
  eta: Date | null;
  updatedAt: Date;
}

/** Most urgent first. One this version doesn't know goes with the normal ones. */
const priorities = ["urgent", "high", "normal"];
const rank = (priority: string) => {
  const at = priorities.indexOf(priority);
  return at < 0 ? priorities.indexOf("normal") : at;
};
const due = (load: Listed) => load.eta?.getTime() ?? Infinity;

/**
 * Home's three lists (docs/design.md, section 4). A load waits in `next` until
 * its driver sets off, and is `done` when the server's config has no move left
 * for it. Any other status, one this version doesn't know too, is on the road:
 * there it is seen first.
 */
export function sortLoads<L extends Listed>(config: Config, loads: readonly L[]) {
  const byUrgency = (a: L, b: L) =>
    rank(a.priority) - rank(b.priority) ||
    (due(a) < due(b) ? -1 : due(a) > due(b) ? 1 : 0);
  const isDone = (load: L) => isFinished(config, load.status);
  const isNext = (load: L) => load.status === "assigned";
  return {
    road: loads.filter((l) => !isDone(l) && !isNext(l)).sort(byUrgency),
    next: loads.filter((l) => !isDone(l) && isNext(l)).sort(byUrgency),
    done: loads
      .filter(isDone)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()),
  };
}

/** How the driver's work is reaching the office (docs/design.md, section 8). */
export type Sending =
  "sent" | "sending" | "waiting" | "noSignal" | "weak" | "server" | "paused";

export function sendingOf(now: {
  waiting: number;
  /** A sync is running. */
  syncing: boolean;
  /** The phone has a network, whatever it is worth. */
  connected: boolean;
  state: Pick<SyncState, "trouble" | "weak">;
}): Sending {
  const { trouble, weak } = now.state;
  if (trouble === "paused") return trouble;
  if (!now.connected) return "noSignal";
  if (now.waiting > 0 && now.syncing) return "sending";
  if (trouble === "no_answer") return weak ? "weak" : "server";
  if (trouble === "server") return "server";
  if (now.waiting === 0) return "sent";
  return weak ? "weak" : "waiting";
}

/** What stands in the driver's way, and Home's banner says. */
export type Warning =
  | "paused"
  | "full"
  | "silent"
  | Extract<Recording, "denied" | "imprecise" | "off" | "stopped">;

const isBlocked = (recording: Recording | null) =>
  recording === "denied" ||
  recording === "imprecise" ||
  recording === "off" ||
  recording === "stopped";

/** Less than 50 MB is free (AC-014.6). */
export const isAlmostFull = (freeKb: number) => freeKb < 50 * 1024;

/** The one to show: the most urgent (docs/design.md, section 4). */
export function warningOf(now: {
  state: Pick<SyncState, "trouble">;
  recording: Recording | null;
  /** Free on the phone, in KB; null until it is known. */
  freeKb: number | null;
  /** Whether Kiflet may show notifications; null until it is known. */
  mayNotify: boolean | null;
}): Warning | null {
  if (now.state.trouble === "paused") return "paused";
  if (isBlocked(now.recording)) return now.recording;
  if (now.freeKb !== null && isAlmostFull(now.freeKb)) return "full";
  if (now.mayNotify === false) return "silent";
  return null;
}
