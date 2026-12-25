import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ApiError, NoAnswer } from "@/api/errors";
import { tryNote } from "@/data/diag";
import { usePhone } from "@/state/phone";

type Problems<F extends string> = Partial<Record<F | "form", string>>;

/**
 * Sends a form, once at a time, and says what is wrong: beside the field it is
 * about, or under them all (`form`). `wordsFor` is what this form makes of the
 * server's refusal; without an answer of its own, the server's words are shown.
 */
export function useForm<F extends string>(
  wordsFor: (error: ApiError) => Problems<F> | null,
) {
  const { t } = useTranslation();
  const { db, now } = usePhone();
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<Problems<F>>({});

  function explain(error: unknown): Problems<F> {
    const form = (words: string) => ({ form: words }) as Problems<F>;
    if (error instanceof NoAnswer) return form(t("problem.offline"));
    if (!(error instanceof ApiError)) {
      tryNote(db, now(), "form_broke", String(error));
      return form(t("problem.server"));
    }
    if (error.code === "rate_limited") return form(t("problem.busy"));
    // Not Kiflet's answer, or Kiflet's that it can't.
    if (!error.code || error.status >= 500) return form(t("problem.server"));
    return wordsFor(error) ?? form(error.message);
  }

  /** `check` finds what is wrong before anything is sent. */
  async function submit(check: Problems<F>, send: () => Promise<unknown>) {
    setProblems(check);
    if (busy || Object.keys(check).length > 0) return;
    setBusy(true);
    try {
      await send();
    } catch (error) {
      setProblems(explain(error));
    } finally {
      setBusy(false);
    }
  }
  return { busy, problems, submit };
}
