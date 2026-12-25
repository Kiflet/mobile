import { defaultConfig, type Config } from "./config";
import type { OutboxEntry, OutboxItem } from "./outbox";
import { moveToText, smsFor, smsLink } from "./sms";

const moves = (...codes: string[]) => codes.map((to) => ({ to, move: to }));
const config: Config = {
  ...defaultConfig,
  moves: {
    assigned: moves("in_transit", "delivered"),
    in_transit: moves("arrived", "delayed", "issue", "delivered"),
    delayed: moves("in_transit", "arrived", "issue", "delivered"),
    arrived: moves("delivered", "issue", "in_transit"),
  },
  sms_commands: { in_transit: "ET {ref} 1", arrived: "ET {ref} 3", issue: "ET {ref} 5" },
  sms_fallback_after_s: 900,
};
const NOON = Date.parse("2026-11-20T09:00:00Z");
const minutesAgo = (n: number) => new Date(NOON - n * 60_000);

function item(entry: OutboxEntry, waited: number, sms: OutboxItem["sms"] = null) {
  const times = { recordedAt: minutesAgo(waited), sendAfter: null };
  return { ...entry, clientId: `${waited}`, shipmentId: "load-1", ...times, sms };
}
const to = (status: string, waited: number, sms?: OutboxItem["sms"]) =>
  item(
    { kind: "status", payload: { to: status, reason: "", note: "", place: null } },
    waited,
    sms,
  );
const delivery = item(
  {
    kind: "pod",
    payload: {
      ...{ recipientName: "Almaz", recipientPhone: "", notes: "" },
      ...{ locationReason: "", place: null },
    },
  },
  20,
);

/** Which move is offered: where it leads, or null. */
const offered = (officeHas: string, waiting: OutboxItem[], lastSync?: number) =>
  moveToText(config, officeHas, waiting, {
    now: new Date(NOON),
    lastSyncAt: lastSync === undefined ? null : minutesAgo(lastSync).getTime(),
  })?.payload.to ?? null;

test.each<[string, string, OutboxItem[], number | undefined, string | null]>([
  ["one that waited long enough", "in_transit", [to("arrived", 15)], 60, "arrived"],
  ["not before that", "in_transit", [to("arrived", 14)], 60, null],
  ["nor while there is data", "in_transit", [to("arrived", 40)], 10, null],
  [
    "on a phone that never synced",
    "in_transit",
    [to("arrived", 15)],
    undefined,
    "arrived",
  ],
  ["nothing without a move", "in_transit", [], 60, null],
  // The office doesn't know the trip began: it would refuse the arrival.
  [
    "the start before the arrival",
    "assigned",
    [to("in_transit", 200), to("arrived", 20)],
    300,
    "in_transit",
  ],
  [
    "then the arrival",
    "assigned",
    [to("in_transit", 200, "opened"), to("arrived", 20)],
    300,
    "arrived",
  ],
  [
    "the latest, past a delay that is over",
    "in_transit",
    [to("delayed", 90), to("in_transit", 60), to("arrived", 20)],
    300,
    "arrived",
  ],
  [
    "nothing when the load is back where the office has it",
    "in_transit",
    [to("delayed", 90), to("in_transit", 60)],
    300,
    null,
  ],
  [
    "one already texted, to open again",
    "in_transit",
    [to("arrived", 40, "opened")],
    300,
    "arrived",
  ],
  [
    "one texted, while a newer one hasn't waited yet",
    "assigned",
    [to("in_transit", 200, "opened"), to("arrived", 5)],
    300,
    "in_transit",
  ],
  ["no move the server takes no text for", "in_transit", [to("delayed", 40)], 300, null],
  [
    "nothing once a delivery waits",
    "in_transit",
    [to("arrived", 40), delivery],
    300,
    null,
  ],
])("offers %s", (_, officeHas, waiting, lastSync, expected) => {
  expect(offered(officeHas, waiting, lastSync)).toBe(expected);
});

test("writes the text as the server reads it", () => {
  expect(smsFor(config, "arrived", "7K3M")).toBe("ET 7K3M 3");
  expect(smsFor(config, "delayed", "7K3M")).toBeNull();
  expect(smsLink("6060", "ET 7K3M 5 ጎማ & wheel")).toBe(
    "sms:6060?body=ET%207K3M%205%20%E1%8C%8E%E1%88%9B%20%26%20wheel",
  );
});
