import type { useTranslation } from "react-i18next";

import { labelOf, type Config, type LabelKind } from "@/domain/config";
import { clockOf, dayOf } from "@/domain/time";

type T = ReturnType<typeof useTranslation>["t"];

/** "today 16:00", "Thu 10:00", "Fri 27 Nov". `now` is the server's. */
export function whenWords(t: T, at: Date, now: Date): string {
  const day = dayOf(at, now);
  const clock = clockOf(at);
  if (day.kind === "weekday") {
    return t("time.weekday", { weekday: t(`weekday.${day.weekday}`), clock });
  }
  if (day.kind === "date") {
    return t("time.date", {
      weekday: t(`weekday.${day.weekday}`),
      date: String(day.date),
      month: t(`month.${day.month}`),
    });
  }
  return t(`time.${day.kind}`, { clock });
}

/** The server's words for its codes, in the driver's language. */
export const labels =
  (config: Config, language: string) =>
  (kind: LabelKind, code: string, otherwise?: string | null) =>
    labelOf(config, language, kind, code, otherwise);

export type Labels = ReturnType<typeof labels>;
