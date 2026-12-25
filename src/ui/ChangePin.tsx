import { useState } from "react";
import { useTranslation } from "react-i18next";

import { changePin } from "@/session/session";
import { usePhone } from "@/state/phone";
import { useToasts } from "@/state/toast";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Field, Problem } from "./Field";
import { NewPin } from "./ForgotPin";
import { Page, useBack } from "./Page";
import { checkNewPin, PIN_MOST } from "./pin";
import { useForm } from "./useForm";

// The driver's PIN for another, from the menu. It takes a signal.
export function ChangePin() {
  const { t } = useTranslation();
  const phone = usePhone();
  const back = useBack();
  const say = useToasts((toasts) => toasts.say);
  const [old, setOld] = useState("");
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const { busy, problems, submit } = useForm<"old" | "pin" | "again">(({ fields }) => {
    if (fields.current_pin) return { old: t("changePin.wrong") };
    return fields.new_pin ? { pin: t("pin.easy") } : null;
  });
  const save = () =>
    submit(
      old === "" ? { old: t("changePin.wrong") } : checkNewPin(t, pin, again),
      async () => {
        await changePin(phone, old, pin);
        say(t("changePin.done"));
        back();
      },
    );
  return (
    <Page
      title={t("menu.pin")}
      foot={<Button look="main" label={t("pin.save")} busy={busy} onPress={save} />}
    >
      <AppText>{t("pin.help")}</AppText>
      <Field
        secret
        keyboardType="number-pad"
        autoComplete="current-password"
        maxLength={PIN_MOST}
        label={t("changePin.old")}
        value={old}
        onChange={setOld}
        problem={problems.old}
      />
      <NewPin {...{ pin, setPin, again, setAgain, problems }} />
      {problems.form && <Problem words={problems.form} />}
    </Page>
  );
}
