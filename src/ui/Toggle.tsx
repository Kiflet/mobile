import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "./AppText";
import { size, useTheme } from "./theme";

type Props = {
  label: string;
  help: string;
  on: boolean;
  onChange(on: boolean): void;
};

/** Something that is on or off. The whole row changes it. */
export function Toggle({ label, help, on, onChange }: Props) {
  const colors = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={help}
      accessibilityState={{ checked: on }}
      onPress={() => onChange(!on)}
      style={styles.row}
    >
      <View style={styles.words}>
        <AppText style={styles.label}>{label}</AppText>
        <AppText variant="secondary" color="mute">
          {help}
        </AppText>
      </View>
      {/* Where the knob is says it too, not the colour alone. */}
      <View
        style={[
          styles.track,
          { borderColor: colors[on ? "green" : "edge"] },
          on && [styles.on, { backgroundColor: colors.green }],
        ]}
      >
        <View
          style={[styles.knob, { backgroundColor: colors[on ? "on-green" : "edge"] }]}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: size.row,
    flexDirection: "row",
    alignItems: "center",
    gap: size.padding,
    padding: size.padding,
  },
  words: { flex: 1 },
  label: { fontWeight: "600" },
  track: {
    width: 56,
    height: 32,
    padding: 4,
    borderWidth: 2,
    borderRadius: 16,
    justifyContent: "center",
  },
  on: { alignItems: "flex-end" },
  knob: { width: 20, height: 20, borderRadius: 10 },
});
