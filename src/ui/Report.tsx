import { Redirect, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { townOf } from "@/domain/details";
import { OTHER, reasonsFor } from "@/domain/moves";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Field, Problem } from "./Field";
import { CallOffice } from "./News";
import { Page, useBack } from "./Page";
import { Reasons } from "./Reasons";
import { useMoves } from "./useMoves";
import { WithLoad, type OfLoad } from "./WithLoad";

const NOTE_MOST = 500;

// Why a load is late, or what is wrong: one tap says it, and a note says more
// (docs/design.md, section 7).
export const Report = () => <WithLoad show={ReportOf} />;

function ReportOf({ work, load, config, label, officePhone }: OfLoad) {
  const { t } = useTranslation();
  const { to } = useLocalSearchParams<{ to: string }>();
  const back = useBack();
  const { save } = useMoves(work, config);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [asked, setAsked] = useState(false);
  const [done, setDone] = useState(false);
  const reasons = reasonsFor(config, to);
  if (!reasons) {
    return <Redirect href={{ pathname: "/loads/[id]", params: { id: load.id } }} />;
  }

  const late = to === "delayed";
  const title =
    load.status !== to
      ? label("move", to)
      : t(late ? "load.updateDelay" : "load.updateProblem");
  const noteMissing = reason === OTHER && note.trim() === "";

  function send() {
    setAsked(true);
    if (reason === "" || noteMissing) return;
    setDone(true); // the screen is still there while it slides away
    save(load, to, { reason, note });
    back();
  }

  return (
    <Page
      title={title}
      foot={<Button look="main" label={t("report.send")} busy={done} onPress={send} />}
    >
      {!late && <CallOffice number={officePhone} />}
      <View>
        <AppText variant="title" accessibilityRole="header">
          {t(late ? "report.whyDelay" : "report.whyProblem")}
        </AppText>
        <AppText color="mute">
          {t("report.about", { ref: load.ref, town: townOf(load) })}
        </AppText>
      </View>
      {asked && reason === "" && <Problem words={t("report.choose")} />}
      <Reasons chosen={reason} onChoose={setReason} {...{ reasons, label }} />
      <Field
        multiline
        label={t(reason === OTHER ? "report.noteOther" : "report.note")}
        value={note}
        onChange={setNote}
        maxLength={NOTE_MOST}
        problem={asked && noteMissing ? t("report.noteNeeded") : undefined}
      />
    </Page>
  );
}
