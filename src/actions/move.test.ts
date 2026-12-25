import { loadOf } from "@/data/loads";
import { waitingFor } from "@/data/outbox";
import { UNDO_MS, undoOver } from "@/domain/outbox";

import { Phone } from "../../test/phone";
import { sendMessage } from "./message";
import { move, undo } from "./move";

const adama = { lat: 8.54, lng: 39.27 };
let phone: Phone;
let load: string;
beforeEach(() => {
  phone = new Phone();
  load = phone.addLoad();
});

const go = (to: string, reason?: string, note?: string) =>
  move(phone, { shipmentId: load, to, reason, note, place: adama });
const waiting = () => waitingFor(phone.db, phone.driverId, load);
const status = () => loadOf(phone.db, phone.driverId, load)?.status;

test("a move shows at once and waits, with its place, for the Undo to end", () => {
  const id = go("in_transit");
  expect(loadOf(phone.db, phone.driverId, load)).toMatchObject({
    status: "in_transit",
    pending: true,
  });
  expect(waiting()).toEqual([
    {
      clientId: id,
      shipmentId: load,
      kind: "status",
      payload: { to: "in_transit", reason: "", note: "", place: adama },
      recordedAt: phone.clock,
      sendAfter: new Date(phone.clock.getTime() + UNDO_MS),
      sms: null,
    },
  ]);
  expect(phone.syncs).toEqual([UNDO_MS]);
});

test("a second tap records nothing more", () => {
  go("in_transit");
  expect(go("in_transit")).toBeNull();
  expect(waiting()).toHaveLength(1);
  expect(phone.syncs).toHaveLength(1);
});

test("a delay can be reported again with another reason, or a note", () => {
  go("in_transit");
  go("delayed", "traffic");
  expect(go("delayed", "traffic")).toBeNull();
  go("delayed", "weather");
  go("delayed", "weather", " Hail at Awash ");
  expect(waiting().map((i) => i.payload)).toMatchObject([
    { to: "in_transit" },
    { reason: "traffic" },
    { reason: "weather" },
    { reason: "weather", note: "Hail at Awash" },
  ]);
});

test("Undo takes a move back within 5 seconds", () => {
  const id = go("in_transit")!;
  phone.wait(UNDO_MS - 1);
  expect(undo(phone, id)).toBe(true);
  expect(status()).toBe("assigned");
  expect(waiting()).toEqual([]);
  expect(undo(phone, id)).toBe(false);
});

test("Undo is over once the move may be sent", () => {
  const id = go("in_transit")!;
  phone.wait(UNDO_MS);
  expect(undo(phone, id)).toBe(false);
  expect(status()).toBe("in_transit");
});

test("only the load's last move can be undone; a message after it is fine", () => {
  const start = go("in_transit")!;
  const arrive = go("arrived")!;
  sendMessage(phone, load, "On my way");
  expect(undo(phone, start)).toBe(false);
  expect(undo(phone, arrive)).toBe(true);
  expect(status()).toBe("in_transit");
});

test("another driver can't undo it", () => {
  const id = go("in_transit")!;
  phone.driverId = "driver-2";
  expect(undo(phone, id)).toBe(false);
});

test("a clock set back keeps the order, and doesn't hold a move back", () => {
  go("in_transit");
  const before = phone.now();
  phone.wait(-2 * 3_600_000);
  go("arrived");
  const [start, arrive] = waiting();
  expect(undoOver(start!.sendAfter, phone.now())).toBe(true);
  expect(undoOver(arrive!.sendAfter, phone.now())).toBe(false);
  expect(arrive!.recordedAt.getTime()).toBe(before.getTime() + 1);
});

test("a load the phone doesn't have can't be moved", () => {
  expect(() =>
    move(phone, { shipmentId: "other", to: "arrived", place: null }),
  ).toThrow();
  expect(phone.syncs).toEqual([]);
});
