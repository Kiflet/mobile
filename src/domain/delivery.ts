/** What the driver fills in; the photos and the signature are files. */
export interface DeliveryForm {
  recipientName: string;
  recipientPhone: string;
  notes: string;
  /** Why it was delivered away from the drop-off; empty when it wasn't. */
  locationReason: string;
}

export type Missing = "name" | "signature" | "note";

/**
 * What a delivery still needs before it can be saved, in the order of the
 * screen. The server refuses one without a name or a signature for good, so
 * the phone must never send it.
 */
export function missingFrom(form: DeliveryForm, hasSignature: boolean): Missing[] {
  const missing: Missing[] = [];
  if (!form.recipientName.trim()) missing.push("name");
  if (!hasSignature) missing.push("signature");
  if (form.locationReason === "other" && !form.notes.trim()) missing.push("note");
  return missing;
}
