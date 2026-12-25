import ChevronsUp from "lucide-react-native/icons/chevrons-up";
import { StyleSheet, View } from "react-native";

import { AppText } from "./AppText";
import { Icon } from "./Icon";
import { size } from "./theme";
import type { Labels } from "./words";

/** Marks a load that goes before the others; most don't. */
export function Priority({ code, label }: { code: string; label: Labels }) {
  if (code === "normal") return null;
  return (
    <View style={styles.mark}>
      <Icon of={ChevronsUp} size={18} />
      <AppText variant="secondary" style={styles.words}>
        {label("priority", code)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { flexDirection: "row", alignItems: "center", gap: size.grid, flexShrink: 1 },
  words: { fontWeight: "600", flexShrink: 1 },
});
