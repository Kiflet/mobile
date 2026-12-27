import { useLocalSearchParams } from "expo-router";
import type { ComponentType } from "react";
import { useTranslation } from "react-i18next";

import type { Work } from "@/actions/work";
import { configOf } from "@/data/config";
import { draftOf } from "@/data/drafts";
import { loadOf, type Load } from "@/data/loads";
import { getMeta } from "@/data/meta";
import type { Config } from "@/domain/config";
import { useLive, useServerTime, useWork } from "@/state/phone";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { CallOffice } from "./News";
import { Page, useBack } from "./Page";
import { labels, type Labels } from "./words";

/** What a screen about one load takes. */
export interface OfLoad {
  work: Work;
  load: Load;
  config: Config;
  label: Labels;
  /** The time by the server's clock. */
  now: Date;
  officePhone: string;
}

type Shows = {
  show: ComponentType<OfLoad>;
  /** Also a load taken off the driver, while its delivery is begun. */
  withDraft?: boolean;
};

/**
 * Shows the load the address names, for as long as it is the driver's: the
 * office may take it away while its screen is open.
 */
export function WithLoad(shows: Shows) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const work = useWork();
  // For the moment between signing out and the sign-in screen.
  return work && <LoadWith {...{ work, id, ...shows }} />;
}

type Props = Shows & { work: Work; id: string };

function LoadWith({ work, id, show: Show, withDraft = false }: Props) {
  const { i18n } = useTranslation();
  const { driverId } = work;
  const now = useServerTime(driverId);
  const { load, begun, config, officePhone } = useLive((db) => ({
    load: loadOf(db, driverId, id),
    begun: withDraft && draftOf(db, driverId, id) !== null,
    config: configOf(db),
    officePhone: getMeta(db, `profile:${driverId}`)?.office_phone ?? "",
  }));
  const label = labels(config, i18n.language);
  // One kept for what isn't sent yet is no longer theirs to drive.
  if (!load || (load.removedReason !== null && !begun))
    return <Gone officePhone={officePhone} />;
  return <Show {...{ work, load, config, label, now, officePhone }} />;
}

/** Why it went, a notice on Home says. */
function Gone({ officePhone }: { officePhone: string }) {
  const { t } = useTranslation();
  const back = useBack();
  return (
    <Page title="Kiflet">
      <AppText variant="title">{t("load.gone")}</AppText>
      <AppText>{t("load.goneHelp")}</AppText>
      <Button label={t("load.home")} onPress={back} />
      <CallOffice number={officePhone} />
    </Page>
  );
}
