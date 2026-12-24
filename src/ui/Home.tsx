import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppText } from "./AppText";
import { Bar } from "./Bar";
import { Road } from "./Road";
import { size, useTheme } from "./theme";

// Home with no loads (docs/design.md, section 4): an open road. The loads, and
// the button that calls the office, come with the sync (M2, M3).
export function Home() {
  const colors = useTheme();
  const { t } = useTranslation();
  return (
    <View style={[styles.screen, { backgroundColor: colors.ground }]}>
      <Bar />
      <SafeAreaView edges={["bottom", "left", "right"]} style={styles.screen}>
        <ScrollView contentContainerStyle={styles.empty}>
          <Road at={12} />
          <View style={styles.words}>
            <AppText variant="title" accessibilityRole="header">
              {t("home.empty")}
            </AppText>
            <AppText color="mute">{t("home.emptyHelp")}</AppText>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  empty: { padding: size.padding, paddingTop: 28, gap: 24 },
  words: { gap: size.gap },
});
