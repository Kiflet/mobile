import { and, eq } from "drizzle-orm";

import { effective } from "@/domain/load";

import type { Db } from "./db";
import { waitingFor } from "./outbox";
import { shipments } from "./schema";

/** One of the driver's loads as they see it, if the phone has it. */
export function loadOf(db: Db, driverId: string, id: string) {
  const load = db
    .select()
    .from(shipments)
    .where(and(eq(shipments.driverId, driverId), eq(shipments.id, id)))
    .get();
  return load && effective(load, waitingFor(db, driverId, id));
}
