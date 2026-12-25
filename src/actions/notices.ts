import { and, eq } from "drizzle-orm";

import { notices } from "@/data/schema";

import type { Work } from "./work";

/** The driver has read a notice. */
export function dismiss(work: Work, id: string): void {
  work.db
    .delete(notices)
    .where(and(eq(notices.id, id), eq(notices.driverId, work.driverId)))
    .run();
}
