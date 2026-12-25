import { useTranslation } from "react-i18next";

import { getMeta } from "@/data/meta";
import { waitingCount } from "@/data/outbox";
import { unsentOnPhone } from "@/data/waiting";
import { lastSession, signedInDriver } from "@/session/session";
import { useLive, usePhone } from "@/state/phone";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { FormScreen } from "./FormScreen";
import { CallOffice } from "./News";

// In place of every other screen while the server refuses this version of the
// app (docs/design.md, section 9). The sync keeps asking, so this goes by
// itself should the server take it after all.
export function Update() {
  const { t } = useTranslation();
  const { open, updateUrls } = usePhone();
  const { waiting, unsent, officePhone } = useLive((db) => {
    const driver = signedInDriver(db);
    const { deliveries, updates, drafts } = unsentOnPhone(db, driver ?? "");
    return {
      waiting: driver ? waitingCount(db, driver) : lastSession(db).waiting,
      /** Another driver's too, and deliveries begun: deleting the app loses all. */
      unsent: deliveries + updates + drafts > 0,
      officePhone: (driver && getMeta(db, `profile:${driver}`)?.office_phone) || "",
    };
  });
  const { store, website } = updateUrls;
  return (
    <FormScreen
      title={t("update.title")}
      help={
        waiting === 0
          ? t("update.none")
          : waiting === 1
            ? t("update.one")
            : t("update.many", { n: String(waiting) })
      }
    >
      {unsent && <AppText>{t("update.keep")}</AppText>}
      {/* A phone without Google Play goes to the website by itself. */}
      <Button
        look="main"
        label={t("update.now")}
        onPress={() => open([store, website])}
      />
      <Button label={t("update.website")} onPress={() => open([website])} />
      <CallOffice number={officePhone} />
    </FormScreen>
  );
}
