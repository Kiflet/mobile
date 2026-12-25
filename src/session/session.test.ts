import { sendMessage } from "@/actions/message";
import { ApiError, NoAnswer } from "@/api/errors";
import { getMeta } from "@/data/meta";
import { settingsOf } from "@/data/settings";

import { Driver } from "../../test/driver";
import { Phone } from "../../test/phone";
import { chooseLanguage, chosenLanguage } from "./language";
import {
  changePin,
  currentToken,
  deviceId,
  endSession,
  lastSession,
  requestPinReset,
  resetPin,
  signIn,
  signOut,
  signedInDriver,
} from "./session";

let phone: Phone;
beforeEach(() => {
  phone = new Phone();
});

test("signing in sends the phone's ID, and keeps the token out of SQLite", async () => {
  expect(await signIn(phone, "0912345601", "2580")).toBe("driver-1");
  expect(phone.server.sent("/driver/login")).toEqual([
    { phone: "0912345601", pin: "2580", device_id: deviceId(phone) },
  ]);
  expect(signedInDriver(phone.db)).toBe("driver-1");
  expect(phone.tokens.kept).toEqual({
    driverId: "driver-1",
    token: "token-of-driver-1",
  });
  expect(getMeta(phone.db, "profile:driver-1")).toMatchObject({
    name: "Abebe",
    must_change_pin: false,
  });
  const file = (phone.db as unknown as { $client: { serialize(): Buffer } }).$client;
  expect(file.serialize().includes("token-of")).toBe(false);
});

test("the phone's ID stays the same, whoever signs in", async () => {
  const id = deviceId(phone);
  await signIn(phone, "0912345601", "2580");
  phone.server.driverId = "driver-2";
  await signIn(phone, "0912345602", "2580");
  expect(deviceId(phone)).toBe(id);
});

test("a wrong PIN changes nothing, and says what the server said", async () => {
  phone.server.refuse("/driver/login", 401, "unauthorized");
  const refused = signIn(phone, "0912345601", "0000");
  await expect(refused).rejects.toMatchObject({ status: 401, code: "unauthorized" });
  expect(signedInDriver(phone.db)).toBeNull();
  phone.server.noSignal("/driver/login");
  await expect(signIn(phone, "0912345601", "2580")).rejects.toBeInstanceOf(NoAnswer);
});

test("a forgotten PIN: the code from the SMS sets a new one and signs in", async () => {
  await requestPinReset(phone, "0912345601");
  await resetPin(phone, "0912345601", "482913", "7391");
  expect(phone.server.sent("/driver/pin-reset/confirm")).toEqual([
    { phone: "0912345601", code: "482913", pin: "7391", device_id: deviceId(phone) },
  ]);
  expect(signedInDriver(phone.db)).toBe("driver-1");
});

test("the office's temporary PIN is changed without being asked for again", async () => {
  phone.server.mustChangePin = true;
  await signIn(phone, "0912345601", "2580");
  expect(getMeta(phone.db, "profile:driver-1")?.must_change_pin).toBe(true);
  await changePin(phone, null, "7391");
  expect(phone.server.sent("/driver/pin")).toEqual([
    { current_pin: "", new_pin: "7391" },
  ]);
  expect(getMeta(phone.db, "profile:driver-1")?.must_change_pin).toBe(false);
});

test("a PIN the server refuses leaves the driver signed in", async () => {
  await signIn(phone, "0912345601", "2580");
  phone.server.refuse("/driver/pin", 400, "validation_error");
  await expect(changePin(phone, "1111", "7391")).rejects.toBeInstanceOf(ApiError);
  expect(signedInDriver(phone.db)).toBe("driver-1");
  phone.server.refuse("/driver/pin", 401, "unauthorized");
  await expect(changePin(phone, "2580", "7391")).rejects.toBeInstanceOf(ApiError);
  expect(signedInDriver(phone.db)).toBeNull();
});

test("signing out works without signal, and keeps what wasn't sent", async () => {
  const driver = await Driver.signedIn();
  await driver.receive({});
  sendMessage(driver, "load-1", "Leaving");
  driver.server.noSignal("/driver/logout");
  await signOut(driver);
  expect(signedInDriver(driver.db)).toBeNull();
  expect(driver.tokens.kept).toBeNull();
  expect(driver.waiting).toBe(1);

  // Another driver has a phone of their own, on the same phone.
  driver.server.driverId = "driver-2";
  await signIn(driver, "0912345602", "2580");
  await driver.sync();
  expect(driver.lastSent).toMatchObject({ since: "", pending: 0, messages: [] });
  expect(driver.lastSent.device_id).toBe(deviceId(driver));
  await signOut(driver);

  driver.server.driverId = "driver-1";
  await signIn(driver, "0912345601", "2580");
  await driver.sync();
  expect(driver.lastSent.messages).toMatchObject([{ text: "Leaving" }]);
  expect(driver.waiting).toBe(0);
});

test("one driver's work never goes with another's token", async () => {
  await signIn(phone, "0912345601", "2580");
  // The app died as the second driver signed in, their token kept already.
  phone.tokens.kept = { driverId: "driver-2", token: "token-of-driver-2" };
  expect(await currentToken(phone)).toBeNull();
});

describe("the language", () => {
  test("chosen before signing in goes with the driver, and to the server", async () => {
    expect(chosenLanguage(phone.db, null)).toBeNull();
    chooseLanguage(phone.db, "am");
    expect(chosenLanguage(phone.db, null)).toBe("am");
    const driver = await Driver.signedIn();
    chooseLanguage(driver.db, "am");
    await signIn(driver, "0912345601", "2580");
    await driver.sync();
    expect(driver.lastSent.settings).toEqual({ language: "am" });
  });

  test("another driver on the phone reads their own", async () => {
    chooseLanguage(phone.db, "am");
    await signIn(phone, "0912345601", "2580");
    await signOut(phone);
    phone.server.driverId = "driver-2";
    await signIn(phone, "0912345602", "2580");
    expect(settingsOf(phone.db, "driver-2").language).toBe("");
    // Until the server says theirs, the phone's.
    expect(chosenLanguage(phone.db, "driver-2")).toBe("am");
  });
});

describe("what the sign-in screen says of the last session", () => {
  test("nothing on a new phone, nor after signing in", async () => {
    const nothing = { ended: false, waiting: 0, phone: "" };
    expect(lastSession(phone.db)).toEqual(nothing);
    await signIn(phone, "0912345601", "2580");
    expect(lastSession(phone.db)).toEqual(nothing);
  });

  test("one ended elsewhere: what waits, and whose it is", async () => {
    const driver = await Driver.signedIn();
    await driver.receive({ id: "load-1" });
    sendMessage(driver, "load-1", "At the gate");
    await endSession(driver, driver.tokens.kept);
    expect(lastSession(driver.db)).toEqual({
      ended: true,
      waiting: 1,
      phone: "0912345601",
    });
  });

  test("one the driver left: not their number, on a phone others may use", async () => {
    await signIn(phone, "0912345601", "2580");
    await signOut(phone);
    expect(lastSession(phone.db)).toEqual({ ended: false, waiting: 0, phone: "" });
  });
});
