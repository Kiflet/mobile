import type { Schema } from "@kiflet/api";

import { diagLog } from "@/data/schema";
import { deviceId, endSession, signIn } from "@/session/session";

import { Driver, MINUTE } from "../../test/driver";
import { createRegistrar } from "./register";

const HOUR = 60 * MINUTE;
const address = "ExponentPushToken[one]";

/** A driver whose first sync has got through, on a phone Expo knows. */
async function open() {
  const phone = await Driver.signedIn();
  await phone.receive();
  const pushAddress = jest.fn<Promise<string | null>, []>(async () => address);
  const registrar = createRegistrar({
    ...phone,
    now: phone.now,
    platform: "android",
    pushAddress,
  });
  const told = () => phone.server.sent<Schema<"PushToken">>("/driver/push-token");
  const faults = () =>
    phone.db
      .select()
      .from(diagLog)
      .all()
      .filter(({ kind }) => kind === "push_not_registered")
      .map(({ detail }) => detail);
  return { phone, pushAddress, look: registrar.look, told, faults };
}

test("says where the phone is, once, and again each day", async () => {
  const { phone, look, told } = await open();
  await look();
  expect(told()).toEqual([
    { token: address, platform: "android", device_id: deviceId(phone) },
  ]);
  phone.wait(23 * HOUR);
  await look();
  expect(told()).toHaveLength(1);
  phone.wait(HOUR);
  await look();
  expect(told()).toHaveLength(2);
});

test("each sign-in anew: the server keeps it for one alone", async () => {
  const { phone, look, told } = await open();
  await look();
  await endSession(phone, null);
  await look();
  expect(told()).toHaveLength(1);
  await signIn(phone, "0912345601", "2580");
  await look(); // before its first sync
  expect(told()).toHaveLength(1);
  await phone.sync();
  await look();
  expect(told()).toHaveLength(2);
});

test("a sign-in while it was on its way is told of too", async () => {
  const { phone, look, told } = await open();
  phone.server.interrupt("/driver/push-token", () => {
    phone.tokens.kept = { driverId: "driver-1", token: "a-newer-one" };
    return Response.json({ ok: true });
  });
  await look();
  phone.wait(15 * MINUTE);
  await look();
  expect(told()).toHaveLength(2);
});

test("signed out while Expo was asked: nothing is said", async () => {
  const { phone, pushAddress, look, told } = await open();
  pushAddress.mockImplementationOnce(async () => {
    await endSession(phone, null);
    return address;
  });
  await look();
  expect(told()).toEqual([]);
});

test("not while the server can't be reached", async () => {
  const { phone, pushAddress, look } = await open();
  phone.server.noSignal();
  await phone.sync();
  await look();
  expect(pushAddress).not.toHaveBeenCalled();
});

test("one at a time", async () => {
  const { look, told } = await open();
  await Promise.all([look(), look()]);
  expect(told()).toHaveLength(1);
});

test("failed: tried again in 15 minutes, and the reason noted once, without the address", async () => {
  const { phone, pushAddress, look, told, faults } = await open();
  // A phone without Google Play services.
  pushAddress.mockRejectedValue(
    Object.assign(new Error(`${address} no`), { code: "E_REGISTRATION_FAILED" }),
  );
  await look();
  phone.wait(14 * MINUTE);
  await look();
  expect(pushAddress).toHaveBeenCalledTimes(1);
  phone.wait(MINUTE);
  await look();
  expect(pushAddress).toHaveBeenCalledTimes(2);
  expect(faults()).toEqual(["E_REGISTRATION_FAILED"]);

  pushAddress.mockResolvedValue(address);
  phone.server.refuse("/driver/push-token", 422, "validation_error");
  phone.wait(15 * MINUTE);
  await look();
  expect(faults()).toEqual(["E_REGISTRATION_FAILED", "422 validation_error"]);
  phone.wait(15 * MINUTE);
  await look();
  expect(told()).toHaveLength(2);
  phone.wait(15 * MINUTE);
  await look();
  expect(told()).toHaveLength(2);
});

test("a build with no project at Expo says nothing, and that is no fault", async () => {
  const { pushAddress, look, told, faults } = await open();
  pushAddress.mockResolvedValue(null);
  await look();
  expect(told()).toEqual([]);
  expect(faults()).toEqual([]);
});
