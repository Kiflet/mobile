import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { Work } from "@/actions/work";
import { waitingCount } from "@/data/outbox";
import { signOut } from "@/session/session";
import { useLive, usePhone } from "@/state/phone";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Card } from "./Card";
import { ForDriver } from "./ForDriver";
import { Page, useBack } from "./Page";

// Always asked: signing in again takes a signal, which the road may not have.
export const SignOut = () => <ForDriver show={SignOutOf} />;

function SignOutOf({ work }: { work: Work }) {
  const { t } = useTranslation();
  const phone = usePhone();
  const back = useBack();
  const [busy, setBusy] = useState(false);
  const n = useLive((db) => waitingCount(db, work.driverId));

  function leave() {
    setBusy(true);
    void signOut(phone);
  }

  return (
    <Page
      title={t("leave.title")}
      foot={
        <>
          <Button look="main" label={t("leave.stay")} onPress={back} />
          <Button label={t("signOut")} busy={busy} onPress={leave} />
        </>
      }
    >
      <AppText>{t("leave.help")}</AppText>
      {n > 0 && (
        <Card background="late-soft">
          <AppText>
            {n === 1 ? t("leave.one") : t("leave.many", { n: String(n) })}
          </AppText>
        </Card>
      )}
    </Page>
  );
}
