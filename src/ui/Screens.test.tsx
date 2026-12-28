import { sql } from "drizzle-orm";
import { useLocales } from "expo-localization";
import { screen } from "expo-router/testing-library";
import { StyleSheet } from "react-native";

import { getMeta } from "@/data/meta";
import { settingsOf } from "@/data/settings";
import { resources, type Language as Code } from "@/i18n";
import { chooseLanguage } from "@/session/language";
import { endSession } from "@/session/session";
import { sendMessage } from "@/actions/message";

import { openApp, title } from "../../test/app";
import { Driver } from "../../test/driver";
import { Phone } from "../../test/phone";
import { aLoad, aProfile } from "../../test/server";

jest.mock("expo-localization", () => ({ useLocales: jest.fn() }));
const phoneSpeaks = (languageCode: Code) =>
  jest.mocked(useLocales).mockReturnValue([{ languageCode }] as never);
beforeEach(() => phoneSpeaks("en"));

/** A phone on which someone has chosen English. */
async function openSignIn() {
  const phone = new Phone();
  chooseLanguage(phone.db, "en");
  return openApp(phone);
}
const { en, am } = { en: resources.en.translation, am: resources.am.translation };

describe("the first start", () => {
  test.each([
    ["en", "English", en],
    ["am", "አማርኛ", am],
  ] as const)(
    "asks for the language, %s filled in on such a phone",
    async (code, name, words) => {
      phoneSpeaks(code);
      const { tap } = await openApp(new Phone());
      const filled = screen
        .getAllByRole("button")
        .filter((b) => StyleSheet.flatten(b.props.style).backgroundColor);
      expect(filled).toHaveLength(1);
      expect(filled[0]).toHaveTextContent(name);
      await tap(name);
      expect(title()).toBe(words.signIn.title);
    },
  );

  test("a wrong tap can be put right where it is seen", async () => {
    const { phone, tap } = await openApp(new Phone());
    await tap("አማርኛ");
    expect(title()).toBe(am.signIn.title);
    await tap("English");
    expect(title()).toBe(en.signIn.title);
    expect(getMeta(phone.db, "language")?.code).toBe("en");
  });
});

describe("signing in", () => {
  test("opens Home, with the loads, in the language chosen", async () => {
    const { phone, tap, type } = await openApp(new Phone());
    await tap("አማርኛ");
    phone.server.next({ shipments: [aLoad()], driver: aProfile() });
    await type(am.signIn.phone, "0912345601");
    await type(am.signIn.pin, "2580");
    await tap(am.signIn.title);
    expect(screen.getByText("Abebe")).toBeTruthy();
    expect(screen.getByText("ወደ Hawassa")).toBeTruthy();
    expect(settingsOf(phone.db, "driver-1").language).toBe("am");
  });

  test("without a signal after it, doesn't say there are no loads", async () => {
    const { phone, settle, tap, type } = await openSignIn();
    phone.server.noSignal();
    await type(en.signIn.phone, "0912345601");
    await type(en.signIn.pin, "2580");
    await tap("Sign in");
    expect(title()).toBe(en.home.fetching);
    await settle(() => phone.sync.run("asked"));
    expect(title()).toBe(en.home.empty);
  });

  test("says what is wrong beside the field, and keeps what was typed", async () => {
    const { phone, tap, type } = await openSignIn();
    await tap("Sign in");
    expect(screen.getByText(en.signIn.badPhone)).toBeTruthy();
    expect(phone.server.calls).toEqual([]);

    await type(`${en.signIn.phone}. ${en.signIn.badPhone}`, "0912345601");
    await type(`${en.signIn.pin}. ${en.pin.short}`, "1111");
    phone.server.refuse("/driver/login", 401, "unauthorized");
    await tap("Sign in");
    expect(screen.getByRole("alert")).toHaveTextContent(en.signIn.wrong);
    expect(screen.getByLabelText(en.signIn.phone).props.value).toBe("0912345601");
  });

  test.each([
    ["no signal", (p: Phone) => p.server.noSignal("/driver/login"), en.problem.offline],
    [
      "a server that can't",
      (p: Phone) => p.server.refuse("/driver/login", 500, "internal"),
      en.problem.server,
    ],
    [
      "too many tries",
      (p: Phone) => p.server.refuse("/driver/login", 429, "rate_limited"),
      en.problem.busy,
    ],
    // The server's own words, until its codes tell a lock from a dismissal.
    [
      "a locked account",
      (p: Phone) => p.server.refuse("/driver/login", 403, "forbidden"),
      "forbidden",
    ],
  ] as const)("%s is told in words", async (_, spoil, words) => {
    const { phone, tap, type } = await openSignIn();
    spoil(phone);
    await type(en.signIn.phone, "0912345601");
    await type(en.signIn.pin, "2580");
    await tap("Sign in");
    expect(screen.getByRole("alert")).toHaveTextContent(words);
    await tap("Sign in");
    expect(screen.getByText("Abebe")).toBeTruthy();
  });

  test("a phone too full to note a fault still says there is one", async () => {
    const { phone, tap, type } = await openSignIn();
    await type(en.signIn.phone, "0912345601");
    await type(en.signIn.pin, "2580");
    phone.db.run(sql`PRAGMA query_only = ON`); // every write fails
    await tap("Sign in");
    expect(screen.getByRole("alert")).toHaveTextContent(en.problem.server);
  });

  test("the PIN is dots until the driver asks", async () => {
    const { tap } = await openSignIn();
    const hidden = () => screen.getByLabelText(en.signIn.pin).props.secureTextEntry;
    expect(hidden()).toBe(true);
    await tap(/PIN: Show/);
    expect(hidden()).toBe(false);
  });

  test.each([
    "/",
    "/choose-pin",
    "/language",
    "/loads/load-1",
    "/loads/load-1/messages",
    "/debug",
  ])("a link to %s shows no load to someone who isn't signed in", async (link) => {
    const driver = await Driver.signedIn();
    await driver.receive({ id: "load-1" });
    await endSession(driver, null);
    chooseLanguage(driver.db, "en");
    await openApp(driver, link);
    expect(screen.queryByText(/Hawassa/)).toBeNull();
    if (link !== "/debug") expect(title()).toBe(en.signIn.ended);
  });
});

describe("the PIN", () => {
  test("the office's must be changed before anything else", async () => {
    const { phone, tap, type } = await openSignIn();
    phone.server.mustChangePin = true;
    await type(en.signIn.phone, "0912345601");
    await type(en.signIn.pin, "583920");
    await tap("Sign in");
    expect(title()).toBe(en.pin.title);

    await type(en.pin.new, "258");
    await tap(en.pin.save);
    expect(screen.getByText(en.pin.short)).toBeTruthy();
    await type(`${en.pin.new}. ${en.pin.short}`, "2580");
    await type(en.pin.again, "2508");
    await tap(en.pin.save);
    expect(screen.getByText(en.pin.differ)).toBeTruthy();
    expect(phone.server.sent("/driver/pin")).toEqual([]);

    await type(`${en.pin.again}. ${en.pin.differ}`, "2580");
    await tap(en.pin.save);
    expect(phone.server.last("/driver/pin")).toEqual({
      current_pin: "",
      new_pin: "2580",
    });
    expect(screen.getByText("Abebe")).toBeTruthy();
  });

  test("changed, with the answer lost: trying again opens Home", async () => {
    const { phone, tap, type } = await openSignIn();
    phone.server.mustChangePin = true;
    await type(en.signIn.phone, "0912345601");
    await type(en.signIn.pin, "583920");
    await tap("Sign in");
    await type(en.pin.new, "2580");
    await type(en.pin.again, "2580");
    phone.server.noSignal("/driver/pin");
    await tap(en.pin.save);
    expect(screen.getByRole("alert")).toHaveTextContent(en.problem.offline);
    phone.server.interrupt("/driver/pin", () =>
      Response.json(
        {
          error: {
            code: "validation_error",
            message: "Your current PIN is incorrect.",
            fields: { current_pin: "Your current PIN is incorrect." },
            request_id: "",
          },
        },
        { status: 422 },
      ),
    );
    phone.server.next({ driver: aProfile() });
    await tap(en.pin.save);
    expect(screen.getByText("Abebe")).toBeTruthy();
  });

  test("forgotten: a code by SMS, then a new one", async () => {
    const { phone, tap, type } = await openSignIn();
    await type(en.signIn.phone, "0912345601");
    await tap(en.signIn.forgot);
    expect(title()).toBe(en.forgot.title);
    await tap(en.forgot.send);
    expect(phone.server.last("/driver/pin-reset/request")).toEqual({
      phone: "0912345601",
    });
    expect(screen.getByText(/If 0912345601 is a driver's number/)).toBeTruthy();

    await type(en.forgot.code, "482913");
    await type(en.pin.new, "2580");
    await type(en.pin.again, "2580");
    await tap(en.pin.save);
    expect(phone.server.last("/driver/pin-reset/confirm")).toMatchObject({
      phone: "0912345601",
      code: "482913",
      pin: "2580",
    });
    expect(screen.getByText("Abebe")).toBeTruthy();
  });
});

describe("signed out", () => {
  async function endedWith(waiting: number) {
    const driver = await Driver.signedIn();
    chooseLanguage(driver.db, "en");
    await driver.receive({ id: "load-1" });
    for (let i = 0; i < waiting; i++) sendMessage(driver, "load-1", `Message ${i}`);
    return driver;
  }

  test.each([
    [0, en.signIn.ended],
    [1, "Sign in to send 1 update"],
    [3, "Sign in to send 3 updates"],
  ])("from elsewhere, with %d waiting", async (waiting, words) => {
    const kit = await openApp(await endedWith(waiting));
    expect(screen.getByText("Abebe")).toBeTruthy();
    kit.phone.server.refuse("/driver/sync", 401, "unauthorized");
    await kit.settle(() => kit.phone.sync.run("asked"));
    expect(title()).toBe(words);
    // Only the PIN is missing, and no customer is named.
    expect(screen.getByLabelText(en.signIn.phone).props.value).toBe("0912345601");
    expect(screen.queryByText(/Hawassa/)).toBeNull();
  });

  test("by the driver: the next one reads whose the updates aren't", async () => {
    const driver = await endedWith(2);
    await endSession(driver, null, false);
    await openApp(driver);
    expect(title()).toBe(en.signIn.title);
    expect(screen.getByText(en.signIn.left)).toBeTruthy();
    expect(screen.getByLabelText(en.signIn.phone).props.value).toBe("");
  });
});

describe("a version the server no longer takes", () => {
  test.each([
    [0, en.update.none],
    [1, en.update.one],
    [3, en.update.many.replace("{{n}}", "3")],
  ])("asks to be updated, with %d waiting", async (waiting, words) => {
    const driver = await Driver.signedIn();
    chooseLanguage(driver.db, "en");
    await driver.receive({ id: "load-1" });
    const kit = await openApp(driver, "/loads/load-1");
    for (let i = 0; i < waiting; i++) sendMessage(driver, "load-1", `Message ${i}`);
    kit.phone.server.refuse("/driver/sync", 426, "app_too_old");
    await kit.settle(() => kit.phone.sync.run("asked"));
    expect(title()).toBe(en.update.title);
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.queryByText(en.update.keep) !== null).toBe(waiting > 0);
    expect(screen.queryByText(/Hawassa/)).toBeNull();

    await kit.tap(en.update.now);
    await kit.tap(en.update.website);
    expect(kit.phone.opened).toEqual([
      ["market://kiflet", "https://kiflet.example"],
      ["https://kiflet.example"],
    ]);
    await kit.tap(en.home.call);
    expect(kit.phone.dialled).toEqual(["0116000000"]);

    // Taken after all: back to work, and what waited has gone.
    await kit.settle(() => kit.phone.sync.run("asked"));
    expect(title()).not.toBe(en.update.title);
    expect(kit.phone.waiting).toBe(0);
  });

  test("says so at the sign-in too, and no link gets past it", async () => {
    const { phone, tap, type } = await openSignIn();
    await type(en.signIn.phone, "0912345601");
    await type(en.signIn.pin, "2580");
    phone.server.refuse("/driver/login", 426, "app_too_old");
    await tap("Sign in");
    expect(title()).toBe(en.update.title);
    expect(screen.queryByText(en.home.call)).toBeNull(); // whose office?

    await openApp(phone, "/sign-in");
    expect(title()).toBe(en.update.title);
  });

  test("is over once Kiflet is updated, without a signal too", async () => {
    const driver = await Driver.signedIn();
    chooseLanguage(driver.db, "en");
    await driver.receive({ id: "load-1" });
    driver.server.refuse("/driver/sync", 426, "app_too_old");
    await driver.sync();
    driver.appVersion = "0.2.0";
    await openApp(driver);
    expect(screen.getByText("Abebe")).toBeTruthy();
  });
});

describe("a tapped notification", () => {
  const push = (type: string, load_id = "load-1") => ({ type, load_id, ref: "7K3M" });
  async function atWork() {
    const driver = await Driver.signedIn();
    chooseLanguage(driver.db, "en");
    await driver.receive({ id: "load-1" });
    return openApp(driver);
  }

  test("a load's opens the load, with Home underneath", async () => {
    const { tapPush, tap } = await atWork();
    await tapPush(push("load_changed"));
    expect(screen).toHavePathname("/loads/load-1");
    expect(title()).toBe("7K3M");
    await tap(en.back);
    expect(screen).toHavePathname("/");
  });

  test("a message's opens what was written, from any screen", async () => {
    const { tapPush, tap } = await atWork();
    await tapPush(push("load_changed"));
    await tapPush(push("message"));
    expect(screen).toHavePathname("/loads/load-1/messages");
    await tapPush({ type: "message" });
    expect(screen).toHavePathname("/messages");
    await tap(en.back);
    expect(screen).toHavePathname("/");
  });

  test("a cancelled load's, or the app's own, opens Home", async () => {
    const { tapPush } = await atWork();
    await tapPush(push("message"));
    await tapPush(push("load_cancelled"));
    expect(screen).toHavePathname("/");
    await tapPush(push("message"));
    await tapPush(undefined);
    expect(screen).toHavePathname("/loads/load-1/messages");
  });

  test("a load the phone doesn't have yet: on its way, then there", async () => {
    const { phone, tapPush, settle } = await atWork();
    phone.server.noSignal();
    await tapPush(push("load_assigned", "load-2"));
    expect(screen.getByText("Getting load 7K3M…")).toBeTruthy();
    phone.server.next({ shipments: [aLoad({ id: "load-2", ref: "9QX2" })] });
    await settle(() => phone.sync.run("asked"));
    expect(title()).toBe("9QX2");
  });

  test("a load that isn't theirs after all: gone, once the server has said so", async () => {
    const { tapPush, tap } = await atWork();
    await tapPush(push("load_assigned", "load-2"));
    expect(screen.getByText(en.load.gone)).toBeTruthy();
    await tap(en.load.home);
    expect(screen).toHavePathname("/");
  });

  test("shows nothing to someone who isn't signed in", async () => {
    const driver = await Driver.signedIn();
    chooseLanguage(driver.db, "en");
    await driver.receive({ id: "load-1" });
    await endSession(driver, null);
    const { tapPush } = await openApp(driver);
    await tapPush(push("message"));
    expect(title()).toBe(en.signIn.ended);
  });
});
