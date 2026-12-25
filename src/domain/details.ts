import type { Schema } from "@kiflet/api";

export type Details = Partial<Schema<"DriverShipment">>;

/** The server's load as the phone stored it; an older one may lack a field. */
export const detailsOf = (load: { json: unknown }): Details =>
  (load.json ?? {}) as Details;

/** Where a load goes, in as few words as it has. */
export function townOf(load: { json: unknown; ref: string }): string {
  const { destination_city, destination_address } = detailsOf(load);
  return destination_city || destination_address || load.ref;
}

/**
 * Links to the way there, the best first: one any map app on the phone opens,
 * then one for the browser. By the office's pin, or the address without one.
 */
export function wayTo(details: Details): string[] {
  const { destination_lat: lat, destination_lng: lng } = details;
  if (typeof lat === "number" && typeof lng === "number") {
    const pin = `${lat},${lng}`;
    return [
      `geo:${pin}?q=${pin}`,
      `https://www.google.com/maps/dir/?api=1&destination=${pin}`,
    ];
  }
  const place = [details.destination_address, details.destination_city].filter(Boolean);
  if (place.length === 0) return [];
  const words = encodeURIComponent([...place, "Ethiopia"].join(", "));
  return [
    `geo:0,0?q=${words}`,
    `https://www.google.com/maps/search/?api=1&query=${words}`,
  ];
}

/** A weight as people say it: in kilograms, from 1,000 of them in tonnes. */
export function weightOf(kg: number | undefined) {
  if (!kg || kg < 0) return null;
  if (kg < 1000) return { unit: "kg", n: String(Math.round(kg * 10) / 10) } as const;
  return { unit: "tonnes", n: String(Math.round(kg) / 1000) } as const;
}
