import type { Details } from "./details";
import { metresBetween } from "./gps";
import { OTHER } from "./moves";
import type { Place } from "./outbox";
import type { Stroke } from "./signature";

/** What the driver fills in; the photos and the signature are files. */
export interface DeliveryForm {
  recipientName: string;
  recipientPhone: string;
  notes: string;
  /** Why it was delivered away from the drop-off; empty when it wasn't. */
  locationReason: string;
}

export const emptyForm: DeliveryForm = {
  recipientName: "",
  recipientPhone: "",
  notes: "",
  locationReason: "",
};

/** A delivery not saved yet, as the phone keeps it. */
export interface Draft extends DeliveryForm {
  /** A signature begun and not finished. */
  strokes?: Stroke[];
}

/** The server's limits, in characters. */
export const NAME_MOST = 120;
export const NOTES_MOST = 500;

export type Problem = "reason" | "name" | "phone" | "signature" | "note";

/**
 * What stands in the way of saving a delivery, in the order of the screen. The
 * server refuses one without a name or a signature for good, so the phone must
 * never send it.
 */
export function problemsOf(
  form: DeliveryForm,
  is: { signed: boolean; far: boolean },
): Problem[] {
  const problems: Problem[] = [];
  if (is.far && form.locationReason === "") problems.push("reason");
  if (!form.recipientName.trim()) problems.push("name");
  if (form.recipientPhone.trim() && !isMobile(form.recipientPhone)) {
    problems.push("phone");
  }
  if (!is.signed) problems.push("signature");
  if (is.far && form.locationReason === OTHER && !form.notes.trim()) {
    problems.push("note");
  }
  return problems;
}

/**
 * Whether the server can read this as an Ethiopian mobile number, in any of the
 * ways people write one. It leaves out a number that it can't, and nobody is
 * told: while the receiver stands there, a slip can still be put right.
 */
export function isMobile(number: string): boolean {
  const digits = number
    .trim()
    .replace(/^\+/, "")
    .replace(/[ .()-]/g, "");
  return /^(0|251)?[79]\d{8}$/.test(digits);
}

/** Who may be receiving it: whom the load names, then who signed there before. */
export function likelyRecipients(details: Details): string[] {
  const { consignee_name, customer_name, recent_recipients } = details;
  const names = new Map<string, string>();
  const named = consignee_name || customer_name || "";
  for (const name of [named, ...(recent_recipients ?? [])]) {
    const key = name.trim().toLowerCase();
    if (key && !names.has(key)) names.set(key, name.trim());
  }
  return [...names.values()].slice(0, 6);
}

/** The notes with these words too, on a line of their own; once. */
export function withNote(notes: string, words: string): string {
  const lines = notes.trim() === "" ? [] : notes.trim().split("\n");
  if (lines.includes(words)) return notes;
  return [...lines, words].join("\n").slice(0, NOTES_MOST);
}

/** How a place compares with the load's drop-off. */
export type PlaceCheck =
  | { is: "near" | "far"; metres: number }
  /** Nobody knows where the phone is. */
  | { is: "unknown" }
  /** The load says nowhere to compare it with. */
  | { is: "unpinned" };

export function checkPlace(details: Details, place: Place | null): PlaceCheck {
  if (!place) return { is: "unknown" };
  const { destination_lat: lat, destination_lng: lng, tolerance_m } = details;
  if (typeof lat !== "number" || typeof lng !== "number" || !tolerance_m) {
    return { is: "unpinned" };
  }
  const metres = metresBetween(place, { lat, lng });
  return { is: metres > tolerance_m ? "far" : "near", metres };
}
