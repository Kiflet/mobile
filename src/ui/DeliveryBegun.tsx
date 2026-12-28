import PenLine from "lucide-react-native/icons/pen-line";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import { AppText } from "./AppText";
import { Icon } from "./Icon";
import { size } from "./theme";

/** The driver began to record its delivery, and it isn't saved. */
export function DeliveryBegun() {
  const { t } = useTranslation();
  return (
    <View style={styles.mark}>
      <Icon of={PenLine} size={18} />
      <AppText style={styles.words}>{t("deliver.started")}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { flexDirection: "row", alignItems: "center", gap: size.grid + 2 },
  words: { fontWeight: "600" },
});
