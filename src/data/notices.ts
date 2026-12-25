import { asc, eq } from "drizzle-orm";

import type { Db } from "./db";
import { notices } from "./schema";

/** What the driver hasn't said they have read, oldest first. */
export function noticesOf(db: Db, driverId: string) {
  return db
    .select()
    .from(notices)
    .where(eq(notices.driverId, driverId))
    .orderBy(asc(notices.at), asc(notices.id))
    .all();
}
