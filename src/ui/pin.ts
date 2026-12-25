import type { useTranslation } from "react-i18next";

type T = ReturnType<typeof useTranslation>["t"];

export const PIN_MOST = 6;
const PIN = /^\d{4,6}$/;

/** What is wrong with a new PIN typed twice, before the server is asked. */
export function checkNewPin(t: T, pin: string, again: string) {
  if (!PIN.test(pin)) return { pin: t("pin.short") };
  if (pin !== again) return { again: t("pin.differ") };
  return {};
}
