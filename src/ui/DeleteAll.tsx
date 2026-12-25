import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { Work } from "@/actions/work";
import { unsentOnPhone } from "@/data/waiting";
import { deleteEverything } from "@/session/session";
import { useLive, usePhone } from "@/state/phone";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { ForDriver } from "./ForDriver";
import { Page, useBack } from "./Page";
import { RowFact, Rows } from "./Rows";

// Says what would be lost before anything is (docs/design.md, section 11).
export const DeleteAll = () => <ForDriver show={DeleteAllOf} />;

function DeleteAllOf({ work }: { work: Work }) {
  const { t } = useTranslation();
  const phone = usePhone();
  const back = useBack();
  const [busy, setBusy] = useState(false);
  const unsent = useLive((db) => unsentOnPhone(db, work.driverId));
  const kinds = (["deliveries", "updates", "drafts"] as const).filter(
    (kind) => unsent[kind] > 0,
  );

  function wipe() {
    setBusy(true);
    void deleteEverything(phone);
  }

  return (
    <Page
      title={t("wipe.title")}
      foot={
        <>
          <Button look="main" label={t("wipe.no")} onPress={back} />
          <Button look="danger" label={t("wipe.yes")} busy={busy} onPress={wipe} />
        </>
      }
    >
      <AppText>{t("wipe.help")}</AppText>
      {kinds.length === 0 && <AppText>{t("wipe.sent")}</AppText>}
      {kinds.length > 0 && (
        <>
          <AppText variant="heading" color="bad-ink" accessibilityRole="header">
            {t("wipe.lost")}
          </AppText>
          <Rows>
            {kinds.map((kind) => (
              <RowFact
                key={kind}
                label={t(`wipe.${kind}`)}
                value={String(unsent[kind])}
              />
            ))}
          </Rows>
          {unsent.others && <AppText>{t("wipe.others")}</AppText>}
        </>
      )}
    </Page>
  );
}
