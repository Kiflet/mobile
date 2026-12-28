import { move } from "@/actions/move";
import { sendMessage } from "@/actions/message";
import { answerSmsOffer } from "@/actions/sms";
import { getMeta, setMeta } from "@/data/meta";
import { smsOffers } from "@/data/sms";
import { createRegistrar } from "@/push/register";
import { signIn } from "@/session/session";
import { waitingPositions } from "@/sync/request";

import { MINUTE } from "../driver";
import { Office, text } from "./office";
import { RealPhone } from "./phone";

// The cases the engine must pass before a screen is built on it
// (docs/migration.md, M2): the backend's docs/E2E_TEST_GUIDE.md, section 5,
// and the change feed's own. They share one demo company, so each books its
// own loads, and the one that suspends the company comes last.
let office: Office;
let phone: RealPhone;
let load: string;

beforeAll(async () => {
  office = await Office.signedIn();
  await office.allowManyLoads();
});
beforeEach(async () => {
  phone = await RealPhone.of(1);
  load = await office.book(phone.driverId);
  await phone.sync();
  expect(phone.load(load)).toMatchObject({ status: "assigned", pending: false });
});

test("a move made offline arrives, and is the office's too", async () => {
  phone.depart(load);
  sendMessage(phone, load, "Leaving Kality");
  await phone.sync();
  expect(phone.waiting).toBe(0);
  expect(phone.told).toEqual([]);
  expect(phone.load(load)).toMatchObject({ status: "in_transit", pending: false });
  expect(await office.get(`/app/shipments/${load}`)).toContain("Leaving Kality");
});

test("a lost answer: sent again, taken once, with no false notice (R3)", async () => {
  phone.depart(load);
  move(phone, { shipmentId: load, to: "arrived", place: null });
  sendMessage(phone, load, "At the gate, sent twice");
  phone.undoOver();
  phone.loseNext = true;
  await phone.sync();
  expect(phone.state.trouble).toBe("no_answer");
  expect(phone.waiting).toBe(3);
  await phone.sync();
  expect(phone.waiting).toBe(0);
  expect(phone.told).toEqual([]);
  expect(phone.load(load)).toMatchObject({ status: "arrived", pending: false });
  const page = await office.get(`/app/shipments/${load}`);
  expect(page.split("At the gate, sent twice")).toHaveLength(2);
});

test("a phone clock hours slow: the times are corrected (R2)", async () => {
  phone.skew = -5 * 60 * MINUTE;
  phone.depart(load);
  await phone.sync();
  expect(phone.told).toEqual([]);
  const { picked_up_at } = phone.load(load)!.json as { picked_up_at: string };
  expect(Math.abs(Date.parse(picked_up_at) - Date.now())).toBeLessThan(MINUTE);
  expect(phone.state.clockOffset).toBeGreaterThan(4.9 * 60 * MINUTE);
});

test("a trip told by SMS while offline: the sync brings the same moves, none refused", async () => {
  phone.depart(load);
  move(phone, { shipmentId: load, to: "arrived", place: null });
  phone.undoOver();
  // As the app offers them, once they have waited: the start, then the arrival.
  const sent = [];
  for (let n = 0; n < 2; n++) {
    const later = new Date(phone.now().getTime() + 16 * MINUTE);
    const [offer] = smsOffers(phone.db, phone.driverId, later, load);
    sent.push([offer?.move.payload.to, await text("0912345601", offer!.command)]);
    answerSmsOffer(phone, offer!.move.clientId, "opened");
  }
  expect(sent).toEqual([
    ["in_transit", "recorded"],
    ["arrived", "recorded"],
  ]);
  await phone.sync();
  expect(phone.waiting).toBe(0);
  expect(phone.told).toEqual([]);
  expect(phone.load(load)).toMatchObject({ status: "arrived", pending: false });
});

test("a load cancelled while offline: the move isn't applied, and it says so", async () => {
  await office.cancel(load);
  const id = phone.depart(load);
  await phone.sync();
  expect(phone.told).toMatchObject([{ id, kind: "refusal", code: "cancelled" }]);
  expect(phone.told[0]?.shipmentRef).toBeTruthy();
  expect(phone.waiting).toBe(0);
  expect(phone.load(load)?.status ?? "cancelled").toBe("cancelled");
  expect(phone.heard).toMatchObject([{ kind: "cancelled", shipment_id: load }]);
});

test("the server is told where to notify the phone", async () => {
  let asked = 0;
  const registrar = createRegistrar({
    ...phone,
    platform: "android",
    pushAddress: async () => {
      asked++;
      return `ExponentPushToken[${phone.newId()}]`;
    },
  });
  await registrar.look();
  await registrar.look(); // it has it, so it isn't asked again
  expect(asked).toBe(1);
  expect(getMeta(phone.db, `push:${phone.driverId}`)).not.toBeNull();
});

test("a delivery, with its photo and signature", async () => {
  phone.depart(load);
  phone.deliver(load);
  await phone.sync();
  expect(phone.waiting).toBe(0);
  expect(phone.told).toEqual([]);
  expect(phone.load(load)).toMatchObject({ status: "delivered", pending: false });
  expect(phone.deleted).toHaveLength(2);
});

test("a delivery on a reassigned load is held for review, never lost", async () => {
  const other = await RealPhone.of(2);
  phone.depart(load);
  await phone.sync();
  await office.assign(load, other.driverId);
  const id = phone.deliver(load);
  await phone.sync();
  expect(phone.told).toMatchObject([{ id, code: "held_for_review" }]);
  expect(phone.load(load)).toBeUndefined();
  expect(phone.waiting).toBe(0);
  const page = await office.get(`/app/shipments/${load}`);
  expect(page).toContain("Delivery to review");
  await other.sync();
  expect(other.load(load)).toBeDefined();
});

test("a load reassigned, or taken away, while offline: gone, with the reason", async () => {
  const other = await RealPhone.of(2);
  const second = await office.book(phone.driverId);
  await phone.sync();
  await office.assign(load, other.driverId);
  await office.unassign(second);
  await phone.sync();
  expect(phone.load(load)).toBeUndefined();
  expect(phone.load(second)).toBeUndefined();
  expect(phone.told.map(({ kind, code }) => [kind, code])).toEqual([
    ["removal", "reassigned"],
    ["removal", "unassigned"],
  ]);
});

test("a cursor the server can't honour: everything again, but what is unsent stays", async () => {
  const [drafted, moved, gone] = [
    await office.book(phone.driverId),
    await office.book(phone.driverId),
    await office.book(phone.driverId),
  ];
  await phone.sync();
  phone.startDraft(drafted);
  move(phone, { shipmentId: moved, to: "in_transit", place: null }); // not yet to go
  for (const id of [drafted, moved, gone]) await office.unassign(id);
  setMeta(phone.db, `cursor:${phone.driverId}`, { schema: 1, cursor: "not a cursor" });
  await phone.sync();
  expect(phone.load(load)).toMatchObject({ removedReason: null });
  expect(phone.load(drafted)).toBeDefined();
  expect(phone.load(moved)).toMatchObject({ status: "in_transit", pending: true });
  expect(phone.load(gone)).toBeUndefined();
  expect(getMeta(phone.db, `cursor:${phone.driverId}`)?.cursor).not.toBe("not a cursor");

  phone.undoOver();
  await phone.sync();
  expect(phone.told).toMatchObject([{ code: "not_found" }]);
  expect(phone.load(moved)).toBeUndefined();
});

test("a day of positions arrives whole", async () => {
  phone.depart(load);
  await phone.sync();
  const day = 24 * 60;
  phone.wait(-(day - 1) * MINUTE);
  phone.drive(day, phone.driverId, load);
  phone.wait((day - 1) * MINUTE);
  await phone.sync();
  expect(waitingPositions(phone.db, phone.driverId)).toBe(0);
  expect(phone.stored).toBe(day);
  // The office sees a load's from when it was booked, a moment ago: the last.
  const csv = await office.get(`/app/shipments/${load}/locations.csv`);
  expect(csv.trim().split("\n")).toHaveLength(1 + 1);
});

test("the config is the real one, and is not fetched again for nothing", async () => {
  const held = getMeta(phone.db, "config");
  expect(held?.config).toMatchObject({ labels: { am: { status: {} } } });
  const fetched = jest.spyOn(phone.api, "config");
  await phone.sync();
  expect(fetched).not.toHaveBeenCalled();
});

test("signed out from another phone: the work stays, and goes after signing in", async () => {
  phone.depart(load);
  const another = await RealPhone.signsIn(1);
  expect(another.load(load)).toMatchObject({ status: "assigned" });
  expect(await phone.sync()).toBeNull();
  expect(phone.tokens.kept).toBeNull();
  expect(phone.waiting).toBe(1);

  await signIn(phone, "0912345601", "2580");
  await phone.sync();
  expect(phone.waiting).toBe(0);
  expect(phone.load(load)).toMatchObject({ status: "in_transit", pending: false });
  expect(await another.sync()).toBeNull();
  await RealPhone.signsIn(1);
});

test("a suspended company: everything is kept until it is back", async () => {
  const kiflet = await Office.signedIn("admin@kiflet.et", "kiflet-admin");
  const list = await kiflet.get("/app/platform");
  const tenant = /tenants\/([0-9a-f-]+)"><strong>Abay Freight/.exec(list)?.[1];
  const active = (to: boolean) =>
    kiflet.post(`/app/platform/tenants/${tenant}/active`, { active: String(to) });
  phone.depart(load);
  await active(false);
  try {
    expect(await phone.sync()).toBe(10 * MINUTE);
    expect(phone.state.trouble).toBe("paused");
    expect(phone.tokens.kept).not.toBeNull();
    expect(phone.waiting).toBe(1);
  } finally {
    await active(true);
  }
  await phone.sync();
  expect(phone.state.trouble).toBeNull();
  expect(phone.waiting).toBe(0);
});

// The last: it takes 500 of the 600 requests a minute the office may make.
test("more news than one answer holds comes at once, in the next", async () => {
  const PAGE = 500;
  for (let i = 0; i < PAGE; i += 10) {
    const ten = Array.from({ length: 10 }, (_, j) => office.write(load, `News ${i + j}`));
    await Promise.all(ten);
  }
  const syncs = jest.spyOn(phone.api, "sync");
  await phone.sync();
  expect(phone.heard).toHaveLength(PAGE);
  expect(syncs).toHaveBeenCalledTimes(2);
});
