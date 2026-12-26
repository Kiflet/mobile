import Database from "lucide-react-native/icons/database";
import KeyRound from "lucide-react-native/icons/key-round";
import Mail from "lucide-react-native/icons/mail";
import MessageSquare from "lucide-react-native/icons/message-square";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import { changeSetting } from "@/actions/settings";
import type { Work } from "@/actions/work";
import { unseenMessages } from "@/data/messages";
import { getMeta, setMeta } from "@/data/meta";
import { settingsOf } from "@/data/settings";
import { asLanguage, languageNames, type Language } from "@/i18n";
import { useLive, usePhone } from "@/state/phone";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Card } from "./Card";
import { Choice } from "./Choice";
import { ForDriver } from "./ForDriver";
import { CallOffice } from "./News";
import { Page } from "./Page";
import { Plate } from "./Plate";
import { RowLink, Rows } from "./Rows";
import { size } from "./theme";
import { Toggle } from "./Toggle";

const languages = (Object.keys(languageNames) as Language[]).map((code) => ({
  value: code,
  label: languageNames[code],
  language: code,
}));

// Who is signed in, their settings, and the way to all that isn't a load
// (docs/design.md, section 11).
export const Menu = () => <ForDriver show={MenuOf} />;

function MenuOf({ work }: { work: Work }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const phone = usePhone();
  const { driverId } = work;
  const { profile, settings, look, news } = useLive((db) => ({
    profile: getMeta(db, `profile:${driverId}`),
    settings: settingsOf(db, driverId),
    look: getMeta(db, "look") ?? "phone",
    news: unseenMessages(db, driverId).length,
  }));

  return (
    <Page title={t("menu.title")}>
      <Card style={styles.driver}>
        <View style={styles.who}>
          <AppText variant="heading">{profile?.name}</AppText>
          <AppText color="mute">{profile?.company}</AppText>
          <AppText color="mute">{profile?.phone}</AppText>
        </View>
        {profile?.vehicle ? <Plate number={profile.vehicle} /> : null}
      </Card>
      <Rows>
        <RowLink
          icon={Mail}
          label={news ? t("menu.messagesNew", { n: String(news) }) : t("menu.messages")}
          onPress={() => router.navigate("/messages")}
        />
        <RowLink
          icon={MessageSquare}
          label={t("menu.sms")}
          onPress={() => router.navigate("/sms-codes")}
        />
      </Rows>
      <CallOffice number={profile?.office_phone ?? ""} />
      <Card>
        <AppText style={styles.bold}>{t("menu.language")}</AppText>
        <Choice
          label={t("menu.language")}
          options={languages}
          chosen={asLanguage(i18n.language)}
          onChoose={(code) => changeSetting(work, "language", code)}
        />
      </Card>
      <Card>
        <AppText style={styles.bold}>{t("menu.look")}</AppText>
        <Choice
          label={t("menu.look")}
          options={[
            { value: "phone", label: t("menu.lookPhone") },
            { value: "day", label: t("menu.lookDay") },
            { value: "night", label: t("menu.lookNight") },
          ]}
          chosen={look}
          onChoose={(to) => setMeta(phone.db, "look", to)}
        />
      </Card>
      <Rows>
        <Toggle
          label={t("menu.share")}
          help={t(settings.shareLocation ? "menu.shareHelp" : "gps.pausedHelp")}
          on={settings.shareLocation}
          onChange={(on) => changeSetting(work, "shareLocation", on)}
        />
        <Toggle
          label={t("menu.saver")}
          help={t("menu.saverHelp")}
          on={settings.batterySaver}
          onChange={(on) => changeSetting(work, "batterySaver", on)}
        />
        <Toggle
          label={t("menu.vibrate")}
          help={t("menu.vibrateHelp")}
          on={settings.vibrate}
          onChange={(on) => changeSetting(work, "vibrate", on)}
        />
      </Rows>
      <Rows>
        <RowLink
          icon={KeyRound}
          label={t("menu.pin")}
          onPress={() => router.navigate("/change-pin")}
        />
        <RowLink
          icon={Database}
          label={t("menu.storage")}
          onPress={() => router.navigate("/storage")}
        />
      </Rows>
      <Button label={t("signOut")} onPress={() => router.navigate("/sign-out")} />
      <AppText variant="secondary" color="mute" style={styles.version}>
        {t("menu.version", { version: phone.appVersion })}
      </AppText>
    </Page>
  );
}

const styles = StyleSheet.create({
  driver: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
  },
  who: { flexShrink: 1 },
  bold: { fontWeight: "600" },
  version: { textAlign: "center", paddingTop: size.gap },
});
