import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { move, undo } from "@/actions/move";
import type { Work } from "@/actions/work";
import type { Load } from "@/data/loads";
import { placeNow } from "@/data/positions";
import { settingsOf } from "@/data/settings";
import type { Config } from "@/domain/config";
import { DELIVERED, reasonsFor } from "@/domain/moves";
import { usePhone } from "@/state/phone";
import { useToasts } from "@/state/toast";

import { labels } from "./words";

/** Moves a load on, from whichever screen the driver does it. */
export function useMoves(work: Work, config: Config) {
  const { t, i18n } = useTranslation();
  const phone = usePhone();
  const router = useRouter();
  const say = useToasts((toasts) => toasts.say);
  const label = labels(config, i18n.language);

  /** Saves the move at once, and says so, with its Undo. */
  function save(load: Load, to: string, why?: { reason: string; note: string }) {
    const place = placeNow(work.db, work.driverId, work.now());
    const id = move(work, { shipmentId: load.id, to, place, ...why });
    if (!id) return;
    phone.buzz(1);
    say(t("toast.moved", { ref: load.ref, status: label("status", to) }), () => {
      if (!undo(work, id)) say(t("toast.tooLate"));
    });
    // Setting off without sharing where they are: that page offers it again.
    if (load.status === "assigned" && !settingsOf(work.db, work.driverId).shareLocation) {
      router.navigate("/recording");
    }
  }

  /** One tap, or the screen of a move that needs more. */
  function start(load: Load, to: string) {
    if (to === DELIVERED) {
      return router.navigate({
        pathname: "/loads/[id]/deliver",
        params: { id: load.id },
      });
    }
    if (!reasonsFor(config, to)) return save(load, to);
    router.navigate({
      pathname: "/loads/[id]/report/[to]",
      params: { id: load.id, to },
    });
  }
  return { save, start };
}
