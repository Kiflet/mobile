/** Where the phone was. */
export interface Place {
  lat: number;
  lng: number;
}

// What the driver did, as the phone keeps it. The sync turns it into the
// API's request, whose types are @kiflet/api's.

export interface MovePayload {
  /** The status it leads to, from the server's config. */
  to: string;
  reason: string;
  note: string;
  place: Place | null;
}

/** Its photos and signature are rows of `files`, owned by the client_id. */
export interface DeliveryPayload {
  recipientName: string;
  recipientPhone: string;
  notes: string;
  locationReason: string;
  place: Place | null;
}

export interface MessagePayload {
  text: string;
}

export type OutboxPayload = MovePayload | DeliveryPayload | MessagePayload;

/** What each kind of item carries. */
export type OutboxEntry =
  | { kind: "status"; payload: MovePayload }
  | { kind: "pod"; payload: DeliveryPayload }
  | { kind: "message"; payload: MessagePayload };

export type OutboxItem = OutboxEntry & {
  clientId: string;
  shipmentId: string;
  recordedAt: Date;
  sendAfter: Date | null;
  /** What the driver did when offered to send it by SMS (domain/sms.ts). */
  sms: "opened" | "declined" | null;
};

/** How long the driver has to undo a move, which isn't sent before. */
export const UNDO_MS = 5_000;

/**
 * Whether a move can no longer be undone, and so may be sent. One that would
 * wait longer than the Undo lasts means the phone's clock was set back since:
 * it must not wait hours for the clock to catch up.
 */
export function undoOver(sendAfter: Date | null, now: Date): boolean {
  if (sendAfter === null) return true;
  const left = sendAfter.getTime() - now.getTime();
  return left <= 0 || left > UNDO_MS;
}
