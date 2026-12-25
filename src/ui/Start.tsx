import { useEffect, useState } from "react";
import { AppState } from "react-native";

import { PhoneProvider, type Opened } from "@/state/phone";

import { PhoneFull } from "./PhoneFull";
import { Screens } from "./Screens";

type Props = {
  /** Opens the phone's database; null when the phone is too full for it. */
  open(): Opened | null;
  freeSpace(): void;
};

// Opens the database before any screen, and the screens once it is.
export function Start({ open, freeSpace }: Props) {
  const [opened, setOpened] = useState(open);

  useEffect(() => {
    if (opened) return opened.startSync();
    // The driver comes back from freeing some space.
    const screen = AppState.addEventListener("change", (state) => {
      if (state === "active") setOpened(open());
    });
    return () => screen.remove();
  }, [opened, open]);

  if (!opened) return <PhoneFull onRetry={() => setOpened(open())} {...{ freeSpace }} />;
  return (
    <PhoneProvider phone={opened.phone}>
      <Screens />
    </PhoneProvider>
  );
}
