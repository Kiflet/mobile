import { Children, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { size } from "./theme";

/** Buttons side by side, or one under the other when their words are long. */
export function Pair({ children }: { children: ReactNode }) {
  return (
    <View style={styles.pair}>
      {Children.map(
        children,
        (child) => child && <View style={styles.one}>{child}</View>,
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: "row", flexWrap: "wrap", gap: size.gap + 2 },
  one: { flexGrow: 1, flexBasis: 140 },
});
