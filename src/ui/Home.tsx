import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppText } from "./AppText";
import { size, useTheme } from "./theme";

// Home with no loads (docs/design.md, section 4). The loads, the sending
// pill and the menu come with the database and the sync (M2, M3).
export function Home() {
  const colors = useTheme();
  const { t } = useTranslation();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]}>
      <View style={styles.empty}>
        <AppText variant="heading" accessibilityRole="header" style={styles.centred}>
          {t("home.empty")}
        </AppText>
        <AppText color="muted" style={styles.centred}>
          {t("home.emptyHelp")}
        </AppText>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: size.padding },
  empty: { flex: 1, justifyContent: "center", gap: size.gap },
  centred: { textAlign: "center" },
});
