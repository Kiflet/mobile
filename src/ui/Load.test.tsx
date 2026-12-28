import { router } from "expo-router";
import { fireEvent, screen } from "expo-router/testing-library";
import { Keyboard } from "react-native";

import { move } from "@/actions/move";
import { unseenMessages } from "@/data/messages";
import { getMeta, setMeta } from "@/data/meta";
import { waitingFor } from "@/data/outbox";
import { outbox } from "@/data/schema";
import { resources, type Language } from "@/i18n";
import { chooseLanguage } from "@/session/language";
import { useToasts } from "@/state/toast";

import { openApp, title } from "../../test/app";
import { Driver } from "../../test/driver";
import { aLoad, aMessage } from "../../test/server";

const to = (code: string, move = code) => ({ to: code, move });
const moves = {
  assigned: [to("in_transit"), to("delivered")],
  in_transit: [to("arrived"), to("delayed"), to("issue"), to("delivered")],
  delayed: [to("in_transit", "resume"), to("arrived"), to("issue")],
  issue: [to("in_transit", "resume"), to("delayed"), to("arrived")],
  arrived: [to("delivered"), to("issue"), to("in_transit", "resume")],
  delivered: [],
  cancelled: [],
};
const words = {
  status: {
    assigned: "Assigned",
    in_transit: "In transit",
    delayed: "Delayed",
    issue: "Problem",
    arrived: "Arrived",
    delivered: "Delivered",
  },
  move: {
    in_transit: "Start trip",
    resume: "Back on the road",
    arrived: "I've arrived",
    delayed: "Report a delay",
    issue: "Report a problem",
    delivered: "Record delivery",
  },
  reason: { weather: "Weather", other: "Other", accident: "Accident" },
  priority: { urgent: "Urgent" },
};
const reasons = (...codes: string[]) => codes.map((code) => ({ code, label: code }));

/** The app of a driver with this load, at one of its screens. */
async function open(
  change: Parameters<typeof aLoad>[0] = {},
  { at = "", language = "en" }: { at?: string; language?: Language } = {},
) {
  const driver = await Driver.signedIn();
  chooseLanguage(driver.db, language);
  driver.server.config = {
    ...driver.server.config,
    moves,
    labels: { en: words },
    delay_reasons: reasons("weather", "customs", "other"),
    issue_reasons: reasons("accident", "other"),
  };
  await driver.receive({ id: "load-1", destination_city: "Adama", ...change });
  return openApp(driver, `/loads/load-1${at}`);
}
const { en, am } = { en: resources.en.translation, am: resources.am.translation };
const shown = (what: string | RegExp) => screen.queryByText(what) !== null;
const button = (name: string | RegExp) => screen.queryByRole("button", { name });
const lastMove = (phone: Driver) => waitingFor(phone.db, "driver-1", "load-1").at(-1);

afterEach(() => {
  jest.restoreAllMocks();
  useToasts.setState({ toast: null, foot: null });
});

describe("a move that found no data", () => {
  const sms_commands = {
    in_transit: "ET {ref} 1",
    arrived: "ET {ref} 3",
    issue: "ET {ref} 5",
  };
  const texts = (phone: { opened: string[][] }) =>
    phone.opened.map(([link]) => decodeURIComponent(link!));

  /** The load's screen, with no data since the phone's first sync. */
  async function openOffline(status = "in_transit") {
    const app = await open({ status });
    const { phone, settle } = app;
    const { config } = getMeta(phone.db, "config")!;
    const known = { ...(config as object), sms_commands };
    await settle(() => {
      setMeta(phone.db, "config", { etag: null, config: known });
      phone.server.interrupt("/driver/sync", () => {
        throw new TypeError("Network request failed");
      });
    });
    return app;
  }
  const minutes = (n: number) => n * 60_000;

  test("is offered by SMS after 15 minutes, and stays to be sent", async () => {
    const { phone, tap, settle } = await openOffline();
    jest.spyOn(phone.sync, "run").mockResolvedValue();
    await tap("I've arrived");
    expect(button(en.sms.send)).toBeNull();
    await settle(() => phone.wait(minutes(15)));
    await settle(() => jest.advanceTimersByTime(minutes(1)));
    expect(shown(/^“Arrived” hasn't reached the office/)).toBe(true);

    await tap(en.sms.send);
    expect(texts(phone)).toEqual(["sms:6060?body=ET 7K3M 3"]);
    expect(shown(/^A text message for “Arrived” is written/)).toBe(true);
    expect(button(en.sms.notNow)).toBeNull();
    expect(phone.waiting).toBe(1);
    await tap(en.sms.again);
    expect(texts(phone)).toHaveLength(2);
  });

  test("goes with its reason, or the driver's words when it is another", async () => {
    const { phone, settle, tap } = await openOffline();
    const issue = { shipmentId: "load-1", to: "issue", place: null };
    await settle(() => {
      move(phone, { ...issue, reason: "accident" });
      phone.wait(minutes(16));
    });
    await tap(en.sms.send);
    await settle(() => {
      phone.db.delete(outbox).run();
      move(phone, { ...issue, reason: "other", note: "A burst wheel" });
      phone.wait(minutes(16));
      phone.addLoad({ id: "another" });
    });
    await tap(en.sms.send);
    expect(texts(phone)).toEqual([
      "sms:6060?body=ET 7K3M 5 Accident",
      "sms:6060?body=ET 7K3M 5 A burst wheel",
    ]);
  });

  test("can be left for later, and is still in the list of what waits", async () => {
    const { phone, settle, tap } = await openOffline();
    await settle(() => {
      move(phone, { shipmentId: "load-1", to: "arrived", place: null });
      phone.wait(minutes(16));
    });
    await tap(en.sms.notNow);
    expect(button(en.sms.send)).toBeNull();
    await settle(() => router.navigate("/sending"));
    await tap(en.sms.send);
    expect(texts(phone)).toEqual(["sms:6060?body=ET 7K3M 3"]);
  });
});

describe("a load", () => {
  test("says where to, by when, what it is, and whom to call", async () => {
    const { phone, tap } = await open({
      priority: "urgent",
      planned_pickup: "2026-11-20T11:00:00Z",
      destination_address: "Kality, gate 3",
      consignee_name: "Sheba Construction",
      consignee_phone: "0911000002",
      instructions: "Call the gate first.",
      destination_lat: 8.9,
      destination_lng: 38.7,
    });
    expect(title()).toBe("7K3M");
    for (const seen of [
      ...["Adama", "Pickup today 14:00", "Due today 18:00", "Assigned", "Urgent"],
      ...["Kality, gate 3", "Sheba Construction", "Hawassa Textile", "Cotton"],
      ...["152 bales, 12 t", "Call the gate first.", "ET-20261119-7K3M"],
    ]) {
      expect(screen.getByText(seen)).toBeTruthy();
    }
    // In full: the driver may have to call from another phone.
    expect(shown("0911000002") && shown("0911000001")).toBe(true);
    await tap(en.load.callReceiver);
    await tap(en.load.callCustomer);
    await tap(en.home.call);
    expect(phone.dialled).toEqual(["0911000002", "0911000001", "0116000000"]);
    await tap(en.load.directions);
    expect(phone.opened[0]?.[0]).toBe("geo:8.9,38.7?q=8.9,38.7");
  });

  test("with nobody named to receive it, the customer is whom to call", async () => {
    const { phone, tap } = await open();
    expect(shown(en.load.receiver)).toBe(false);
    await tap(en.load.callCustomer);
    expect(phone.dialled).toEqual(["0911000001"]);
  });

  test("stored by an older app, with fields missing, still opens", async () => {
    const { phone, tap, settle } = await open();
    await tap(en.back);
    await settle(() => phone.addLoad({ id: "old", ref: "4FJ8", json: {} }));
    await tap(/^To 4FJ8/);
    expect(title()).toBe("4FJ8");
    expect(button(en.load.directions)).toBeNull();
    await tap("Start trip");
    expect(phone.load("old")?.status).toBe("in_transit");
  });

  test("the trip starts with one tap, which can be taken back", async () => {
    const { phone, tap } = await open();
    await tap("Start trip");
    expect(phone.load()?.status).toBe("in_transit");
    expect(phone.buzzed).toEqual([1]);
    expect(shown("7K3M: In transit")).toBe(true);
    expect(shown(en.home.toSend)).toBe(true);
    expect(button("I've arrived")).toBeTruthy();
    await tap("Undo");
    expect(phone.load()?.status).toBe("assigned");
    expect(button("Start trip")).toBeTruthy();
  });

  test("arrived: the main button records the delivery", async () => {
    const { tap } = await open({ status: "arrived" });
    expect(button("Report a problem")).toBeTruthy();
    expect(button("Back on the road")).toBeTruthy();
    await tap("Record delivery");
    expect(title()).toBe(en.deliver.title);
  });

  test("over: nothing to do but write to the office", async () => {
    await open({ status: "delivered", delivered_at: "2026-11-19T07:00:00Z" });
    expect(shown("Delivered yesterday 10:00")).toBe(true);
    expect(shown(/^(Due|Was due)/)).toBe(false);
    expect(button(en.load.directions)).toBeNull();
    expect(button(/Report/)).toBeNull();
    expect(button(en.messages.write)).toBeTruthy();
  });

  test("taken away while it is open: said, with the way back", async () => {
    const { phone, tap, settle } = await open();
    phone.server.next({ removed: [{ id: "load-1", reason: "reassigned" }] });
    await settle(() => phone.sync.run("asked"));
    expect(shown(en.load.gone)).toBe(true);
    expect(shown("Hawassa Textile")).toBe(false);
    await tap(en.load.home);
    expect(shown(en.home.empty)).toBe(true);
  });

  test("taken away with a move not sent: no longer theirs to drive", async () => {
    const { phone, tap, settle } = await open();
    await tap("Start trip");
    phone.server.next({ removed: [{ id: "load-1", reason: "reassigned" }] });
    await settle(() => phone.sync.run("asked"));
    expect(phone.load()?.removedReason).toBe("reassigned");
    expect(button("I've arrived")).toBeNull();
  });

  test("late as the minutes pass, on a screen left open", async () => {
    const { phone, settle } = await open({ eta: "2026-11-20T08:00:30Z" });
    expect(shown("Due today 11:00")).toBe(true);
    phone.wait(60_000);
    await settle(undefined, 60_000);
    expect(shown("Was due today 11:00")).toBe(true);
  });
});

test("from Home to a load and back, by its sign or its row", async () => {
  const { tap } = await open({ status: "in_transit" });
  await tap(en.back);
  await tap(/^Adama/);
  expect(title()).toBe("7K3M");
  await tap(en.back);
  expect(shown(en.home.road)).toBe(true);
});

describe("a report", () => {
  test("a delay: one tap for the reason, sent, and back on the load", async () => {
    const { phone, tap, choose } = await open({ status: "in_transit" });
    await tap("Report a delay");
    expect(title()).toBe("Report a delay");
    expect(shown("7K3M, to Adama")).toBe(true);
    expect(shown("customs")).toBe(true); // a reason newer than the words
    await tap(en.report.send);
    expect(shown(en.report.choose)).toBe(true);
    expect(phone.waiting).toBe(0);

    await choose("Weather");
    await tap(en.report.send);
    expect(lastMove(phone)?.payload).toMatchObject({ to: "delayed", reason: "weather" });
    expect(title()).toBe("7K3M");
    expect(shown("Weather")).toBe(true);
    expect(shown("7K3M: Delayed")).toBe(true);
    await tap("Undo");
    expect(phone.load()?.status).toBe("in_transit");
  });

  test("a problem: the office can be called; Other says what happened", async () => {
    const { phone, tap, type, choose } = await open({ status: "in_transit" });
    await tap("Report a problem");
    await tap(en.home.call);
    expect(phone.dialled).toEqual(["0116000000"]);
    await choose("Other");
    await tap(en.report.send);
    expect(shown(en.report.noteNeeded)).toBe(true);
    expect(phone.waiting).toBe(0);
    await type(`${en.report.noteOther}. ${en.report.noteNeeded}`, " A flat tyre ");
    await tap(en.report.send);
    expect(lastMove(phone)?.payload).toMatchObject({
      to: "issue",
      reason: "other",
      note: "A flat tyre",
    });
  });

  test("a delay whose cause changed is reported again", async () => {
    const { phone, tap, choose } = await open({
      status: "delayed",
      status_reason: "weather",
    });
    await tap(en.load.updateDelay);
    expect(title()).toBe(en.load.updateDelay);
    await choose("customs");
    await tap(en.report.send);
    expect(phone.load()).toMatchObject({ status: "delayed", statusReason: "customs" });
  });

  test("of something that needs no reason opens the load instead", async () => {
    await open({}, { at: "/report/arrived" });
    expect(title()).toBe("7K3M");
    expect(button("Start trip")).toBeTruthy();
  });
});

describe("messages", () => {
  test("what the office wrote is new until its screen is opened", async () => {
    const { phone, tap, settle } = await open();
    phone.server.next({
      messages: [
        aMessage({ id: "1", text: "Road works near Metehara" }),
        aMessage({ id: "2", text: "Gate 3, not 1", at: "2026-11-20T07:45:00Z" }),
      ],
    });
    await settle(() => phone.sync.run("asked"));
    // The load shows the last one, and how many there are.
    expect(shown("From the office (2)")).toBe(true);
    expect(shown("Gate 3, not 1")).toBe(true);
    expect(shown("Road works near Metehara")).toBe(false);
    expect(unseenMessages(phone.db, "driver-1")).toHaveLength(2);
    await tap(en.messages.write);
    expect(shown("Road works near Metehara")).toBe(true);
    await settle();
    expect(unseenMessages(phone.db, "driver-1")).toEqual([]);
  });

  test("one to the office shows at once, and until it is sent, says so", async () => {
    const { phone, tap, type, settle } = await open({}, { at: "/messages" });
    expect(shown(en.messages.empty)).toBe(true);
    await tap(en.messages.send); // nothing written
    expect(phone.waiting).toBe(0);

    await type(en.messages.box, "At Awash.");
    await tap(en.messages.callMe);
    expect(screen.getByLabelText(en.messages.box).props.value).toBe(
      "At Awash. Please call me",
    );
    await tap(en.messages.send);
    expect(shown("At Awash. Please call me")).toBe(true);
    expect(shown("You, today 11:00")).toBe(true);
    expect(shown(en.home.toSend)).toBe(true);
    expect(screen.getByLabelText(en.messages.box).props.value).toBe("");
    await settle(() => phone.sync.run("asked"));
    expect(shown("At Awash. Please call me")).toBe(true);
    expect(shown(en.home.toSend)).toBe(false);
  });

  test("in the order they were written, though the phone's clock is wrong", async () => {
    const { phone, tap, type, settle } = await open({}, { at: "/messages" });
    // The phone is two hours fast; the office answers a minute later.
    const state = getMeta(phone.db, "sync:driver-1")!;
    setMeta(phone.db, "sync:driver-1", { ...state, clockOffset: -2 * 60 * 60_000 });
    await type(en.messages.box, "Where do I unload?");
    await tap(en.messages.send);
    phone.server.clock = () => new Date(phone.now().getTime() - 2 * 60 * 60_000);
    phone.server.next({
      messages: [aMessage({ text: "At gate 3", at: "2026-11-20T06:01:00Z" })],
    });
    await settle(() => phone.sync.run("asked"));
    const both = screen.getAllByText(/^(Where do I unload\?|At gate 3)$/);
    expect(both.map((one) => one.props.children)).toEqual([
      "Where do I unload?",
      "At gate 3",
    ]);
    expect(shown("You, today 09:00")).toBe(true);
  });

  test("from Home's card straight to the answer", async () => {
    const { phone, tap, settle } = await open();
    await tap(en.back);
    phone.server.next({
      messages: [
        aMessage(),
        aMessage({
          id: "2",
          shipment_id: "",
          tracking_number: "",
          at: "2026-11-20T06:00:00Z",
        }),
      ],
    });
    await settle(() => phone.sync.run("asked"));
    await tap(en.messages.reply);
    expect(title()).toBe("The office · 7K3M");
    await tap(en.back);
    // To every driver, about no load: there is nothing to answer on.
    expect(shown("From the office")).toBe(true);
    expect(button(en.messages.reply)).toBeNull();
  });
});

test("in Amharic, every word of the app's own", async () => {
  const { tap } = await open({ status: "in_transit" }, { language: "am" });
  for (const words of [am.load.directions, am.load.callCustomer, am.messages.write]) {
    expect(button(words)).toBeTruthy();
  }
  expect(shown("152 bales, 12 ቶን")).toBe(true);
  await tap("Report a delay"); // the server's words, in English in this test
  expect(shown(am.report.whyDelay)).toBe(true);
  expect(button(am.report.send)).toBeTruthy();
});

test("a toast is said above the open screen's main button", async () => {
  const { settle } = await open();
  const layout = { nativeEvent: { layout: { height: 104 } } };
  await settle(() => fireEvent(screen.getByTestId("foot"), "layout", layout));
  expect(useToasts.getState().foot?.height).toBe(104);
});

test("the main button sits on the keyboard, with no gap for the phone's bar", async () => {
  const listeners = new Map<string, () => void>();
  jest.spyOn(Keyboard, "addListener").mockImplementation((event, listener) => {
    listeners.set(event, listener as () => void);
    return { remove: () => listeners.delete(event) } as never;
  });
  const { settle } = await open({}, { at: "/messages" });
  const edges = () => screen.getByTestId("foot").props.edges;
  const closed = edges();
  await settle(listeners.get("keyboardDidShow"));
  expect(edges()).not.toEqual(closed);
  await settle(listeners.get("keyboardDidHide"));
  expect(edges()).toEqual(closed);
});
