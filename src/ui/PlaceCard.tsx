import LocateFixed from "lucide-react-native/icons/locate-fixed";
import LocateOff from "lucide-react-native/icons/locate-off";
import MapPin from "lucide-react-native/icons/map-pin";
import Navigation from "lucide-react-native/icons/navigation";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import type { PlaceCheck } from "@/domain/delivery";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Card } from "./Card";
import { Icon } from "./Icon";
import { Reasons } from "./Reasons";
import { size } from "./theme";
import { distanceWords, type Labels } from "./words";

type Props = {
  /** `paused` when the driver doesn't share where they are. */
  check: PlaceCheck | { is: "looking" | "paused" };
  reasons: readonly { code: string; label: string }[];
  chosen: string;
  onChoose(code: string): void;
  label: Labels;
  /** Leaves for the drop-off; what was written stays. */
  onGo(): void;
  problem?: string;
};

/** Whether the driver is at the drop-off, and why not (FR-022). */
export function PlaceCard({ check, onGo, problem, ...why }: Props) {
  const { t } = useTranslation();
  if (check.is === "unpinned") return null;
  if (check.is === "far") {
    const far = distanceWords(t, check.metres);
    return (
      <Card background="late" accessibilityLiveRegion="polite">
        <AppText variant="title" color="on-late" accessibilityRole="header">
          {t("deliver.far", { far })}
        </AppText>
        <Button icon={Navigation} label={t("deliver.go")} onPress={onGo} />
        <AppText color="on-late" style={styles.bold}>
          {t("deliver.why")}
        </AppText>
        {problem && (
          <AppText color="on-late" accessibilityRole="alert">
            {problem}
          </AppText>
        )}
        <Reasons {...why} />
      </Card>
    );
  }
  if (check.is === "unknown" || check.is === "paused") {
    return (
      <Card background="late-soft" accessibilityLiveRegion="polite">
        <View style={styles.row}>
          <Icon of={LocateOff} size={24} />
          <AppText style={styles.words}>{t(`deliver.${check.is}`)}</AppText>
        </View>
      </Card>
    );
  }
  const isNear = check.is === "near";
  return (
    <View accessible accessibilityLiveRegion="polite" style={styles.row}>
      <Icon
        of={isNear ? MapPin : LocateFixed}
        size={24}
        color={isNear ? "green" : "mute"}
      />
      <AppText
        color={isNear ? "green" : "mute"}
        style={[styles.words, isNear && styles.bold]}
      >
        {isNear
          ? t("deliver.near", { far: distanceWords(t, check.metres) })
          : t("deliver.looking")}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: size.gap + 2 },
  words: { flex: 1 },
  bold: { fontWeight: "600" },
});
