import { useLocales } from "expo-localization";
import { renderRouter, screen } from "expo-router/testing-library";
import { StyleSheet } from "react-native";

import { getMeta } from "@/data/meta";
import { settingsOf } from "@/data/settings";
import { resources, type Language as Code } from "@/i18n";
import { chooseLanguage } from "@/session/language";
import { PhoneProvider } from "@/state/phone";
import { endSession } from "@/session/session";
import { sendMessage } from "@/actions/message";

import { Driver } from "../../test/driver";
import { Phone } from "../../test/phone";
import { forScreens } from "../../test/screens";
import { aLoad, aProfile } from "../../test/server";
import { ChoosePin } from "./ChoosePin";
import { ForgotPin } from "./ForgotPin";
import { Home } from "./Home";
import { Language } from "./Language";
import { Screens } from "./Screens";
import { SignIn } from "./SignIn";

jest.mock("expo-localization", () => ({ useLocales: jest.fn() }));
const phoneSpeaks = (languageCode: Code) =>
  jest.mocked(useLocales).mockReturnValue([{ languageCode }] as never);
beforeEach(() => phoneSpeaks("en"));

/** The app, opened at its start or by a link. */
async function open<P extends Phone>(inMemory: P, initialUrl = "/") {
  const kit = forScreens(inMemory);
  await renderRouter(
    {
      _layout: () => (
        <PhoneProvider phone={kit.phone}>
          <Screens />
        </PhoneProvider>
      ),
      index: Home,
      language: Language,
      "sign-in": SignIn,
      "forgot-pin": ForgotPin,
      "choose-pin": ChoosePin,
      debug: () => null,
    },
    { initialUrl },
  );
  await kit.settle();
  return kit;
}
/** A phone on which someone has chosen English. */
async function openSignIn() {
  const phone = new Phone();
  chooseLanguage(phone.db, "en");
  return open(phone);
}
const title = () => screen.getByRole("header").props.children;
const { en, am } = { en: resources.en.translation, am: resources.am.translation };

describe("the first start", () => {
  test.each([
    ["en", "English", en],
    ["am", "አማርኛ", am],
  ] as const)(
    "asks for the language, %s filled in on such a phone",
    async (code, name, words) => {
      phoneSpeaks(code);
      const { tap } = await open(new Phone());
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
    const { phone, tap } = await open(new Phone());
    await tap("አማርኛ");
    expect(title()).toBe(am.signIn.title);
    await tap("English");
    expect(title()).toBe(en.signIn.title);
    expect(getMeta(phone.db, "language")?.code).toBe("en");
  });
});

describe("signing in", () => {
  test("opens Home, with the loads, in the language chosen", async () => {
    const { phone, tap, type } = await open(new Phone());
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

  test("the PIN is dots until the driver asks", async () => {
    const { tap } = await openSignIn();
    const hidden = () => screen.getByLabelText(en.signIn.pin).props.secureTextEntry;
    expect(hidden()).toBe(true);
    await tap(/PIN: Show/);
    expect(hidden()).toBe(false);
  });

  test.each(["/", "/choose-pin", "/language", "/debug"])(
    "a link to %s shows no load to someone who isn't signed in",
    async (link) => {
      const driver = await Driver.signedIn();
      await driver.receive({ id: "load-1" });
      await endSession(driver, null);
      chooseLanguage(driver.db, "en");
      await open(driver, link);
      expect(screen.queryByText(/Hawassa/)).toBeNull();
      if (link !== "/debug") expect(title()).toBe(en.signIn.ended);
    },
  );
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
    const kit = await open(await endedWith(waiting));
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
    await open(driver);
    expect(title()).toBe(en.signIn.title);
    expect(screen.getByText(en.signIn.left)).toBeTruthy();
    expect(screen.getByLabelText(en.signIn.phone).props.value).toBe("");
  });
});
