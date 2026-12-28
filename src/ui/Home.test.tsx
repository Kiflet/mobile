import { render, screen } from "@testing-library/react-native";
import * as ReactNative from "react-native";
import { StyleSheet } from "react-native";
import { I18nextProvider } from "react-i18next";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { getMeta, setMeta } from "@/data/meta";
import type { Recording } from "@/domain/gps";
import { waitingFor } from "@/data/outbox";
import { resources, startI18n, type Language } from "@/i18n";
import { PhoneProvider } from "@/state/phone";
import { useToasts } from "@/state/toast";

import { Driver } from "../../test/driver";
import { forScreens } from "../../test/screens";
import { aLoad, aMessage } from "../../test/server";
import { Home } from "./Home";
import { themes } from "./theme";
import { Toaster } from "./Toaster";

type Loads = Parameters<typeof aLoad>[0][];

const moves = {
  assigned: [{ to: "in_transit", move: "in_transit" }],
  in_transit: [
    { to: "arrived", move: "arrived" },
    { to: "delayed", move: "delayed" },
  ],
  delayed: [{ to: "in_transit", move: "resume" }],
  arrived: [{ to: "delivered", move: "delivered" }],
  delivered: [],
  cancelled: [],
};
const words = {
  status: { in_transit: "In transit", arrived: "Arrived", assigned: "Assigned" },
  move: { arrived: "I've arrived", resume: "Back on the road" },
  priority: { urgent: "Urgent" },
  refusal: {
    cancelled: "The office cancelled this shipment.",
    held_for_review: "Your delivery record was kept for the office to review.",
  },
};

const screenOf = {
  frame: { x: 0, y: 0, width: 360, height: 800 },
  insets: { top: 24, bottom: 16, left: 0, right: 0 },
};

/** Home, once the first sync has brought these loads. */
async function open(loads: Loads = [], language: Language = "en") {
  const driver = await Driver.signedIn();
  driver.server.config = { ...driver.server.config, moves, labels: { en: words } };
  await driver.receive(...loads);
  const kit = forScreens(driver);
  await render(
    <I18nextProvider i18n={startI18n(language)}>
      <PhoneProvider phone={kit.phone}>
        <SafeAreaProvider initialMetrics={screenOf}>
          <Home />
          <Toaster />
        </SafeAreaProvider>
      </PhoneProvider>
    </I18nextProvider>,
  );
  await kit.settle();
  return kit;
}
const onTheRoad = { id: "load-1", status: "in_transit", destination_city: "Adama" };
const shown = (words: string | RegExp) => screen.queryByText(words) !== null;

afterEach(() => {
  jest.restoreAllMocks();
  useToasts.getState().clear();
});

test.each([
  ["en", "light", "day"],
  ["en", "dark", "night"],
  ["am", "light", "day"],
  ["am", "dark", "night"],
] as const)("with no loads, in %s on a %s phone", async (language, scheme, theme) => {
  jest.spyOn(ReactNative, "useColorScheme").mockReturnValue(scheme);
  const { phone, tap } = await open([], language);
  const { home } = resources[language].translation;
  const heading = screen.getByRole("header", { name: home.empty });
  expect(StyleSheet.flatten(heading.props.style).color).toBe(themes[theme].ink);
  // The road is a picture, not something to read out.
  expect(screen.queryByTestId("truck")).toBeNull();
  expect(screen.getByTestId("truck", { includeHiddenElements: true })).toBeTruthy();
  await tap(home.call);
  expect(phone.dialled).toEqual(["0116000000"]);
});

describe("the loads", () => {
  test("on the road, next and done, each with what a driver needs of it", async () => {
    const { tap } = await open([
      onTheRoad,
      { id: "b", ref: "4FJ8", destination_city: "Mojo", eta: "2026-11-23T07:00:00Z" },
      {
        id: "c",
        ref: "9QX2",
        destination_city: "Djibouti",
        consignee_name: "PK12 yard",
        priority: "urgent",
        eta: "2026-11-21T11:00:00Z",
      },
      { id: "d", ref: "2MRT", status: "delivered", destination_city: "Dessie" },
    ]);
    expect(screen.getByText("Adama")).toBeTruthy();
    expect(screen.getByText("Due today 18:00")).toBeTruthy();
    // The urgent one first, though it came last.
    const towns = screen.getAllByText(/^To /).map((town) => town.props.children);
    expect(towns).toEqual(["To Djibouti", "To Mojo"]);
    for (const seen of ["PK12 yard", "Due tomorrow 14:00", "Urgent", "Due Mon 10:00"]) {
      expect(screen.getByText(seen)).toBeTruthy();
    }
    // Who booked it, when nobody is named to receive it.
    expect(screen.getByText("Hawassa Textile")).toBeTruthy();

    await tap("Done this week, 1");
    expect(screen.getByText("To Dessie")).toBeTruthy();
    await tap("Done this week, 1");
    expect(shown("To Dessie")).toBe(false);
  });

  test("late by the server's clock, not the phone's", async () => {
    const driver = await open([{ ...onTheRoad, eta: "2026-11-20T07:00:00Z" }]);
    expect(screen.getByText("Was due today 10:00")).toBeTruthy();
    // The phone is two hours fast: by the server's clock it isn't due yet.
    const { phone, settle } = driver;
    const state = getMeta(phone.db, "sync:driver-1")!;
    setMeta(phone.db, "sync:driver-1", { ...state, clockOffset: -2 * 60 * 60_000 });
    await settle();
    expect(screen.getByText("Due today 10:00")).toBeTruthy();
  });

  test("a status newer than the app is on the road, in the server's code", async () => {
    await open([{ ...onTheRoad, status: "at_customs" }]);
    expect(screen.getByText("Adama")).toBeTruthy();
    expect(screen.getByText("at_customs")).toBeTruthy();
  });

  test("one with nothing in it that can be read is still there", async () => {
    await open([
      { ...onTheRoad, destination_city: "", destination_address: "", eta: null },
    ]);
    expect(screen.getAllByText("7K3M")).toHaveLength(2);
  });
});

describe("the main move", () => {
  test("is one tap, saved without a signal, and says so", async () => {
    const { phone, tap } = await open([onTheRoad]);
    phone.activity.setState({ connected: false });
    await tap("I've arrived");
    expect(phone.load()?.status).toBe("arrived");
    expect(phone.buzzed).toEqual([1]);
    expect(screen.getByText("7K3M: Arrived")).toBeTruthy();
    expect(screen.getByText("Waiting to send")).toBeTruthy();
    expect(screen.getByText("1 waiting · No signal")).toBeTruthy();
    expect(screen.getByRole("button", { name: "delivered" })).toBeTruthy();
  });

  test("can be taken back for five seconds", async () => {
    const { phone, tap, settle } = await open([onTheRoad]);
    await tap("I've arrived");
    await tap("Undo");
    expect(phone.load()?.status).toBe("in_transit");
    expect(phone.waiting).toBe(0);
    expect(shown("7K3M: Arrived")).toBe(false);

    await tap("I've arrived");
    await settle(undefined, 4900);
    expect(shown("Undo")).toBe(true);
    await settle(undefined, 100);
    expect(shown("Undo")).toBe(false);
    expect(phone.load()?.status).toBe("arrived");
  });

  test("taken back too late, says it was sent", async () => {
    const { phone, tap } = await open([onTheRoad]);
    await tap("I've arrived");
    phone.wait(5000); // the phone slept
    await tap("Undo");
    expect(phone.load()?.status).toBe("arrived");
    expect(screen.getByText("Too late to undo: it was already sent.")).toBeTruthy();
  });
});

describe("news", () => {
  /** The driver's arrival, answered so. */
  async function refused(code: string) {
    const kit = await open([onTheRoad]);
    const { phone, tap, settle } = kit;
    await tap("I've arrived");
    phone.wait(5000);
    const [item] = waitingFor(phone.db, "driver-1", "load-1");
    phone.server.refusals.set(item!.clientId, { code, message: "The server's words." });
    await settle(() => phone.sync.run("asked"));
    return kit;
  }

  test("a refused update is told until the driver has read it", async () => {
    const { tap } = await refused("cancelled");
    expect(screen.getByText("7K3M: not applied")).toBeTruthy();
    expect(screen.getByText(words.refusal.cancelled)).toBeTruthy();
    await tap("OK, got it");
    expect(shown("7K3M: not applied")).toBe(false);
  });

  test("a delivery the office checks isn't told as refused", async () => {
    await refused("held_for_review");
    expect(screen.getByText(words.refusal.held_for_review)).toBeTruthy();
    expect(shown("7K3M: not applied")).toBe(false);
  });

  test("a refusal newer than the app is told in the server's words", async () => {
    await refused("customs_hold");
    expect(screen.getByText("The server's words.")).toBeTruthy();
  });

  test("the newest message first, then the one before", async () => {
    const { phone, tap, settle } = await open([onTheRoad]);
    phone.server.next({
      messages: [
        aMessage({ id: "1", text: "Unload at gate 4", at: "2026-11-20T07:00:00Z" }),
        aMessage({
          id: "2",
          kind: "cancelled",
          note: "The customer called it off.",
          at: "2026-11-20T07:30:00Z",
        }),
      ],
    });
    await settle(() => phone.sync.run("asked"));
    expect(screen.getByText("From the office · 7K3M")).toBeTruthy();
    expect(
      screen.getByText("The office cancelled this load. The customer called it off."),
    ).toBeTruthy();
    expect(shown("Unload at gate 4")).toBe(false);
    await tap("OK, got it");
    expect(shown("Unload at gate 4")).toBe(true);
    await tap("OK, got it");
    expect(shown(/From the office/)).toBe(false);
  });

  test("a paused company: said, and whom to call, and work goes on", async () => {
    const { phone, tap, settle } = await open([onTheRoad]);
    phone.server.refuse("/driver/sync", 403, "tenant_suspended");
    await settle(() => phone.sync.run("asked"));
    expect(screen.getByText(/account is paused/)).toBeTruthy();
    expect(screen.getByText("Paused")).toBeTruthy();
    await tap("Call the office");
    expect(phone.dialled).toEqual(["0116000000"]);
    await tap("I've arrived");
    expect(screen.getByText("1 waiting · Paused")).toBeTruthy();
  });

  test("a phone almost full: what Kiflet uses, and where to free space", async () => {
    const { phone, tap, settle } = await open([onTheRoad]);
    expect(shown(/almost full/)).toBe(false);
    await settle(() => phone.activity.setState({ freeKb: 12_000 }));
    expect(screen.getByText(/almost full/)).toBeTruthy();
    expect(screen.getByText("Kiflet itself uses 348 KB.")).toBeTruthy();
    await tap("Free space");
    expect(phone.freeSpace).toHaveBeenCalledTimes(1);

    // One banner at a time, the more urgent first.
    phone.server.refuse("/driver/sync", 403, "tenant_suspended");
    await settle(() => phone.sync.run("asked"));
    expect(screen.getByText(/account is paused/)).toBeTruthy();
    expect(shown(/almost full/)).toBe(false);
  });

  test("a trip that can't be recorded: why, and the button that helps", async () => {
    const { phone, tap, settle } = await open([onTheRoad]);
    const tell = (recording: Recording | null) =>
      settle(() => phone.activity.setState({ recording }));
    await tell("denied");
    expect(screen.getByText(/isn't allowed to see where you are/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Location off" })).toBeTruthy();
    await tap("Turn on");
    expect(phone.turnOnLocation).toHaveBeenCalledTimes(1);
    await tell("stopped");
    await tap("Try again");
    expect(phone.turnOnLocation).toHaveBeenCalledTimes(2);

    await tell("recording");
    expect(shown("Turn on")).toBe(false);
    expect(screen.getByRole("button", { name: "Recording" })).toBeTruthy();
    await tell(null);
    expect(shown("Recording")).toBe(false);
  });

  test("notifications not allowed: why it matters, and Allow", async () => {
    const { phone, tap, settle } = await open();
    expect(shown("Allow")).toBe(false);
    await settle(() => phone.activity.setState({ mayNotify: false }));
    expect(screen.getByText(/tell you about new loads and messages/)).toBeTruthy();
    await tap("Allow");
    expect(phone.allowNotices).toHaveBeenCalledTimes(1);
    await settle(() => phone.activity.setState({ mayNotify: true }));
    expect(shown("Allow")).toBe(false);
  });

  test("a move goes with where the truck is", async () => {
    const { phone, tap } = await open([onTheRoad]);
    const at = phone.now().getTime();
    const fix = { lat: 8.55, lng: 39.27, accuracyM: 9, at };
    setMeta(phone.db, "trip:driver-1", { anchor: fix, last: fix, parked: false });
    await tap("I've arrived");
    const [moved] = waitingFor(phone.db, "driver-1", "load-1");
    expect(moved?.payload).toMatchObject({ place: { lat: 8.55, lng: 39.27 } });
  });

  test("a load the office took away is not the driver's to drive", async () => {
    const { phone, tap, settle } = await open([onTheRoad]);
    await tap("I've arrived"); // not sent yet, so the phone keeps the load
    phone.server.next({ removed: [{ id: "load-1", reason: "reassigned" }] });
    await settle(() => phone.sync.run("asked"));
    expect(phone.load()?.removedReason).toBe("reassigned");
    expect(shown("Adama")).toBe(false);
  });
});

test("pulling down sends and fetches at once", async () => {
  const { phone, settle } = await open();
  phone.server.next({ shipments: [aLoad(onTheRoad)] });
  const { refreshControl } = screen.getByTestId("home").props;
  await settle(() => refreshControl.props.onRefresh());
  expect(screen.getByText("Adama")).toBeTruthy();
});
