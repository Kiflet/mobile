import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import { changeSetting } from "@/actions/settings";
import type { Work } from "@/actions/work";
import { configOf } from "@/data/config";
import { useActivity, useLive, usePhone } from "@/state/phone";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { ForDriver } from "./ForDriver";
import { Page } from "./Page";
import { size } from "./theme";

// Whether the trip is being recorded, why not, and the button that helps
// (docs/design.md, section 8).
export const Recording = () => <ForDriver show={RecordingOf} />;

function RecordingOf({ work }: { work: Work }) {
  const { t } = useTranslation();
  const { turnOnLocation } = usePhone();
  const { recording } = useActivity();
  const { gps } = useLive(configOf);
  const minutes = (seconds: number) => String(Math.round(seconds / 60));
  const now = recording ?? "none";
  const help = t(`gps.${now}Help`, {
    minutes: minutes(now === "parked" ? gps.parked_after_s : gps.saving_interval_s),
    low: String(Math.round(gps.saving_below_battery * 100)),
  });
  const isBlocked = now === "denied" || now === "imprecise" || now === "off";

  return (
    <Page
      title={t("gps.title")}
      foot={
        now === "paused" ? (
          <Button
            look="main"
            label={t("gps.shareAgain")}
            onPress={() => changeSetting(work, "shareLocation", true)}
          />
        ) : isBlocked || now === "stopped" ? (
          <Button
            look="main"
            label={t(isBlocked ? "gps.turnOn" : "gps.tryAgain")}
            onPress={turnOnLocation}
          />
        ) : undefined
      }
    >
      <View accessible accessibilityLiveRegion="polite" style={styles.words}>
        <AppText variant="title">{t(`gps.${now}`)}</AppText>
        <AppText>{help}</AppText>
      </View>
      <AppText color="mute">{t("gps.onlyThen")}</AppText>
    </Page>
  );
}

const styles = StyleSheet.create({ words: { gap: size.grid } });
