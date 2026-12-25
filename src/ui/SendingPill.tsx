import type { LucideIcon } from "lucide-react-native";
import Check from "lucide-react-native/icons/check";
import Clock from "lucide-react-native/icons/clock";
import Download from "lucide-react-native/icons/download";
import Pause from "lucide-react-native/icons/pause";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import WifiOff from "lucide-react-native/icons/wifi-off";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet } from "react-native";

import type { Sending } from "@/domain/home";

import { AppText } from "./AppText";
import { Icon } from "./Icon";
import { size } from "./theme";

const icons: Record<Sending, LucideIcon> = {
  sent: Check,
  sending: RefreshCw,
  waiting: Clock,
  noSignal: WifiOff,
  weak: Clock,
  server: Clock,
  paused: Pause,
  update: Download,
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
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLiveRegion="polite"
      onPress={onPress}
      style={styles.pill}
    >
      <Icon of={icons[sending]} color="white" size={18} />
      <AppText variant="secondary" color="white" style={styles.words}>
        {words}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: size.target,
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: size.gap,
    paddingHorizontal: 14,
    paddingVertical: size.grid,
    borderRadius: size.target / 2,
    // White at 15% on the bar.
    backgroundColor: "#ffffff26",
  },
  words: { fontWeight: "600", flexShrink: 1 },
});
