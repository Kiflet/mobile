import { router } from "expo-router";
import { fireEvent, screen } from "expo-router/testing-library";
import { AppState, StyleSheet, type AppStateStatus } from "react-native";

import { dropDraft, saveDraft } from "@/actions/draft";
import { draftOf } from "@/data/drafts";
import { waitingFor } from "@/data/outbox";
import { files } from "@/data/schema";
import { chooseSetting } from "@/data/settings";
import { resources, type Language } from "@/i18n";
import { chooseLanguage } from "@/session/language";
import { useToasts } from "@/state/toast";

import { openApp, title } from "../../test/app";
import { Driver } from "../../test/driver";
import { aLoad } from "../../test/server";

type MockCameraProps = { ref: unknown; onCameraReady(): void };
const mockCamera = {
  permission: { status: "granted", granted: true, canAskAgain: true },
  ask: jest.fn(),
  look: jest.fn(),
  shoot: jest.fn(),
};
jest.mock("expo-camera", () => {
  const { useEffect, useImperativeHandle } = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  return {
    useCameraPermissions: () => [mockCamera.permission, mockCamera.ask, mockCamera.look],
    CameraView: ({ ref, onCameraReady, ...props }: MockCameraProps) => {
      useImperativeHandle(ref, () => ({ takePictureAsync: mockCamera.shoot }));
      useEffect(() => onCameraReady(), [onCameraReady]);
      return <View testID="camera" {...props} />;
    },
  };
});

/** What draws the signature on the phone, as `Svg.toDataURL` calls it. */
jest.mock("react-native-svg/lib/commonjs/fabric/NativeSvgViewModule", () => ({
  __esModule: true,
  default: { toDataURL: (...how: unknown[]) => mockDraw(...how) },
}));
const mockDraw = jest.fn();

const to = (code: string) => ({ to: code, move: code });
const moves = {
  assigned: [to("in_transit")],
  in_transit: [to("arrived"), to("delivered")],
  arrived: [to("delivered"), to("issue")],
  delivered: [],
  cancelled: [],
};
const words = {
  status: { arrived: "Arrived", delivered: "Delivered", cancelled: "Cancelled" },
  move: { delivered: "Record delivery", arrived: "I've arrived" },
  reason: { met_elsewhere: "Met them elsewhere", other: "Other" },
};
const dropOff = { destination_lat: 8.54, destination_lng: 39.27, tolerance_m: 500 };
/** So many metres north of the drop-off. */
const north = (metres: number) => ({ lat: 8.54 + metres / 111_195, lng: 39.27 });

type Options = {
  at?: string;
  language?: Language;
  place?: { lat: number; lng: number } | null;
  before?: (driver: Driver) => void;
};

/** The app of a driver at the drop-off, recording the delivery. */
async function open(change: Parameters<typeof aLoad>[0] = {}, options: Options = {}) {
  const { at = "/deliver", language = "en", place = north(120), before } = options;
  const driver = await Driver.signedIn();
  chooseLanguage(driver.db, language);
  driver.server.config = {
    ...driver.server.config,
    moves,
    labels: { en: words },
    max_photos: 3,
    photo_max_px: 1280,
    photo_quality: 0.6,
    location_reasons: [
      { code: "met_elsewhere", label: "Met them elsewhere" },
      { code: "other", label: "Other" },
    ],
  };
  const load = { id: "load-1", status: "arrived", destination_city: "Adama" };
  await driver.receive({ ...load, ...dropOff, consignee_name: "Girma Wolde", ...change });
  before?.(driver);
  driver.place = place;
  return openApp(driver, `/loads/load-1${at}`);
}

const { deliver, photo, sign, saved, home } = resources.en.translation;
const shown = (what: string | RegExp) => screen.queryByText(what) !== null;
const button = (name: string | RegExp) => screen.queryByRole("button", { name });
const pods = (phone: Driver) =>
  waitingFor(phone.db, "driver-1", "load-1").filter(({ kind }) => kind === "pod");
const draft = (phone: Driver) => draftOf(phone.db, "driver-1", "load-1");
const signed = (driver: Driver) => driver.startDraft();

beforeEach(() => {
  mockCamera.permission = { status: "granted", granted: true, canAskAgain: true };
  mockCamera.shoot.mockResolvedValue("one.jpg");
  mockDraw.mockImplementation((_view, _size, done: (png: string) => void) =>
    done("signed.png"),
  );
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  useToasts.setState({ toast: null, foot: null });
});

/** Draws on the pad, whose box is this. */
async function draw(points: [number, number][], [width, height] = [320, 210]) {
  const pad = screen.getByTestId("pad");
  const at = ([locationX, locationY]: [number, number]) => ({
    nativeEvent: { locationX, locationY },
  });
  await fireEvent(pad, "layout", { nativeEvent: { layout: { width, height } } });
  await fireEvent(pad, "responderGrant", at(points[0]!));
  for (const point of points.slice(1)) await fireEvent(pad, "responderMove", at(point));
  await fireEvent(pad, "responderRelease", at(points.at(-1)!));
}

test("a delivery, from the load to the office", async () => {
  const { phone, tap, type, settle } = await open({}, { at: "" });
  await tap("Record delivery");
  expect(title()).toBe(deliver.title);
  expect(shown("You are at the drop-off, 120 m")).toBe(true);
  expect(draft(phone)).toBeNull(); // looking begins nothing

  await tap("Girma Wolde");
  await type(deliver.phone, "0911 22 33 44");
  await tap(deliver.damaged);

  await tap(deliver.take);
  await tap(photo.shoot);
  await tap(photo.use);
  expect(shown("1 of 3")).toBe(true);

  await tap(deliver.sign);
  expect(shown("Girma Wolde, please sign that you received this load.")).toBe(true);
  await draw([
    [20, 100],
    [120, 60],
    [200, 110],
  ]);
  await tap(sign.done);
  expect(mockDraw.mock.lastCall![1]).toEqual({ width: 1000, height: 656 });
  expect(title()).toBe(deliver.title);
  expect(button(deliver.signAgain)).toBeTruthy();

  phone.server.interrupt("/driver/sync", () => {
    throw new TypeError("Network request failed");
  });
  await tap(deliver.save);
  expect(shown(saved.saved)).toBe(true);
  expect(phone.buzzed).toEqual([2]);
  const [pod] = pods(phone);
  expect(pod?.payload).toEqual({
    recipientName: "Girma Wolde",
    recipientPhone: "0911 22 33 44",
    notes: deliver.damaged,
    locationReason: "",
    place: north(120),
  });
  const kept = phone.db.select().from(files).all();
  expect(kept).toHaveLength(2);
  expect(kept.every(({ owner }) => owner === pod!.clientId)).toBe(true);
  expect(kept.find(({ kind }) => kind === "photo")).toMatchObject({
    uri: "drafts/load-1/one.jpg",
    lat: north(120).lat,
  });

  // What was typed last mustn't begin the draft again.
  await settle(() => undefined, 2000);
  expect(draft(phone)).toBeNull();

  await tap(saved.home);
  expect(screen.getByTestId("home")).toBeTruthy();
  expect(shown(home.unfinished)).toBe(false);
});

test("says when the office has it", async () => {
  const { phone, tap, settle } = await open({}, { before: signed });
  await tap(deliver.save);
  expect(shown(saved.saved)).toBe(true);
  await settle(() => phone.sync.run("asked"));
  await settle(() => phone.sync.run("asked"));
  expect(pods(phone)).toEqual([]);
  expect(shown(saved.sent)).toBe(true);
});

describe("what is missing", () => {
  test("is said beside it, and nothing is saved", async () => {
    const { phone, tap, type } = await open();
    await tap(deliver.save);
    expect(shown(deliver.needName)).toBe(true);
    expect(shown(deliver.needSignature)).toBe(true);
    await type(`${deliver.name}. ${deliver.needName}`, "Almaz");
    await type(deliver.phone, "12345");
    expect(shown(deliver.needName)).toBe(false);
    expect(shown(deliver.needPhone)).toBe(true);
    expect(pods(phone)).toEqual([]);
  });

  test("isn't asked for before the driver tries", async () => {
    await open();
    expect(shown(deliver.needName)).toBe(false);
    expect(shown(deliver.needSignature)).toBe(false);
  });
});

describe("away from the drop-off", () => {
  const farAway = { place: north(2400), before: signed };

  test("it asks why, and saves the reason", async () => {
    const { phone, tap, choose } = await open({}, farAway);
    expect(shown("You are 2.4 km from the drop-off")).toBe(true);
    await tap(deliver.save);
    expect(shown(deliver.needReason)).toBe(true);
    expect(pods(phone)).toEqual([]);
    await choose("Met them elsewhere");
    await tap(deliver.save);
    expect(shown(saved.saved)).toBe(true);
    expect(pods(phone)[0]?.payload).toMatchObject({
      locationReason: "met_elsewhere",
      place: north(2400),
    });
  });

  test("another reason needs words", async () => {
    const { phone, tap, choose, type } = await open({}, farAway);
    await choose("Other");
    await tap(deliver.save);
    expect(shown(deliver.needNote)).toBe(true);
    await type(`${deliver.notesHelp}. ${deliver.needNote}`, "The gate was shut");
    await tap(deliver.save);
    expect(pods(phone)[0]?.payload).toMatchObject({ notes: "The gate was shut" });
  });

  test("the driver can go there, and finds what they wrote", async () => {
    const { phone, tap, type } = await open({}, { at: "", place: north(2400) });
    await tap("Record delivery");
    await type(deliver.name, "Almaz");
    await tap(deliver.go);
    expect(title()).not.toBe(deliver.title);
    expect(draft(phone)?.form.recipientName).toBe("Almaz");
    expect(shown(deliver.started)).toBe(true);

    await tap("Record delivery");
    expect(screen.getByLabelText(deliver.name).props.value).toBe("Almaz");
    expect(shown(deliver.isBack)).toBe(true);
  });

  test("arrived there since, the reason is left out", async () => {
    const { phone, tap, choose } = await open({}, farAway);
    await choose("Met them elsewhere");
    phone.place = north(40);
    await tap(deliver.save);
    expect(pods(phone)[0]?.payload).toMatchObject({ locationReason: "" });
  });

  test("driven there with the form open, no reason is asked for", async () => {
    const { phone, tap } = await open({}, farAway);
    phone.place = north(40);
    await tap(deliver.save);
    expect(shown(saved.saved)).toBe(true);
    expect(pods(phone)[0]?.payload).toMatchObject({ place: north(40) });
  });

  test("back from the maps, it looks again", async () => {
    const listeners: ((state: AppStateStatus) => void)[] = [];
    jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
      listeners.push(listener);
      return { remove: () => undefined };
    });
    const { phone, settle } = await open({}, farAway);
    phone.place = north(40);
    await settle(() => listeners.forEach((tell) => tell("active")));
    expect(shown("You are at the drop-off, 40 m")).toBe(true);
  });

  test("moved off since, it asks before it saves", async () => {
    const { phone, tap } = await open({}, { before: signed });
    phone.place = north(900);
    await tap(deliver.save);
    expect(pods(phone)).toEqual([]);
    expect(shown("You are 900 m from the drop-off")).toBe(true);
    expect(shown(deliver.needReason)).toBe(true);
  });
});

describe("without a place", () => {
  test("it is said, and the delivery is saved all the same", async () => {
    const { phone, tap } = await open({}, { place: null, before: signed });
    expect(shown(deliver.unknown)).toBe(true);
    await tap(deliver.save);
    expect(pods(phone)[0]?.payload).toMatchObject({ place: null, locationReason: "" });
  });

  test("a driver who doesn't share theirs isn't looked for", async () => {
    const before = (driver: Driver) => {
      driver.startDraft();
      chooseSetting(driver.db, "driver-1", "shareLocation", false, driver.now());
    };
    const { phone, tap } = await open({}, { before });
    expect(shown(deliver.paused)).toBe(true);
    await tap(deliver.save);
    expect(pods(phone)[0]?.payload).toMatchObject({ place: null });
    expect(phone.looked).toEqual([]);
  });

  test("a load with no pin has nothing to compare", async () => {
    const { tap } = await open({ destination_lat: null }, { before: signed });
    expect(shown(/drop-off/)).toBe(false);
    await tap(deliver.save);
    expect(shown(saved.saved)).toBe(true);
  });
});

describe("the draft", () => {
  test("is kept as it is typed, and at once when Kiflet leaves the screen", async () => {
    let leave = (_: AppStateStatus) => {};
    jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
      const before = leave;
      leave = (state) => {
        before(state);
        listener(state);
      };
      return { remove: () => undefined };
    });
    const { phone, type, settle } = await open();
    await type(deliver.name, "Alm");
    expect(draft(phone)).toBeNull();
    await settle(() => undefined, 400);
    expect(draft(phone)?.form.recipientName).toBe("Alm");
    await type(deliver.name, "Almaz");
    leave("background");
    expect(draft(phone)?.form.recipientName).toBe("Almaz");
  });

  test("is cancelled only when the driver is sure", async () => {
    const { phone, tap, settle, type } = await open({}, { before: signed });
    await type(deliver.name, "Someone else");
    await tap(deliver.cancel);
    expect(shown(deliver.dropTitle)).toBe(true);
    await tap(deliver.keep);
    expect(screen.getByLabelText(deliver.name).props.value).toBe("Someone else");

    await tap(deliver.cancel);
    await tap(deliver.drop);
    await settle(() => undefined, 2000);
    expect(draft(phone)).toBeNull();
    expect(phone.deleted.sort()).toEqual([
      "file:///photo-load-1",
      "file:///signature-load-1",
    ]);
    expect(title()).not.toBe(deliver.title);
  });

  test("with nothing in it, there is nothing to ask", async () => {
    const { phone, tap } = await open({}, { at: "" });
    await tap("Record delivery");
    await tap(deliver.cancel);
    expect(title()).not.toBe(deliver.title);
    expect(draft(phone)).toBeNull();
  });

  test("of a load taken away can still be saved, from Home", async () => {
    const { phone, tap, settle } = await open({}, { before: signed });
    phone.server.next({ removed: [{ id: "load-1", reason: "reassigned" }] });
    await settle(() => phone.sync.run("asked"));
    expect(shown(deliver.taken)).toBe(true);

    await settle(() => router.dismissTo("/"));
    expect(shown(home.unfinished)).toBe(true);
    expect(shown(home.taken)).toBe(true);
    await tap(/Adama/);
    expect(title()).toBe(deliver.title);
    await tap(deliver.save);
    expect(shown(saved.saved)).toBe(true);
    expect(pods(phone)).toHaveLength(1);
  });

  test("ends its screen when it is gone from a load taken away", async () => {
    const { phone, settle } = await open({}, { before: signed });
    phone.server.next({ removed: [{ id: "load-1", reason: "reassigned" }] });
    await settle(() => phone.sync.run("asked"));
    await settle(() => dropDraft(phone, "load-1"));
    expect(title()).not.toBe(deliver.title);
  });
});

test("a load that can't be delivered shows itself instead", async () => {
  await open({ status: "assigned" });
  expect(title()).not.toBe(deliver.title);
  expect(shown(deliver.who)).toBe(false);
});

describe("the camera", () => {
  const atCamera = { at: "/photo" };

  test("takes a photo, again if it isn't good", async () => {
    const { phone, tap } = await open({}, atCamera);
    expect(screen.getByTestId("camera").props).toMatchObject({
      pictureSize: "2048x1536",
      flash: "auto",
    });
    await tap(photo.flash_auto);
    expect(screen.getByTestId("camera").props.flash).toBe("on");
    await tap(photo.shoot);
    expect(screen.queryByTestId("camera")).toBeNull();
    await tap(photo.retake);
    expect(phone.deleted).toEqual(["cache/one.jpg"]);
    expect(draft(phone)).toBeNull();
    mockCamera.shoot.mockResolvedValue("two.jpg");
    await tap(photo.shoot);
    await tap(photo.use);
    expect(draft(phone)?.photos.map(({ uri }) => uri)).toEqual(["drafts/load-1/two.jpg"]);
  });

  test("that fails is said, and can be tried again", async () => {
    const { phone, tap } = await open({}, atCamera);
    mockCamera.shoot.mockRejectedValueOnce(new Error("busy"));
    await tap(photo.shoot);
    expect(shown(deliver.notKept)).toBe(true);
    await tap(photo.shoot);
    await tap(photo.use);
    expect(draft(phone)?.photos).toHaveLength(1);
  });

  test("not allowed says why, and leads to where it can be", async () => {
    mockCamera.permission = { status: "denied", granted: false, canAskAgain: false };
    const { phone, tap } = await open({}, atCamera);
    expect(shown(photo.needed)).toBe(true);
    await tap(photo.settings);
    expect(phone.openSettings).toHaveBeenCalledTimes(1);
    expect(button(photo.without)).toBeTruthy();
  });

  test("not asked yet is asked at once", async () => {
    const status = "undetermined";
    mockCamera.permission = { status, granted: false, canAskAgain: true };
    await open({}, atCamera);
    expect(mockCamera.ask).toHaveBeenCalledTimes(1);
  });

  test("a photo still being kept when the driver goes back is let go", async () => {
    const { phone, tap, settle } = await open({}, { at: "" });
    await tap("Record delivery");
    await tap(deliver.take);
    let found = (_: null) => {};
    jest
      .spyOn(phone, "findPlace")
      .mockReturnValueOnce(new Promise((resolve) => (found = resolve)));
    await tap(photo.shoot);
    await tap(photo.use);
    await settle(() => router.back());
    expect(title()).toBe(deliver.title);
    await settle(() => found(null));
    // Not back once more, and no draft of a delivery nobody began.
    expect(title()).toBe(deliver.title);
    expect(draft(phone)).toBeNull();
    expect(phone.deleted).toEqual(["drafts/load-1/one.jpg"]);
  });

  test("going back while the phone looks for its place saves nothing", async () => {
    const { phone, tap, settle } = await open({}, { at: "", before: signed });
    await tap("Record delivery");
    let found = (_: null) => {};
    jest
      .spyOn(phone, "findPlace")
      .mockReturnValueOnce(new Promise((resolve) => (found = resolve)));
    await tap(deliver.save);
    expect(shown(deliver.finding)).toBe(true);
    await settle(() => router.back());
    await settle(() => found(null));
    expect(pods(phone)).toEqual([]);
    expect(draft(phone)).not.toBeNull();
  });

  describe("with three photos", () => {
    const before = (driver: Driver) => {
      for (const n of [1, 2, 3]) {
        const row = { id: `p${n}`, uri: `p${n}.jpg`, bytes: 1, md5: `${n}` };
        driver.db
          .insert(files)
          .values({
            ...row,
            driverId: "driver-1",
            owner: "draft:load-1",
            kind: "photo",
            takenAt: new Date(n),
          })
          .run();
      }
      saveDraft(driver, "load-1", {});
    };

    test("there is no room for another until one is removed", async () => {
      const { phone, tap } = await open({}, { before });
      expect(shown("3 of 3")).toBe(true);
      expect(button(deliver.another)).toBeNull();
      await tap("Remove photo 2");
      expect(phone.deleted).toEqual(["p2.jpg"]);
      expect(shown("2 of 3")).toBe(true);
      expect(button(deliver.another)).toBeTruthy();
    });

    test("a link to the camera leads to the form", async () => {
      await open({}, { ...atCamera, before });
      expect(screen.queryByTestId("camera")).toBeNull();
      expect(title()).toBe(deliver.title);
    });
  });
});

describe("the signature", () => {
  const atPad = { at: "/signature" };
  const paths = () =>
    screen
      .getByTestId("pad")
      .queryAll((node) => typeof node.props.d === "string" && node.type === "RNSVGPath")
      .map((node) => node.props.d as string);

  test("needs more than a dot", async () => {
    const { phone, tap } = await open({}, atPad);
    await draw([[20, 20]]);
    await tap(sign.done);
    expect(shown(sign.more)).toBe(true);
    expect(draft(phone)?.signature).toBeNull();
  });

  test("is kept from its first stroke, and cleared", async () => {
    const { phone, tap } = await open({}, atPad);
    await draw([
      [20, 20],
      [120, 80],
    ]);
    expect(draft(phone)?.form.strokes).toHaveLength(1);
    expect(paths()).toEqual(["M20 20 L120 80"]);
    await tap(sign.clear);
    expect(draft(phone)?.form.strokes).toEqual([]);
    expect(paths()).toEqual([]);
  });

  test("signed again replaces the one before", async () => {
    const { phone, tap } = await open({}, { ...atPad, before: signed });
    await draw([
      [20, 20],
      [120, 80],
    ]);
    await tap(sign.done);
    expect(phone.deleted).toEqual(["file:///signature-load-1"]);
    expect(draft(phone)?.signature?.uri).toBe("drafts/load-1/signed.png");
  });

  test("is dark on white, by night too", async () => {
    await open({}, atPad);
    const { parent } = screen.getByTestId("pad");
    expect(StyleSheet.flatten(parent!.props.style).backgroundColor).toBe("#ffffff");
  });
});

test("is said in Amharic", async () => {
  await open({}, { language: "am" });
  const { am } = resources;
  expect(title()).toBe(am.translation.deliver.title);
  expect(shown(/120 ሜ/)).toBe(true);
});
