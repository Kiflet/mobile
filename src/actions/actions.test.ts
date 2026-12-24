import { waitingFor } from "@/data/outbox";
import { outbox, settings } from "@/data/schema";
import { defaultSettings, settingsOf } from "@/data/settings";

import { Phone } from "../../test/phone";
import { sendMessage } from "./message";
import { move } from "./move";
import { changeSetting } from "./settings";

let phone: Phone;
beforeEach(() => {
  phone = new Phone();
});

test("a message waits behind what was done before it on the load", () => {
  const load = phone.addLoad();
  move(phone, { shipmentId: load, to: "in_transit", place: null });
  const id = sendMessage(phone, load, " On my way ");
  const [, message] = waitingFor(phone.db, phone.driverId, load);
  expect(message).toMatchObject({
    clientId: id,
    kind: "message",
    payload: { text: "On my way" },
    sendAfter: null,
  });
  expect(() => sendMessage(phone, load, "  ")).toThrow();
});

test("a setting holds at once, and waits for the server to have it", () => {
  expect(settingsOf(phone.db, phone.driverId)).toEqual(defaultSettings);
  changeSetting(phone, "language", "am");
  changeSetting(phone, "vibrate", false);
  phone.db.update(settings).set({ confirmed: true }).run();
  phone.wait(1000);
  changeSetting(phone, "language", "en");
  expect(settingsOf(phone.db, phone.driverId)).toEqual({
    ...defaultSettings,
    language: "en",
    vibrate: false,
  });
  expect(phone.db.select().from(settings).all()).toMatchObject([
    { key: "language", confirmed: false, changedAt: phone.clock },
    { key: "vibrate", confirmed: true },
  ]);
});

test("two drivers on one phone don't see each other's work", () => {
  const load = phone.addLoad();
  move(phone, { shipmentId: load, to: "in_transit", place: null });
  changeSetting(phone, "language", "am");

  phone.driverId = "driver-2";
  phone.addLoad(); // the same load, given to the second driver since
  expect(waitingFor(phone.db, phone.driverId, load)).toEqual([]);
  expect(settingsOf(phone.db, phone.driverId)).toEqual(defaultSettings);
  move(phone, { shipmentId: load, to: "arrived", place: null });

  phone.driverId = "driver-1";
  expect(waitingFor(phone.db, phone.driverId, load)).toMatchObject([
    { payload: { to: "in_transit" } },
  ]);
  expect(phone.db.select().from(outbox).all()).toHaveLength(2);
});
