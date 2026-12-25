import { eq } from "drizzle-orm";
import { router } from "expo-router";
import { screen } from "expo-router/testing-library";
import { Appearance } from "react-native";

import { sendMessage } from "@/actions/message";
import { move } from "@/actions/move";
import { changeSetting } from "@/actions/settings";
import { getMeta, setMeta } from "@/data/meta";
import { messages } from "@/data/schema";
import { settingsOf } from "@/data/settings";
import type { Recording } from "@/domain/gps";
import { resources } from "@/i18n";
import { chooseLanguage } from "@/session/language";
import { signedInDriver } from "@/session/session";
import { useToasts } from "@/state/toast";

import { openApp, title } from "../../test/app";
import { Driver } from "../../test/driver";
import { aLoad, aMessage } from "../../test/server";

const { en, am } = { en: resources.en.translation, am: resources.am.translation };
const shown = (what: string | RegExp) => screen.queryAllByText(what).length > 0;
const isOn = (name: string) =>
  screen.getByRole("switch", { name }).props.accessibilityState.checked as boolean;

const arrive = (driver: Driver) =>
  move(driver, { shipmentId: "load-1", to: "arrived", place: null });

/** The app of a driver with one load on the road, at one of its screens. */
async function open(at = "/", before: (driver: Driver) => unknown = () => undefined) {
  const driver = await Driver.signedIn();
  chooseLanguage(driver.db, "en");
  driver.server.config = {
    ...driver.server.config,
    moves: {
      assigned: [{ to: "in_transit", move: "in_transit" }],
      in_transit: [{ to: "arrived", move: "arrived" }],
      delivered: [],
    },
    labels: {
      en: {
        status: { in_transit: "In transit", arrived: "Arrived", issue: "Delayed" },
        move: { arrived: "I've arrived", in_transit: "Start trip" },
        reason: { accident: "Accident" },
      },
      am: { status: { in_transit: "በጉዞ ላይ", arrived: "ደርሷል" } },
    },
    sms_commands: { arrived: "ET {ref} 3", in_transit: "ET {ref} 1" },
  };
  await driver.receive({ id: "load-1", status: "in_transit", destination_city: "Adama" });
  await before(driver);
  return openApp(driver, at);
}

afterEach(() => {
  jest.restoreAllMocks();
  useToasts.setState({ toast: null, foot: null });
});

describe("the menu", () => {
  test("opens from Home, and says whose app it is", async () => {
    const { tap } = await open();
    await tap(en.menu.title);
    expect(title()).toBe(en.menu.title);
    for (const words of ["Abebe", "Awash Freight", "0912345601"]) {
      expect(shown(words)).toBe(true);
    }
    expect(shown("Version 0.1.0")).toBe(true);
    await tap(en.back);
    expect(shown(en.home.road)).toBe(true);
  });

  test("changes the language at once, and tells the server", async () => {
    const { phone, choose, settle } = await open("/menu");
    await choose("አማርኛ");
    expect(title()).toBe(am.menu.title);
    expect(settingsOf(phone.db, "driver-1").language).toBe("am");
    await settle(() => phone.sync.run("asked"));
    expect(phone.lastSent.settings).toEqual({ language: "am" });
  });

  test("stops sharing the location, and shares it again from the trip's page", async () => {
    const { phone, flip, tap, settle } = await open("/menu");
    await flip(en.menu.share);
    expect(settingsOf(phone.db, "driver-1").shareLocation).toBe(false);
    expect(screen.getByText(en.gps.pausedHelp)).toBeTruthy();

    await settle(() => router.navigate("/recording"));
    await settle(() => phone.activity.setState({ recording: "paused" }));
    await tap(en.gps.shareAgain);
    expect(settingsOf(phone.db, "driver-1").shareLocation).toBe(true);
  });

  test("a trip started without sharing offers to share it again", async () => {
    const assigned = aLoad({ id: "load-1", status: "assigned" });
    const { phone, tap } = await open("/loads/load-1", (driver) => {
      changeSetting(driver, "shareLocation", false);
      driver.server.next({ shipments: [assigned] });
      return driver.sync();
    });
    phone.activity.setState({ recording: "paused" });
    await tap("Start trip");
    expect(screen.getByRole("button", { name: en.gps.shareAgain })).toBeTruthy();
    expect(phone.load()?.status).toBe("in_transit");
  });

  test("the sending page counts the positions apart", async () => {
    await open("/sending", (driver) => driver.drive(12));
    expect(screen.getByText("Positions of your trip waiting: 12")).toBeTruthy();
    expect(screen.getByText(en.queue.none)).toBeTruthy();
  });

  test("the trip's page says how it goes, with the server's numbers", async () => {
    const { phone, settle, tap } = await open("/recording");
    const tell = (recording: Recording) =>
      settle(() => phone.activity.setState({ recording }));
    expect(screen.getByText(en.gps.none)).toBeTruthy();
    await tell("parked");
    expect(screen.getByText(/stood still for 10 minutes or more/)).toBeTruthy();
    await tell("saving");
    expect(screen.getByText(/below 20%.* every 15 minutes/)).toBeTruthy();
    await tell("off");
    await tap(en.gps.turnOn);
    expect(phone.turnOnLocation).toHaveBeenCalledTimes(1);
  });

  test("switches the battery saver and vibration", async () => {
    const { phone, flip } = await open("/menu");
    expect([isOn(en.menu.saver), isOn(en.menu.vibrate)]).toEqual([false, true]);
    await flip(en.menu.saver);
    await flip(en.menu.vibrate);
    expect([isOn(en.menu.saver), isOn(en.menu.vibrate)]).toEqual([true, false]);
    expect(settingsOf(phone.db, "driver-1")).toMatchObject({
      batterySaver: true,
      vibrate: false,
    });
  });

  test("keeps the colours of the day or the night, on this phone only", async () => {
    const set = jest.spyOn(Appearance, "setColorScheme").mockImplementation(() => {});
    const { phone, choose } = await open("/menu");
    expect(set).toHaveBeenLastCalledWith("unspecified");
    await choose(en.menu.lookNight);
    expect(set).toHaveBeenLastCalledWith("dark");
    expect(getMeta(phone.db, "look")).toBe("night");
    await choose(en.menu.lookPhone);
    expect(set).toHaveBeenLastCalledWith("unspecified");
  });

  test("calls the office", async () => {
    const { phone, tap } = await open("/menu");
    await tap(en.home.call);
    expect(phone.dialled).toEqual(["0116000000"]);
  });
});

describe("what waits to be sent", () => {
  test("is listed from the pill, and goes when the driver says so", async () => {
    const { phone, tap } = await open("/", (driver) => {
      sendMessage(driver, "load-1", "Waiting at the gate");
      driver.wait(60_000);
      sendMessage(driver, "load-1", "Unloading now");
    });
    await tap("2 waiting");
    expect(shown("2 things are waiting to go")).toBe(true);
    expect(shown(en.queue.waiting)).toBe(true);
    expect(shown("Waiting at the gate")).toBe(true);
    expect(shown("today 11:01")).toBe(true); // 08:01 UTC
    await tap(en.queue.now);
    expect(phone.waiting).toBe(0);
    expect(shown(en.queue.none)).toBe(true);
    expect(shown(en.queue.noneHelp)).toBe(true);
  });

  test("says that there is no signal, and that nothing is lost", async () => {
    const { phone, settle } = await open("/sending", (driver) => {
      arrive(driver);
      driver.deliver();
    });
    await settle(() => phone.activity.setState({ connected: false }));
    expect(shown(en.queue.noSignal)).toBe(true);
    expect(shown("Arrived")).toBe(true);
    expect(shown("Delivery, photos: 1")).toBe(true);
    expect(shown("Files sent: 0 of 2")).toBe(true);
  });

  test("tells a problem from a delay by its reason", async () => {
    await open("/sending", (driver) => {
      const place = null;
      move(driver, { shipmentId: "load-1", to: "issue", reason: "accident", place });
    });
    expect(shown("Delayed")).toBe(true);
    expect(shown("Accident")).toBe(true);
  });

  test("calls the office when the company's account is paused", async () => {
    const { phone, tap } = await open("/sending", async (driver) => {
      sendMessage(driver, "load-1", "Hello");
      driver.server.refuse("/driver/sync", 403, "tenant_suspended");
      await driver.sync();
    });
    expect(shown(en.queue.paused)).toBe(true);
    await tap(en.home.call);
    expect(phone.dialled).toEqual(["0116000000"]);
  });
});

describe("messages", () => {
  const from = { from: "Dawit", tracking_number: "ET-20261119-7K3M" };

  test("are all listed, newest first, and open with their load", async () => {
    const { phone, tap } = await open("/", async (driver) => {
      driver.server.next({
        messages: [
          aMessage({
            ...from,
            id: "m1",
            shipment_id: "load-1",
            text: "Gate 3",
            at: "2026-11-20T07:00:00Z",
          }),
          aMessage({
            ...from,
            id: "m2",
            shipment_id: "gone",
            text: "Come back to Modjo",
            tracking_number: "ET-20261110-4F2K",
            at: "2026-11-20T07:30:00Z",
          }),
        ],
      });
      await driver.sync();
    });
    await tap(en.menu.title);
    await tap("Messages, 2 new");
    const order = screen.getAllByText(/Gate 3|Come back/).map((e) => e.props.children);
    expect(order).toEqual(["Come back to Modjo", "Gate 3"]);
    // Read in full here, since its load can't be opened.
    const seen = (id: string) =>
      phone.db.select().from(messages).where(eq(messages.id, id)).get()?.seenAt !== null;
    expect([seen("m1"), seen("m2")]).toEqual([false, true]);
    await tap(/Gate 3/);
    expect(title()).toBe("The office · 7K3M");
    expect(seen("m1")).toBe(true);
  });

  test("show the one not read yet, though the driver wrote after it", async () => {
    await open("/messages", async (driver) => {
      const at = "2026-11-20T07:00:00Z";
      driver.server.next({
        messages: [
          aMessage({ ...from, id: "m1", shipment_id: "load-1", text: "Gate 3", at }),
          aMessage({
            id: "m2",
            from: "Dawit",
            text: "Closed tomorrow",
            at,
            shipment_id: undefined,
            tracking_number: undefined,
          }),
        ],
      });
      await driver.sync();
      sendMessage(driver, "load-1", "At gate 1");
    });
    expect(shown("Gate 3")).toBe(true);
    expect(shown("At gate 1")).toBe(false);
    // Seen by being shown, and still marked as new while the list is open.
    expect(screen.getAllByText(en.messages.new)).toHaveLength(2);
  });

  test("say so when there are none", async () => {
    await open("/messages");
    expect(shown(en.messages.none)).toBe(true);
  });
});

test("the texts for a road without data name the driver's own loads", async () => {
  await open("/sms-codes");
  expect(shown(/text message to 6060/)).toBe(true);
  expect(shown("Start trip")).toBe(true);
  expect(screen.getAllByText(/^ET 7K3M/).map((e) => e.props.children)).toEqual([
    "ET 7K3M 1",
    "ET 7K3M 3",
  ]);
});

test("without a number for texts, the way is to call the office", async () => {
  const { phone, tap } = await open("/sms-codes", (driver) => {
    const profile = getMeta(driver.db, "profile:driver-1")!;
    setMeta(driver.db, "profile:driver-1", { ...profile, sms_number: "" });
  });
  expect(shown(en.sms.noNumber)).toBe(true);
  expect(shown("ET 7K3M 1")).toBe(false);
  await tap(en.home.call);
  expect(phone.dialled).toHaveLength(1);
});

describe("changing the PIN", () => {
  type Type = (label: string, words: string) => Promise<void>;
  async function fill(type: Type, old: string) {
    await type(en.changePin.old, old);
    await type(en.pin.new, "4826");
    await type(en.pin.again, "4826");
  }

  test("sends the old and the new, says so, and goes back", async () => {
    const { phone, tap, type } = await open();
    await tap(en.menu.title);
    await tap(en.menu.pin);
    await fill(type, "2580");
    await tap(en.pin.save);
    expect(phone.server.sent("/driver/pin")).toEqual([
      { current_pin: "2580", new_pin: "4826" },
    ]);
    expect(title()).toBe(en.menu.title);
    expect(shown(en.changePin.done)).toBe(true);
  });

  test("says beside it that the old one is wrong, and keeps what was typed", async () => {
    const { phone, tap, type } = await open("/change-pin");
    await fill(type, "1111");
    phone.server.interrupt("/driver/pin", () =>
      Response.json(
        {
          error: {
            code: "validation_error",
            message: "Your current PIN is not correct.",
            fields: { current_pin: "Your current PIN is not correct." },
          },
        },
        { status: 422 },
      ),
    );
    await tap(en.pin.save);
    expect(shown(en.changePin.wrong)).toBe(true);
    expect(screen.getByLabelText(en.pin.new).props.value).toBe("4826");
  });
});

describe("signing out", () => {
  test("says what stays on the phone, and can be thought better of", async () => {
    const { phone, tap } = await open("/", (driver) => {
      sendMessage(driver, "load-1", "Hello");
    });
    await tap(en.menu.title);
    await tap(en.signOut);
    expect(shown(en.leave.one)).toBe(true);
    await tap(en.leave.stay);
    expect(title()).toBe(en.menu.title);
    expect(signedInDriver(phone.db)).toBe("driver-1");

    await tap(en.signOut);
    await tap(en.signOut);
    expect(title()).toBe(en.signIn.title);
    expect(phone.waiting).toBe(1);
  });
});

test.each([
  ["signing out", "/sign-out", am.signOut],
  ["deleting everything", "/delete-all", am.wipe.yes],
])("after %s, the phone still speaks the driver's language", async (_, at, button) => {
  const { phone, tap } = await open(at, (driver) => {
    changeSetting(driver, "language", "am");
  });
  await tap(button);
  expect(title()).toBe(am.signIn.title);
  // It is the phone's from now on, and not a choice of the next driver's.
  expect(getMeta(phone.db, "language")).toEqual({ code: "am", fresh: false });
});

describe("storage", () => {
  test("says what Kiflet takes of the phone and the data", async () => {
    const { tap } = await open("/menu");
    await tap(en.menu.storage);
    expect(shown("348 KB")).toBe(true);
    expect(shown(en.storage.month)).toBe(true);
  });

  test("deletes everything only after saying what is lost", async () => {
    const { phone, tap } = await open("/storage", (driver) => {
      arrive(driver);
      driver.deliver();
    });
    await tap(en.storage.delete);
    expect(shown(en.wipe.lost)).toBe(true);
    expect(shown(en.wipe.deliveries)).toBe(true);
    expect(shown(en.wipe.updates)).toBe(true);
    expect(shown(en.wipe.drafts)).toBe(false);
    await tap(en.wipe.no);
    expect(phone.waiting).toBe(2);

    await tap(en.storage.delete);
    await tap(en.wipe.yes);
    expect(phone.waiting).toBe(0);
    expect(title()).toBe(en.signIn.title);
  });
});
