import type { Config } from "./config";
import type { OutboxItem } from "./outbox";

export type WaitingMove = Extract<OutboxItem, { kind: "status" }>;

/** The text that tells of this status, as the server reads it: "ET 7K3M 3". */
export const smsFor = (config: Config, status: string, ref: string) =>
  config.sms_commands[status]?.replace("{ref}", ref) ?? null;

/** Opens the phone's messages with the text written; the driver sends it. */
export const smsLink = (number: string, text: string) =>
  `sms:${number}?body=${encodeURIComponent(text)}`;

/**
 * Which of a load's waiting moves to send by SMS, once it has waited too long
 * for data (docs/design.md, section 5): the last one that leads on from where
 * the office has the load, since the server takes a text by the same rules as
 * the buttons. A trip both started and ended without data needs two, the start
 * first. When there is nothing more to tell, the last one the driver opened a
 * text for, to open again; null when there is none.
 *
 * `officeHas` is the load's status by the server, `waiting` the load's part of
 * the outbox. Times are the phone's.
 */
export function moveToText(
  config: Config,
  officeHas: string,
  waiting: readonly OutboxItem[],
  { now, lastSyncAt }: { now: Date; lastSyncAt: number | null },
): WaitingMove | null {
  // Whether a delivery may be told without its proof is not decided yet
  // (docs/design.md, section 18), and it says more than the moves before it.
  if (waiting.some(({ kind }) => kind === "pod")) return null;
  const moves = waiting.filter((item): item is WaitingMove => item.kind === "status");
  const told = moves.findLastIndex(({ sms }) => sms === "opened");
  const known = moves[told]?.payload.to ?? officeHas;
  const leadsOn = (config.moves[known] ?? []).map(({ to }) => to);

  const next = moves
    .slice(told + 1)
    .findLast(({ payload: { to } }) => to === known || leadsOn.includes(to));
  if (next && next.payload.to !== known && config.sms_commands[next.payload.to]) {
    const since = Math.max(next.recordedAt.getTime(), lastSyncAt ?? 0);
    if (now.getTime() - since >= config.sms_fallback_after_s * 1000) return next;
  }
  return moves[told] ?? null;
}
