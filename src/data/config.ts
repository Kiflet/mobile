import { readConfig, type Config } from "@/domain/config";

import type { Db } from "./db";
import { getMeta } from "./meta";

/** The server's config as the phone last had it, with defaults for the rest. */
export function configOf(db: Db): Config {
  return readConfig(getMeta(db, "config")?.config).config;
}
