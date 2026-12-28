import type { LucideIcon } from "lucide-react-native";
import BellOff from "lucide-react-native/icons/bell-off";
import HardDrive from "lucide-react-native/icons/hard-drive";
import MapPinOff from "lucide-react-native/icons/map-pin-off";
import Pause from "lucide-react-native/icons/pause";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import type { Warning } from "@/domain/home";
import { usePhone } from "@/state/phone";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Card } from "./Card";
import { Icon } from "./Icon";
import { CallOffice } from "./News";
import { size } from "./theme";
import { sizeWords } from "./words";

const icons: Record<Warning, LucideIcon> = {
  paused: Pause,
  full: HardDrive,
  silent: BellOff,
  denied: MapPinOff,
  imprecise: MapPinOff,
  off: MapPinOff,
  stopped: MapPinOff,
};

type Props = { warning: Warning; officePhone: string };

/**
 * What stands in the driver's way, at the top of Home for as long as it does,
 * with the one button that helps.
 */
export function Banner({ warning, officePhone }: Props) {
  const { t } = useTranslation();
  const ofTrip = warning !== "paused" && warning !== "full" && warning !== "silent";
  return (
    <Card background="late-soft" accessibilityLiveRegion="polite">
      <View style={styles.row}>
        <Icon of={icons[warning]} size={24} />
        <View style={styles.words}>
          <AppText>{t(ofTrip ? `gps.${warning}Help` : `home.${warning}`)}</AppText>
          {warning === "full" && <KifletUses />}
        </View>
      </View>
      {warning === "paused" && <CallOffice number={officePhone} />}
      {warning === "full" && <FreeSpace />}
      {warning === "silent" && <Allow />}
      {ofTrip && <TurnOn again={warning === "stopped"} />}
    </Card>
  );
}

/** So that nobody deletes Kiflet, and what waits in it, for the space. */
function KifletUses() {
  const { t } = useTranslation();
  const phone = usePhone();
  const [kept] = useState(() => phone.storageKb());
  return <AppText>{t("home.fullUses", { size: sizeWords(t, kept * 1024) })}</AppText>;
}

function FreeSpace() {
  const { t } = useTranslation();
  const { freeSpace } = usePhone();
  return <Button label={t("home.freeSpace")} onPress={freeSpace} />;
}

function Allow() {
  const { t } = useTranslation();
  const { allowNotices } = usePhone();
  return <Button label={t("home.allow")} onPress={allowNotices} />;
}

function TurnOn({ again }: { again: boolean }) {
  const { t } = useTranslation();
  const { turnOnLocation } = usePhone();
  return (
    <Button label={t(again ? "gps.tryAgain" : "gps.turnOn")} onPress={turnOnLocation} />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: size.gap + size.grid },
  words: { flex: 1, gap: size.grid },
});
