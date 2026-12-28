import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "./AppText";
import { size, useTheme } from "./theme";
import type { Labels } from "./words";

type Props = {
  /** From the server's config. */
  reasons: readonly { code: string; label: string }[];
  chosen: string;
  onChoose(code: string): void;
  label: Labels;
};

/** Why: one of the server's reasons, under each other. */
export function Reasons({ reasons, chosen, onChoose, label }: Props) {
  return (
    <View accessibilityRole="radiogroup" style={styles.reasons}>
      {reasons.map(({ code, label: words }) => (
        <Reason
          key={code}
          label={label("reason", code, words)}
          chosen={code === chosen}
          onChoose={() => onChoose(code)}
        />
      ))}
    </View>
  );
}

type ReasonProps = { label: string; chosen: boolean; onChoose(): void };

function Reason({ label, chosen, onChoose }: ReasonProps) {
  const colors = useTheme();
  const edge = colors[chosen ? "green" : "edge"];
  const back = colors[chosen ? "green" : "surface"];
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen }}
      onPress={onChoose}
      style={[styles.reason, { borderColor: edge, backgroundColor: back }]}
    >
      {/* The dot says it too, not the colour alone. */}
      <View style={[styles.dot, { borderColor: colors[chosen ? "on-green" : "edge"] }]}>
        {chosen && (
          <View style={[styles.full, { backgroundColor: colors["on-green"] }]} />
        )}
      </View>
      <AppText color={chosen ? "on-green" : "ink"} style={styles.words}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  reasons: { gap: size.gap + 2 },
  reason: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    gap: size.gap + size.grid,
    paddingHorizontal: size.padding,
    paddingVertical: size.gap,
    borderWidth: 1.5,
    borderRadius: size.corner,
  },
  dot: {
    width: 22,
    height: 22,
    borderWidth: 2,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  full: { width: 10, height: 10, borderRadius: 5 },
  words: { fontWeight: "600", flex: 1 },
});
