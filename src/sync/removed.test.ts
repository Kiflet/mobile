import { deliver } from "@/actions/deliver";
import { move } from "@/actions/move";
import { messages } from "@/data/schema";

import { Driver, form } from "../../test/driver";
import { aLoad, aMessage } from "../../test/server";

let phone: Driver;
beforeEach(async () => {
  phone = await Driver.signedIn();
});

describe("a load taken off the driver", () => {
  test.each([
    ["reassigned", 1],
    ["unassigned", 1],
    ["cancelled", 0], // the office's message tells of it
  ])("%s: it goes, with its messages", async (reason, notes) => {
    phone.server.next({ shipments: [aLoad()], messages: [aMessage()] });
    await phone.sync();
    const cancelled = aMessage({ id: "message-2", kind: "cancelled" });
    phone.server.next({ removed: [{ id: "load-1", reason }], messages: [cancelled] });
    await phone.sync();
    expect(phone.load()).toBeUndefined();
    expect(phone.db.select().from(messages).all()).toMatchObject([{ id: "message-2" }]);
    expect(phone.told).toHaveLength(notes);
    if (notes) {
      expect(phone.told[0]).toMatchObject({
        kind: "removal",
        code: reason,
        shipmentRef: "7K3M",
      });
    }
  });

  test("while a move waited: one notice, not two", async () => {
    await phone.receive({});
    const id = phone.depart();
    phone.server.refusals.set(id, { code: "reassigned", message: "Another driver's" });
    phone.server.next({ removed: [{ id: "load-1", reason: "reassigned" }] });
    await phone.sync();
    expect(phone.load()).toBeUndefined();
    expect(phone.told).toMatchObject([{ id, kind: "refusal", code: "reassigned" }]);
  });

  test("with a delivery draft stays until the draft is saved and sent", async () => {
    await phone.receive({ status: "arrived" });
    phone.startDraft();
    phone.server.next({ removed: [{ id: "load-1", reason: "reassigned" }] });
    await phone.sync();
    expect(phone.load()).toMatchObject({ removedReason: "reassigned" });
    expect(phone.told).toHaveLength(1);

    const id = deliver(phone, { shipmentId: "load-1", form, place: null });
    phone.server.refusals.set(id, { code: "held_for_review" });
    await phone.sync();
    expect(phone.load()).toBeUndefined();
    expect(phone.told).toMatchObject([
      { code: "held_for_review", shipmentRef: "7K3M" },
      { code: "reassigned" },
    ]);
  });

  test("with a move not yet sent stays until it is answered", async () => {
    await phone.receive({});
    const id = move(phone, { shipmentId: "load-1", to: "in_transit", place: null })!;
    phone.server.next({ removed: [{ id: "load-1", reason: "cancelled" }] });
    await phone.sync();
    expect(phone.load()).toMatchObject({ pending: true, removedReason: "cancelled" });
    phone.wait(5000);
    phone.server.refusals.set(id, { code: "cancelled" });
    await phone.sync();
    expect(phone.load()).toBeUndefined();
    expect(phone.told).toMatchObject([{ id, code: "cancelled", shipmentRef: "7K3M" }]);
  });

  test("and given back is the driver's again", async () => {
    await phone.receive({ status: "arrived" });
    phone.startDraft();
    phone.server.next({ removed: [{ id: "load-1", reason: "unassigned" }] });
    await phone.sync();
    phone.server.next({ shipments: [aLoad({ status: "arrived" })] });
    await phone.sync();
    expect(phone.load()).toMatchObject({ removedReason: null });
  });
});

describe("a full download", () => {
  test("replaces the loads, but for those with a draft or something unsent", async () => {
    await phone.receive(
      {},
      { id: "load-2", ref: "4FJ8" },
      { id: "load-3", ref: "9PQR" },
      { id: "load-4", ref: "2ABC" },
    );
    phone.startDraft("load-2");
    move(phone, { shipmentId: "load-3", to: "in_transit", place: null });
    phone.server.next({ full: true, shipments: [aLoad({ id: "load-4", ref: "2ABC" })] });
    await phone.sync();
    expect(phone.load("load-1")).toBeUndefined();
    expect(phone.load("load-2")).toBeDefined();
    expect(phone.load("load-3")).toMatchObject({ status: "in_transit", pending: true });
    expect(phone.load("load-4")).toMatchObject({ removedReason: null });
    expect(phone.told).toEqual([]); // the server didn't say why
  });
});

test("a load over for a week goes; one still open stays", async () => {
  const long = { updated_at: "2026-11-01T08:00:00Z" };
  await phone.receive(
    { status: "delivered", ...long },
    { id: "load-2", ref: "4FJ8", ...long },
  );
  await phone.sync();
  expect(phone.load("load-1")).toBeUndefined();
  expect(phone.load("load-2")).toBeDefined();
});
