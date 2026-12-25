import type { Schema } from "@kiflet/api";

export type Config = Schema<"DriverConfig">;

/**
 * What the app goes by until it has the server's config, and for a field of it
 * that is missing or makes no sense. The numbers are the server's own of
 * November 2026. There is no status, move or reason here: those are the
 * server's to say.
 */
export const defaultConfig: Config = {
  app_name: "Kiflet",
  version: "",
  sms_number: "",
  statuses: [],
  transitions: {},
  moves: {},
  pod_from: [],
  delay_reasons: [],
  issue_reasons: [],
  location_reasons: [],
  labels: {},
  max_photos: 3,
  tile_url: "",
  tile_credit: "",
  gps: {
    moved_m: 75,
    interval_s: 60,
    max_interval_s: 300,
    parked_after_s: 600,
    parked_check_s: 300,
    parked_left_m: 150,
    max_accuracy_m: 500,
    saving_below_battery: 0.2,
    saving_interval_s: 900,
    saving_parked_check_s: 900,
    saving_max_accuracy_m: 3000,
  },
  photo_max_px: 1280,
  photo_quality: 0.6,
  sync_interval_s: 60,
  sync_interval_saving_s: 300,
  sms_commands: {},
  sms_fallback_after_s: 900,
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Whether `value` can stand where `like` does. No number of ours is negative. */
function fits(value: unknown, like: unknown): boolean {
  if (Array.isArray(like)) return Array.isArray(value);
  if (isObject(like)) return isObject(value);
  if (typeof like === "number") return Number.isFinite(value) && Number(value) > 0;
  return typeof value === typeof like;
}

/**
 * The server's config, with the default for each field missing or not valid;
 * `problems` names those. A field this version doesn't know is kept.
 */
export function readConfig(raw: unknown): { config: Config; problems: string[] } {
  const problems: string[] = [];
  function fill<T extends object>(defaults: T, from: unknown, path: string): T {
    const given = isObject(from) ? from : {};
    const filled: Record<string, unknown> = { ...given };
    for (const [key, like] of Object.entries(defaults)) {
      const name = path + key;
      if (!fits(given[key], like)) {
        problems.push(name);
        filled[key] = like;
      } else if (key === "gps") {
        filled[key] = fill(like as object, given[key], `${name}.`);
      }
    }
    return filled as T;
  }
  return { config: fill(defaultConfig, raw, ""), problems };
}

/** The kinds of words in the config's `labels`. */
export type LabelKind =
  "status" | "reason" | "priority" | "move" | "refusal" | "removal" | "held";

/**
 * The driver's words for one of the server's codes. A code newer than the
 * config reads as `otherwise`, or as itself: shown, never refused.
 */
export function labelOf(
  config: Config,
  language: string,
  kind: LabelKind,
  code: string,
  otherwise?: string | null,
): string {
  const words = config.labels[language]?.[kind]?.[code];
  return words || otherwise || config.labels.en?.[kind]?.[code] || code;
}

/**
 * Whether a load in this status is surely the driver's to move on: not when the
 * server doesn't say, for which nobody's location is recorded.
 */
export function isUnderWay(config: Config, status: string): boolean {
  return (config.moves[status]?.length ?? 0) > 0;
}

/** Whether a load in this status is over for the driver: no move leads on. */
export function isFinished(config: Config, status: string): boolean {
  return config.moves[status]?.length === 0;
}
