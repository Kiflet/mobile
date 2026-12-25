import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ApiError } from "@/api/errors";
import { changePin, signOut } from "@/session/session";
import { usePhone } from "@/state/phone";

import { Button } from "./Button";
import { Problem } from "./Field";
import { NewPin } from "./ForgotPin";
import { FormScreen } from "./FormScreen";
import { checkNewPin } from "./pin";
import { useForm } from "./useForm";

// After signing in with the PIN the office gave, before anything else.
export function ChoosePin() {
  const { t } = useTranslation();
  const phone = usePhone();
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const { busy, problems, submit } = useForm<"pin" | "again">(({ fields }) =>
    fields.new_pin ? { pin: t("pin.easy") } : null,
  );
  const save = () =>
    submit(checkNewPin(t, pin, again), async () => {
      try {
        await changePin(phone, null, pin);
      } catch (error) {
        // It was changed the last time, and the answer lost on the way: the
        // sync brings the news, and with it Home.
        if (!(error instanceof ApiError && error.fields.current_pin)) throw error;
        await phone.sync.run("asked");
      }
    });
  return (
    <FormScreen title={t("pin.title")} help={t("pin.help")}>
      <NewPin {...{ pin, setPin, again, setAgain, problems }} />
      {problems.form && <Problem words={problems.form} />}
      <Button look="main" label={t("pin.save")} onPress={save} busy={busy} />
      <Button look="quiet" label={t("signOut")} onPress={() => void signOut(phone)} />
    </FormScreen>
  );
}
