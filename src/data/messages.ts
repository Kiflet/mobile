import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";

import type { Db } from "./db";
import { messages } from "./schema";

/** What the office wrote and the driver hasn't seen, newest first. */
export function unseenMessages(db: Db, driverId: string) {
  return db
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.driverId, driverId),
        isNull(messages.seenAt),
        isNotNull(messages.from),
      ),
    )
    .orderBy(desc(messages.at))
    .all();
}
