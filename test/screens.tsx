import { act, fireEvent, screen } from "@testing-library/react-native";

import { pushOf, type Push } from "@/push/push";
import { createActivity, type AppPhone } from "@/state/phone";
import { runSync } from "@/sync/engine";
import { createScheduler } from "@/sync/scheduler";

import type { Phone } from "./phone";

/**
 * A phone in memory as the screens take it. It syncs only when a screen asks
 * for it at once; what else asks for a sync is noted in `phone.syncs`. Time
 * passes when the test says so (renderRouter would have it so anyway).
 */
export function forScreens<P extends Phone>(inMemory: P) {
  jest.useFakeTimers();
  const changed = new Set<() => void>();
  let tapped: ((push: Push | null) => void) | null = null;
  const activity = createActivity();
  const scheduler = createScheduler(
    (why) => runSync(inMemory, why).then(() => null),
    (error) => {
      throw error;
    },
    (syncing) => activity.setState({ syncing }),
  );
  const phone = Object.assign(inMemory, {
    onChange(listener: () => void) {
      changed.add(listener);
      return () => void changed.delete(listener);
    },
    sync: { run: scheduler.run, request: inMemory.requestSync },
    activity,
    buzzed: [] as number[],
    buzz: (times: number) => void phone.buzzed.push(times),
    dialled: [] as string[],
    dial: (number: string) => void phone.dialled.push(number),
    opened: [] as string[][],
    open: (links: string[]) => void phone.opened.push(links),
    storageKb: () => inMemory.battery.storageKb ?? 0,
    freeSpace: jest.fn(),
    turnOnLocation: jest.fn(),
    openSettings: jest.fn(),
    allowNotices: jest.fn(),
    nameNotices: jest.fn(),
    onTapped(listener: (push: Push | null) => void) {
      tapped = listener;
      return () => void (tapped = null);
    },
    findPlace: async (how: { knownS: number; waitS: number }) => {
      inMemory.looked.push(how);
      return inMemory.place;
    },
    media: {
      shrink: async (picture: unknown) => `cache/${String(picture)}`,
      keepPhoto: async (uri: string, load: string) => {
        const name = uri.replace("cache/", "");
        return { uri: `drafts/${load}/${name}`, bytes: 150_000, md5: `md5-${name}` };
      },
      keepSignature: async (png: string, load: string) => {
        return { uri: `drafts/${load}/${png}`, bytes: 9_000, md5: `md5-${png}` };
      },
    },
    updateUrls: { store: "market://kiflet", website: "https://kiflet.example" },
  }) satisfies AppPhone;

  /** Lets what was started end, and shows what it changed. */
  const settle = (start: () => unknown = () => undefined, ms = 50) =>
    act(async () => {
      start();
      await jest.advanceTimersByTimeAsync(ms);
      for (const listener of changed) listener();
    });
  const tap = (name: string | RegExp) =>
    settle(() => fireEvent.press(screen.getByRole("button", { name })));
  const choose = (name: string) =>
    settle(() => fireEvent.press(screen.getByRole("radio", { name })));
  const flip = (name: string | RegExp) =>
    settle(() => fireEvent.press(screen.getByRole("switch", { name })));
  const type = (label: string, words: string) =>
    fireEvent.changeText(screen.getByLabelText(label), words);
  /** Taps a notification with this data. */
  const tapPush = (data: unknown) => settle(() => tapped?.(pushOf(data)));
  return { phone, settle, tap, choose, flip, type, tapPush };
}
