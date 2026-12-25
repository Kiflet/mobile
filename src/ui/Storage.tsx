import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { Work } from "@/actions/work";
import { dataUsed } from "@/data/diag";
import { waitingCount } from "@/data/outbox";
import { useLive, usePhone, useServerTime } from "@/state/phone";

import { Button } from "./Button";
import { ForDriver } from "./ForDriver";
import { Page } from "./Page";
import { RowFact, Rows } from "./Rows";
import { sizeWords } from "./words";

// What Kiflet takes of the phone and of the driver's data (docs/design.md,
// section 11).
export const Storage = () => <ForDriver show={StorageOf} />;

function StorageOf({ work: { driverId } }: { work: Work }) {
  const { t } = useTranslation();
  const router = useRouter();
  const phone = usePhone();
  const [kept] = useState(() => phone.storageKb());
  const now = useServerTime(driverId);
  const { used, waiting } = useLive((db) => ({
    used: dataUsed(db, now),
    waiting: waitingCount(db, driverId),
  }));
  return (
    <Page title={t("menu.storage")}>
      <Rows>
        <RowFact label={t("storage.used")} value={sizeWords(t, kept * 1024)} />
        <RowFact label={t("storage.waiting")} value={String(waiting)} />
        <RowFact label={t("storage.today")} value={sizeWords(t, used.today)} />
        <RowFact label={t("storage.month")} value={sizeWords(t, used.month)} />
      </Rows>
      <Button
        look="danger"
        label={t("storage.delete")}
        onPress={() => router.navigate("/delete-all")}
      />
    </Page>
  );
}
