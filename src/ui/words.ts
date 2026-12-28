import type { useTranslation } from "react-i18next";

import type { Message } from "@/data/messages";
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

/** When a load is due, in words, and whether that is past. */
export function dueWords(t: T, eta: Date | null, now: Date) {
  if (!eta) return { words: null, late: false };
  const late = eta < now;
  const when = whenWords(t, eta, now);
  return { words: t(late ? "home.wasDue" : "home.due", { when }), late };
}

/** "340 KB", "1.2 MB". */
export function sizeWords(t: T, bytes: number): string {
  const mb = bytes / 1_000_000;
  if (mb < 1) return t("storage.kb", { n: String(Math.round(bytes / 1000)) });
  return t("storage.mb", { n: mb < 10 ? mb.toFixed(1) : String(Math.round(mb)) });
}

/** "120 m", "2.4 km", "38 km". */
export function distanceWords(t: T, metres: number): string {
  if (metres < 995) return t("distance.m", { n: String(Math.round(metres / 10) * 10) });
  const km = metres / 1000;
  return t("distance.km", { n: km < 10 ? km.toFixed(1) : String(Math.round(km)) });
}

/** What the office wrote. What it did to a load is said in our words. */
export function messageWords(t: T, message: Pick<Message, "kind" | "note" | "body">) {
  const { kind, note, body } = message;
  if (kind !== "cancelled" && kind !== "reopened") return body;
  return [t(`home.${kind}`), note].filter(Boolean).join(" ");
}

/** The server's words for its codes, in the driver's language. */
export const labels =
  (config: Config, language: string) =>
  (kind: LabelKind, code: string, otherwise?: string | null) =>
    labelOf(config, language, kind, code, otherwise);

export type Labels = ReturnType<typeof labels>;
