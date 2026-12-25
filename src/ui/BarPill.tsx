import type { LucideIcon } from "lucide-react-native";
import { Pressable, StyleSheet } from "react-native";

import { AppText } from "./AppText";
import { Icon } from "./Icon";
import { size } from "./theme";

type Props = { icon: LucideIcon; words: string; onPress(): void };

/** How something stands, on the green bar. A tap says more. */
export function BarPill({ icon, words, onPress }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLiveRegion="polite"
      onPress={onPress}
      style={styles.pill}
    >
      <Icon of={icon} color="white" size={18} />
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
