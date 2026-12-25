import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import type { Work } from "@/actions/work";
import { configOf } from "@/data/config";
import { loadsOf } from "@/data/loads";
import { getMeta } from "@/data/meta";
import { smsNumberOf } from "@/data/sms";
import { townOf } from "@/domain/details";
import { sortLoads } from "@/domain/home";
import { smsFor } from "@/domain/sms";
import { useLive } from "@/state/phone";

import { AppText } from "./AppText";
import { ForDriver } from "./ForDriver";
import { CallOffice } from "./News";
import { Page } from "./Page";
import { RowFact, Rows } from "./Rows";
import { size } from "./theme";
import { labels } from "./words";

// The texts that say what the app would, for a road without data
// (docs/design.md, section 11; FR-024). The server says what they are.
export const SmsCodes = () => <ForDriver show={SmsCodesOf} />;

function SmsCodesOf({ work: { driverId } }: { work: Work }) {
  const { t, i18n } = useTranslation();
  const { config, number, profile, loads } = useLive((db) => ({
    config: configOf(db),
    number: smsNumberOf(db, driverId),
    profile: getMeta(db, `profile:${driverId}`),
    loads: loadsOf(db, driverId).filter((load) => load.removedReason === null),
  }));
  const label = labels(config, i18n.language);
  const { road, next } = sortLoads(config, loads);
  const mine = [...road, ...next];
  const codes = Object.entries(config.sms_commands).sort(([, a], [, b]) =>
    a.localeCompare(b),
  );
  const ready = number !== "" && codes.length > 0;

  return (
    <Page title={t("sms.title")}>
      <AppText>{ready ? t("sms.help", { number }) : t("sms.noNumber")}</AppText>
      {!ready && <CallOffice number={profile?.office_phone ?? ""} />}
      {ready && mine.length === 0 && <AppText color="mute">{t("sms.none")}</AppText>}
      {ready &&
        mine.map((load) => (
          <View key={load.id} style={styles.load}>
            <AppText variant="heading" accessibilityRole="header">
              {t("report.about", { ref: load.ref, town: townOf(load) })}
            </AppText>
            <Rows>
              {codes.map(([status]) => (
                <RowFact
                  key={status}
                  label={label("move", status)}
                  value={smsFor(config, status, load.ref) ?? ""}
                />
              ))}
            </Rows>
          </View>
        ))}
      {ready && mine.length > 0 && <AppText>{t("sms.more")}</AppText>}
    </Page>
  );
}

const styles = StyleSheet.create({ load: { gap: size.gap } });
