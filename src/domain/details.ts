import type { Schema } from "@kiflet/api";

export type Details = Partial<Schema<"DriverShipment">>;

/** The server's load as the phone stored it; an older one may lack a field. */
export const detailsOf = (load: { json: unknown }): Details =>
  (load.json ?? {}) as Details;
