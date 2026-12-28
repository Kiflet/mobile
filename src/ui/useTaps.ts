import { useRouter } from "expo-router";
import { useEffect } from "react";

import { screenOf } from "@/push/push";
import { usePhone } from "@/state/phone";

/**
 * Opens what a tapped notification is about, with Home underneath. Not when
 * nobody is signed in, or the app has something to ask first: what the
 * notification told is on Home then too, for the driver it was for.
 */
export function useTaps(isHome: boolean): void {
  const { onTapped } = usePhone();
  const router = useRouter();
  useEffect(
    () =>
      onTapped((push) => {
        if (!isHome || !push) return;
        router.dismissTo("/");
        const screen = screenOf(push);
        if (screen) router.navigate(screen);
      }),
    [onTapped, isHome, router],
  );
}
