import { useLocalSearchParams } from "expo-router";
import { useEffect, useState, type ComponentType } from "react";
import { useTranslation } from "react-i18next";

import type { Work } from "@/actions/work";
import { configOf } from "@/data/config";
import { draftOf } from "@/data/drafts";
import { loadOf, type Load } from "@/data/loads";
import { getMeta, syncStateOf } from "@/data/meta";
import type { Config } from "@/domain/config";
import { useLive, usePhone, useServerTime, useWork } from "@/state/phone";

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
  const { id, ref = "" } = useLocalSearchParams<{ id: string; ref?: string }>();
  const work = useWork();
  // For the moment between signing out and the sign-in screen.
  return work && <LoadWith key={id} {...{ work, id, named: ref, ...shows }} />;
}

/** `named` is the reference a notification gave the load it opened. */
type Props = Shows & { work: Work; id: string; named: string };

function LoadWith({ work, id, named, show: Show, withDraft = false }: Props) {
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
  if (!load && named) return <Coming {...{ driverId, named, officePhone }} />;
  // One kept for what isn't sent yet is no longer theirs to drive.
  if (!load || (load.removedReason !== null && !begun))
    return <Gone officePhone={officePhone} />;
  return <Show {...{ work, load, config, label, now, officePhone }} />;
}

type ComingProps = { driverId: string; named: string; officePhone: string };

/**
 * A load the driver was notified of, which the phone doesn't have yet: the
 * notification may well come before the sync that brings it. Gone only once the
 * server has answered without it.
 */
function Coming({ driverId, named, officePhone }: ComingProps) {
  const { t } = useTranslation();
  const { sync } = usePhone();
  const back = useBack();
  const [asked, setAsked] = useState(false);
  const trouble = useLive((db) => syncStateOf(db, driverId).trouble);
  useEffect(() => {
    void sync.run("woken").then(() => setAsked(true));
  }, [sync]);
  if (asked && trouble === null) return <Gone officePhone={officePhone} />;
  return (
    <Page title={named}>
      <AppText variant="title">{t("load.coming", { ref: named })}</AppText>
      <AppText>{t("load.comingHelp")}</AppText>
      <Button label={t("load.home")} onPress={back} />
      <CallOffice number={officePhone} />
    </Page>
  );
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
