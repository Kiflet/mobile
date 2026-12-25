import { act, render, screen } from "@testing-library/react-native";
import { AppState } from "react-native";

import { chooseLanguage } from "@/session/language";
import { resources } from "@/i18n";

import { Phone } from "../../test/phone";
import { forScreens } from "../../test/screens";
import { Start } from "./Start";

// The screens themselves need the router (Screens.test.tsx).
jest.mock("./Screens", () => {
  const { Text } = jest.requireActual("react-native");
  return { Screens: () => <Text>the app</Text> };
});
const { en, am } = { en: resources.en.translation, am: resources.am.translation };

/** Starts the app on a phone that is full until `room` is set. */
async function start({ room }: { room: boolean }) {
  const { phone, tap } = forScreens(new Phone());
  chooseLanguage(phone.db, "en");
  let comeBack = () => undefined as void;
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
    comeBack = () => listener("active");
    return { remove: () => undefined } as never;
  });
  const now = { room, comeBack: () => act(async () => comeBack()) };
  const startSync = jest.fn(() => () => undefined);
  const freeSpace = jest.fn();
  const open = () => (now.room ? { phone, startSync } : null);
  await render(<Start open={open} freeSpace={freeSpace} />);
  return { now, tap, startSync, freeSpace };
}
afterEach(() => jest.restoreAllMocks());

test("opens the app, and starts its sync once", async () => {
  const { startSync } = await start({ room: true });
  expect(screen.getByText("the app")).toBeTruthy();
  expect(startSync).toHaveBeenCalledTimes(1);
});

test("a phone too full to open: says so in both languages, and where to go", async () => {
  const { now, tap, startSync, freeSpace } = await start({ room: false });
  for (const { title, help } of [en.phoneFull, am.phoneFull]) {
    expect(screen.getByRole("header", { name: title })).toBeTruthy();
    expect(screen.getByText(help)).toBeTruthy();
  }
  await tap(/Free space/);
  expect(freeSpace).toHaveBeenCalledTimes(1);
  await tap(/Try again/);
  expect(screen.queryByText("the app")).toBeNull();
  expect(startSync).not.toHaveBeenCalled();

  now.room = true;
  await tap(/Try again/);
  expect(screen.getByText("the app")).toBeTruthy();
  expect(startSync).toHaveBeenCalledTimes(1);
});

test("goes on by itself when the driver comes back with room", async () => {
  const { now } = await start({ room: false });
  await now.comeBack();
  expect(screen.queryByText("the app")).toBeNull();
  now.room = true;
  await now.comeBack();
  expect(screen.getByText("the app")).toBeTruthy();
});
