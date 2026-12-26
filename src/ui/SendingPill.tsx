import type { LucideIcon } from "lucide-react-native";
import Check from "lucide-react-native/icons/check";
import Clock from "lucide-react-native/icons/clock";
import Pause from "lucide-react-native/icons/pause";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import WifiOff from "lucide-react-native/icons/wifi-off";
import { useTranslation } from "react-i18next";

import type { Sending } from "@/domain/home";

import { BarPill } from "./BarPill";

const icons: Record<Sending, LucideIcon> = {
  sent: Check,
  sending: RefreshCw,
  waiting: Clock,
  noSignal: WifiOff,
  weak: Clock,
  server: Clock,
  paused: Pause,
};

// Whether the office has what the driver did (docs/design.md, section 8). The
// number is of the driver's own doings, never of GPS positions. A tap says what
// waits, and why.
type Props = { sending: Sending; waiting: number; onPress(): void };

export function SendingPill({ sending, waiting, onPress }: Props) {
  const { t } = useTranslation();
  const count = waiting > 0 && t("sending.waiting", { n: String(waiting) });
  // "Sending…" and "3 waiting" say it all; the others say why it waits.
  const words =
    sending === "waiting"
      ? count
      : [sending !== "sending" && count, t(`sending.${sending}`)]
          .filter(Boolean)
          .join(" · ");
  return <BarPill icon={icons[sending]} words={words || ""} {...{ onPress }} />;
}
