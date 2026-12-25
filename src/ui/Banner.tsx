import HardDrive from "lucide-react-native/icons/hard-drive";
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

const icons = { paused: Pause, full: HardDrive };

type Props = { warning: Warning; officePhone: string };

/**
 * What stands in the driver's way, at the top of Home for as long as it does,
 * with the one button that helps.
 */
export function Banner({ warning, officePhone }: Props) {
  const { t } = useTranslation();
  return (
    <Card background="late-soft" accessibilityLiveRegion="polite">
      <View style={styles.row}>
        <Icon of={icons[warning]} size={24} />
        <View style={styles.words}>
          <AppText>{t(`home.${warning}`)}</AppText>
          {warning === "full" && <KifletUses />}
        </View>
      </View>
      {warning === "paused" && <CallOffice number={officePhone} />}
      {warning === "full" && <FreeSpace />}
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

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: size.gap + size.grid },
  words: { flex: 1, gap: size.grid },
});
