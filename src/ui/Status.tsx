import type { LucideIcon } from "lucide-react-native";
import Check from "lucide-react-native/icons/check";
import CircleDashed from "lucide-react-native/icons/circle-dashed";
import Clock from "lucide-react-native/icons/clock";
import MapPin from "lucide-react-native/icons/map-pin";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import Truck from "lucide-react-native/icons/truck";
import UserRoundCheck from "lucide-react-native/icons/user-round-check";
import X from "lucide-react-native/icons/x";
import { StyleSheet, View } from "react-native";

import { AppText } from "./AppText";
import { Icon } from "./Icon";
import { size, statusLooks, useTheme } from "./theme";

const icons: Readonly<Record<string, LucideIcon>> = {
  pending: CircleDashed,
  assigned: UserRoundCheck,
  in_transit: Truck,
  delayed: Clock,
  issue: TriangleAlert,
  arrived: MapPin,
  delivered: Check,
  cancelled: X,
};

// A load's status: its icon, its words and its shape, never its colour alone.
export function Status({ code, label }: { code: string; label: string }) {
  const colors = useTheme();
  const look = statusLooks[code] ?? { text: "ink", border: "edge" };
  const icon = icons[code];
  return (
    <View
      style={[
        styles.chip,
        { borderColor: colors[look.border ?? look.background ?? "edge"] },
        look.background && { backgroundColor: colors[look.background] },
        look.dashed && styles.dashed,
      ]}
    >
      {icon && <Icon of={icon} size={18} color={look.text} />}
      <AppText
        variant="secondary"
        color={look.text}
        style={[styles.words, look.struck && styles.struck]}
      >
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: size.grid + 2,
    flexShrink: 1,
    paddingHorizontal: size.gap + 2,
    paddingVertical: size.grid,
    borderWidth: 1.5,
    borderRadius: 6,
  },
  dashed: { borderStyle: "dashed" },
  words: { fontWeight: "600", flexShrink: 1 },
  struck: { textDecorationLine: "line-through" },
});
