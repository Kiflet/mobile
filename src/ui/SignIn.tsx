import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { asLanguage, languageNames } from "@/i18n";
import { chooseLanguage } from "@/session/language";
import { lastSession, signIn } from "@/session/session";
import { useLive, usePhone } from "@/state/phone";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Field, Problem } from "./Field";
import { FormScreen } from "./FormScreen";
import { PIN_MOST } from "./pin";
import { useForm } from "./useForm";

export function SignIn() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const phone = usePhone();
  const last = useLive(lastSession);
  const [number, setNumber] = useState(last.phone);
  const [pin, setPin] = useState("");
  const { busy, problems, submit } = useForm<"phone" | "pin">((error) => {
    if (error.status === 401) return { pin: t("signIn.wrong") };
    return error.fields.phone ? { phone: t("signIn.badPhone") } : null;
  });

  const start = () =>
    submit(
      {
        ...(number.trim() === "" && { phone: t("signIn.badPhone") }),
        ...(pin === "" && { pin: t("pin.short") }),
      },
      async () => {
        await signIn(phone, number, pin);
        void phone.sync.run("asked");
      },
    );

  const { ended, waiting } = last;
  const updates =
    waiting === 1
      ? t("signIn.waitingOne")
      : t("signIn.waitingMany", { n: String(waiting) });
  const [title, help] = !ended
    ? [t("signIn.title"), t("signIn.help")]
    : waiting > 0
      ? [updates, t("signIn.waitingHelp")]
      : [t("signIn.ended"), t("signIn.endedHelp")];
  const other = asLanguage(i18n.language) === "am" ? "en" : "am";

  return (
    <FormScreen title={title} help={help}>
      <Field
        label={t("signIn.phone")}
        value={number}
        onChange={setNumber}
        problem={problems.phone}
        keyboardType="phone-pad"
        autoComplete="tel"
      />
      <Field
        label={t("signIn.pin")}
        value={pin}
        onChange={setPin}
        problem={problems.pin}
        secret
        keyboardType="number-pad"
        autoComplete="current-password"
        maxLength={PIN_MOST}
      />
      {problems.form && <Problem words={problems.form} />}
      <Button look="main" label={t("signIn.title")} onPress={start} busy={busy} />
      <Button
        look="quiet"
        label={t("signIn.forgot")}
        onPress={() => router.push({ pathname: "/forgot-pin", params: { number } })}
      />
      {!ended && waiting > 0 && <AppText color="mute">{t("signIn.left")}</AppText>}
      {/* A wrong tap on the first screen must not leave a driver in a
          language they can't read. */}
      <Button
        look="quiet"
        label={languageNames[other]}
        onPress={() => chooseLanguage(phone.db, other)}
      />
    </FormScreen>
  );
}
