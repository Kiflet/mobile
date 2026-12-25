import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { I18nextProvider } from "react-i18next";

import { startI18n } from "@/i18n";
import { PhoneProvider, type AppPhone } from "@/state/phone";
import { runSync } from "@/sync/engine";
import { createScheduler } from "@/sync/scheduler";

import { Phone } from "../../test/phone";
import { aLoad } from "../../test/server";
import { Debug } from "./Debug";

/** The debug screen on a phone in memory. */
async function open() {
  const inMemory = new Phone();
  const listeners = new Set<() => void>();
  const scheduler = createScheduler(
    (why) => runSync(inMemory, why).then(() => null),
    (error) => {
      throw error;
    },
  );
  const phone: AppPhone = Object.assign(inMemory, {
    onChange(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    // The test sends when it says so.
    sync: { run: scheduler.run, request: () => undefined },
  });
  await render(
    <I18nextProvider i18n={startI18n("en")}>
      <PhoneProvider phone={phone}>
        <Debug />
      </PhoneProvider>
    </I18nextProvider>,
  );
  const tap = (name: string) =>
    act(async () => {
      fireEvent.press(screen.getByRole("button", { name }));
      await new Promise((resolve) => setTimeout(resolve, 50));
      for (const listener of listeners) listener();
    });
  return { phone: inMemory, tap };
}

test("sign in, see the loads, move one without a signal, and send it", async () => {
  const { phone, tap } = await open();
  phone.server.next({ shipments: [aLoad()] });
  await fireEvent.changeText(screen.getByLabelText("Phone"), "0912345601");
  await fireEvent.changeText(screen.getByLabelText("PIN"), "2580");
  await tap("Sign in");
  expect(screen.getByText("Abebe, Awash Freight")).toBeTruthy();
  expect(screen.getByText("7K3M")).toBeTruthy();

  await tap("start"); // the fake's config has no words for it
  expect(screen.getByText("in_transit, waiting to send")).toBeTruthy();
  phone.wait(5000);
  phone.server.noSignal();
  await tap("Send now");
  expect(screen.getByTestId("state")).toHaveTextContent(/1 waiting.*no_answer/);

  await tap("Send now");
  expect(screen.getByTestId("state")).toHaveTextContent(/^0 waiting/);
  await tap("Sign out");
  expect(screen.getByRole("button", { name: "Sign in" })).toBeTruthy();
  expect(screen.queryByText("7K3M")).toBeNull();
});

test("a wrong PIN says what the server said", async () => {
  const { phone, tap } = await open();
  phone.server.refuse("/driver/login", 401, "unauthorized");
  await tap("Sign in");
  expect(screen.getByRole("alert")).toHaveTextContent("401 unauthorized: unauthorized");
});
