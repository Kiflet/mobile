import Menu from "lucide-react-native/icons/menu";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppText } from "./AppText";
import { Icon } from "./Icon";
import { Plate } from "./Plate";
import { size, useTheme } from "./theme";

type Props = {
  name: string;
  vehicle: string;
  onMenu(): void;
  children: ReactNode;
};

// The green bar at the top of Home, under the phone's own icons: how things
// stand, the menu, and whose app and truck this is. The GPS sign (M4) joins the
// sending pill in it.
export function HomeBar({ name, vehicle, onMenu, children }: Props) {
  const colors = useTheme();
  const { t } = useTranslation();
  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{ backgroundColor: colors.bar }}
    >
      <View style={styles.bar}>
        <View style={styles.top}>
          <View style={[styles.row, styles.signs]}>{children}</View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("menu.title")}
            onPress={onMenu}
            style={styles.menu}
          >
            <Icon of={Menu} size={28} color="white" />
          </Pressable>
        </View>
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
  top: { flexDirection: "row", alignItems: "center", gap: size.gap },
  signs: { flex: 1 },
  menu: {
    width: size.target,
    height: size.target,
    alignItems: "center",
    justifyContent: "center",
  },
  driver: { gap: size.gap + size.grid },
  name: { fontSize: 26, lineHeight: 34, flexGrow: 1, flexShrink: 1 },
});
