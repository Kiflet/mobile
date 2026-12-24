import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppText } from "./AppText";
import { size, useTheme } from "./theme";

// The green bar at the top of Home, under the phone's own status bar. The
// sending pill, the GPS sign, the driver and their plate join it with M3.
export function Bar() {
  const colors = useTheme();
  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{ backgroundColor: colors.bar }}
    >
      <View style={styles.bar}>
        <View
          style={[
            styles.mark,
            { borderColor: colors.plate, backgroundColor: colors.white },
          ]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <AppText
            maxFontSizeMultiplier={1}
            style={[styles.letter, { color: colors["plate-deep"] }]}
          >
            ቅ
          </AppText>
        </View>
        <AppText variant="heading" color="white">
          Kiflet
        </AppText>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: size.gap + size.grid,
    paddingHorizontal: size.padding,
    paddingVertical: size.gap,
  },
  // A small plate, green line and all, on white.
  mark: {
    width: 38,
    height: 38,
    borderRadius: 8,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  letter: { fontSize: 20, lineHeight: 28, fontWeight: "700" },
});
