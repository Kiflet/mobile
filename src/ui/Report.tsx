import { Redirect, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";

import { townOf } from "@/domain/details";
import { OTHER, reasonsFor } from "@/domain/moves";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Field, Problem } from "./Field";
import { CallOffice } from "./News";
import { Page, useBack } from "./Page";
import { size, useTheme } from "./theme";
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
      <View accessibilityRole="radiogroup" style={styles.reasons}>
        {reasons.map(({ code, label: words }) => (
          <Reason
            key={code}
            label={label("reason", code, words)}
            chosen={code === reason}
            onChoose={() => setReason(code)}
          />
        ))}
      </View>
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

type ReasonProps = { label: string; chosen: boolean; onChoose(): void };

function Reason({ label, chosen, onChoose }: ReasonProps) {
  const colors = useTheme();
  const edge = colors[chosen ? "green" : "edge"];
  const back = colors[chosen ? "green" : "surface"];
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen }}
      onPress={onChoose}
      style={[styles.reason, { borderColor: edge, backgroundColor: back }]}
    >
      {/* The dot says it too, not the colour alone. */}
      <View style={[styles.dot, { borderColor: colors[chosen ? "on-green" : "edge"] }]}>
        {chosen && (
          <View style={[styles.full, { backgroundColor: colors["on-green"] }]} />
        )}
      </View>
      <AppText color={chosen ? "on-green" : "ink"} style={styles.words}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  reasons: { gap: size.gap + 2 },
  reason: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    gap: size.gap + size.grid,
    paddingHorizontal: size.padding,
    paddingVertical: size.gap,
    borderWidth: 1.5,
    borderRadius: size.corner,
  },
  dot: {
    width: 22,
    height: 22,
    borderWidth: 2,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  full: { width: 10, height: 10, borderRadius: 5 },
  words: { fontWeight: "600", flex: 1 },
});
