import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { requestPinReset, resetPin } from "@/session/session";
import { usePhone } from "@/state/phone";

import { Button } from "./Button";
import { Field, Problem } from "./Field";
import { FormScreen } from "./FormScreen";
import { checkNewPin, PIN_MOST } from "./pin";
import { useForm } from "./useForm";

const CODE_MOST = 6;

// A code by SMS, then a new PIN with it. What it says is the same whether or
// not the number is a driver's: only the text message tells.
export function ForgotPin() {
  const { t } = useTranslation();
  const router = useRouter();
  const phone = usePhone();
  const params = useLocalSearchParams<{ number?: string }>();
  const [number, setNumber] = useState(params.number ?? "");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const { busy, problems, submit } = useForm<"phone" | "code" | "pin" | "again">(
    ({ fields }) => {
      if (fields.phone) return { phone: t("signIn.badPhone") };
      if (fields.code) return { code: t("forgot.codeWrong") };
      return fields.new_pin ? { pin: t("pin.easy") } : null;
    },
  );

  const send = () =>
    submit(number.trim() === "" ? { phone: t("signIn.badPhone") } : {}, async () => {
      await requestPinReset(phone, number);
      setCode("");
      setSent(true);
    });
  const save = () =>
    submit(
      {
        ...checkNewPin(t, pin, again),
        ...(code === "" && { code: t("forgot.codeWrong") }),
      },
      async () => {
        await resetPin(phone, number, code, pin);
        void phone.sync.run("asked");
      },
    );

  if (!sent) {
    return (
      <FormScreen title={t("forgot.title")} help={t("forgot.help")}>
        <Field
          label={t("signIn.phone")}
          value={number}
          onChange={setNumber}
          problem={problems.phone}
          keyboardType="phone-pad"
          autoComplete="tel"
        />
        {problems.form && <Problem words={problems.form} />}
        <Button look="main" label={t("forgot.send")} onPress={send} busy={busy} />
        <Button look="quiet" label={t("back")} onPress={() => router.back()} />
      </FormScreen>
    );
  }
  return (
    <FormScreen title={t("pin.title")} help={t("forgot.sent", { phone: number })}>
      <Field
        label={t("forgot.code")}
        value={code}
        onChange={setCode}
        problem={problems.code}
        keyboardType="number-pad"
        autoComplete="sms-otp"
        maxLength={CODE_MOST}
      />
      <NewPin {...{ pin, setPin, again, setAgain, problems }} />
      {problems.form && <Problem words={problems.form} />}
      <Button look="main" label={t("pin.save")} onPress={save} busy={busy} />
      <Button look="quiet" label={t("forgot.another")} onPress={send} busy={busy} />
      <Button look="quiet" label={t("back")} onPress={() => setSent(false)} />
    </FormScreen>
  );
}

/** A new PIN, twice. */
export function NewPin(props: {
  pin: string;
  setPin(pin: string): void;
  again: string;
  setAgain(again: string): void;
  problems: { pin?: string; again?: string };
}) {
  const { t } = useTranslation();
  const both = {
    secret: true,
    keyboardType: "number-pad",
    autoComplete: "new-password",
    maxLength: PIN_MOST,
  } as const;
  return (
    <>
      <Field
        {...both}
        label={t("pin.new")}
        value={props.pin}
        onChange={props.setPin}
        problem={props.problems.pin}
      />
      <Field
        {...both}
        label={t("pin.again")}
        value={props.again}
        onChange={props.setAgain}
        problem={props.problems.again}
      />
    </>
  );
}
