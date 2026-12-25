import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppText } from "./AppText";
import { Plate } from "./Plate";
import { size, useTheme } from "./theme";

type Props = { name: string; vehicle: string; children: ReactNode };

// The green bar at the top of Home, under the phone's own icons: how things
// stand, and whose app and truck this is. The GPS sign (M4) and the menu join
// the sending pill in it.
export function HomeBar({ name, vehicle, children }: Props) {
  const colors = useTheme();
  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{ backgroundColor: colors.bar }}
    >
      <View style={styles.bar}>
        <View style={styles.row}>{children}</View>
        <View style={[styles.row, styles.driver]}>
          <AppText variant="heading" color="white" style={styles.name}>
            {name}
          </AppText>
          {vehicle !== "" && <Plate number={vehicle} />}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bar: { gap: size.gap + size.grid, padding: 14, paddingBottom: size.padding },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: size.gap },
  driver: { gap: size.gap + size.grid },
  name: { fontSize: 26, lineHeight: 34, flexGrow: 1, flexShrink: 1 },
});
