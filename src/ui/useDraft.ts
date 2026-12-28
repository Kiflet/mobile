import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { saveDraft } from "@/actions/draft";
import type { Work } from "@/actions/work";
import { draftOf } from "@/data/drafts";
import { emptyForm, type DeliveryForm } from "@/domain/delivery";
import { useLive } from "@/state/phone";

/** So soon after the last change, not at each letter. */
const KEEP_MS = 400;

/**
 * The form of a delivery being recorded, kept on the phone as it changes: what
 * the driver has typed outlives Kiflet being closed behind the camera, or the
 * office taking the load away.
 */
export function useDraft(work: Work, shipmentId: string) {
  const kept = useLive((db) => draftOf(db, work.driverId, shipmentId));
  const [form, setForm] = useState<DeliveryForm>(() => ({
    ...emptyForm,
    ...kept?.form,
  }));
  const latest = useRef(form);
  const unkept = useRef<Partial<DeliveryForm>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** Keeps what isn't yet, now. */
  const keep = useCallback(() => {
    clearTimeout(timer.current);
    if (Object.keys(unkept.current).length === 0) return;
    saveDraft(work, shipmentId, unkept.current);
    unkept.current = {};
  }, [work, shipmentId]);

  useEffect(() => {
    const screen = AppState.addEventListener("change", (state) => {
      if (state !== "active") keep();
    });
    return () => {
      screen.remove();
      // Not here: what a full phone makes it throw would close every screen.
      timer.current = setTimeout(keep);
    };
  }, [keep]);

  function change(part: Partial<DeliveryForm>) {
    latest.current = { ...latest.current, ...part };
    unkept.current = { ...unkept.current, ...part };
    setForm(latest.current);
    clearTimeout(timer.current);
    timer.current = setTimeout(keep, KEEP_MS);
  }

  /** The draft is over: nothing typed before may begin it again. */
  function end() {
    unkept.current = {};
  }
  return { kept, form, change, keep, end, latest: () => latest.current };
}
