import { useLocalSearchParams, useRouter } from "expo-router";
import CircleCheckBig from "lucide-react-native/icons/circle-check-big";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import type { Work } from "@/actions/work";
import { waitingFor } from "@/data/outbox";
import { useLive } from "@/state/phone";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { ForDriver } from "./ForDriver";
import { Icon } from "./Icon";
import { size, themes } from "./theme";

// A delivery was saved: seen from an arm's length, and it stays until the
// driver has seen it (docs/design.md, section 6).
export const Saved = () => <ForDriver show={SavedOf} />;

function SavedOf({ work }: { work: Work }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { id, item } = useLocalSearchParams<{ id: string; item: string }>();
  const waits = useLive((db) =>
    waitingFor(db, work.driverId, id).some(({ clientId }) => clientId === item),
  );
  const is = waits ? "saved" : "sent";
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.page}>
        <Icon of={CircleCheckBig} size={96} color="white" />
        <View accessible accessibilityLiveRegion="polite" style={styles.words}>
          <AppText variant="place" color="white" accessibilityRole="header">
            {t(`saved.${is}`)}
          </AppText>
          <AppText color="white" style={styles.help}>
            {t(`saved.${is}Help`)}
          </AppText>
        </View>
      </ScrollView>
      <View style={styles.foot}>
        <Button
          look="sign"
          label={t("saved.home")}
          onPress={() => router.dismissTo("/")}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: themes.day.plate },
  page: { padding: 26, paddingTop: 88, gap: size.padding },
  words: { gap: size.gap },
  help: { fontSize: 22, lineHeight: 32 },
  foot: { padding: 14, paddingBottom: 26 },
});
