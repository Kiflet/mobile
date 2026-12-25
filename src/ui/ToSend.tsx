import Clock from "lucide-react-native/icons/clock";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import { AppText } from "./AppText";
import { Icon } from "./Icon";
import { size } from "./theme";

/** The driver did it, and the office doesn't know yet. */
export function ToSend() {
  const { t } = useTranslation();
  return (
    <View style={styles.mark}>
      <Icon of={Clock} size={18} color="mute" />
      <AppText variant="secondary" color="mute" style={styles.words}>
        {t("home.toSend")}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { flexDirection: "row", alignItems: "center", gap: size.grid, flexShrink: 1 },
  words: { flexShrink: 1 },
});
