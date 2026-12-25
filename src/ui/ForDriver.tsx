import type { ComponentType } from "react";

import type { Work } from "@/actions/work";
import { useWork } from "@/state/phone";

/**
 * Shows a screen to the signed-in driver; nothing, for the moment between
 * signing out and the sign-in screen.
 */
export function ForDriver({ show: Show }: { show: ComponentType<{ work: Work }> }) {
  const work = useWork();
  return work && <Show work={work} />;
}
