import { StyleSheet, View } from "react-native";

import { size, useTheme } from "./theme";

const dashes = Array.from({ length: 24 }, (_, i) => i);
const boards = [0, 1, 2, 3];

// The road, with this driver's truck on it, `at` percent of the way. A
// picture: what it says is always beside it in words.
export function Road({ at }: { at: number }) {
  const colors = useTheme();
  const painted = { backgroundColor: colors.truck };
  return (
    <View
      style={[styles.road, { backgroundColor: colors.road }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.line}>
        {dashes.map((i) => (
          <View key={i} style={[styles.dash, { backgroundColor: colors.line }]} />
        ))}
      </View>
      <View testID="truck" style={[styles.truck, { left: `${at}%` }]}>
        <View style={[styles.trailer, painted]}>
          {boards.map((i) => (
            <View key={i} style={[styles.board, { backgroundColor: colors.road }]} />
          ))}
        </View>
        <View style={[styles.cab, painted]}>
          <View style={[styles.windscreen, { backgroundColor: colors.road }]} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  road: {
    height: 64,
    borderRadius: size.corner / 2,
    justifyContent: "center",
    overflow: "hidden",
  },
  // More dashes than any phone is wide; the road's edge cuts them.
  line: { flexDirection: "row", gap: 18, position: "absolute", left: 0 },
  dash: { width: 18, height: 2 },
  truck: { position: "absolute", bottom: 7, flexDirection: "row", gap: 2 },
  trailer: {
    width: 42,
    height: 17,
    borderRadius: 2,
    flexDirection: "row",
    justifyContent: "space-evenly",
  },
  board: { width: 1, opacity: 0.28 },
  cab: {
    width: 15,
    height: 15,
    marginTop: 1,
    borderRadius: 2,
    borderTopRightRadius: 6,
    borderBottomRightRadius: 6,
    alignItems: "flex-end",
    justifyContent: "center",
    paddingRight: 4,
  },
  windscreen: { width: 3, height: 9 },
});
