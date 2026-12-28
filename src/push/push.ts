/** What a push says it is about: its data, which carries no customer. */
export interface Push {
  /** `load_assigned`, `load_changed`, `load_cancelled`, `message`, or one newer than the app. */
  type: string;
  /** Null for what is about no load, such as a message to every driver. */
  loadId: string | null;
  /** The load's reference, as the office says it. */
  ref: string;
}

/** Reads a notification's data; null when it isn't one of Kiflet's. */
export function pushOf(data: unknown): Push | null {
  if (typeof data !== "object" || data === null) return null;
  const { type, load_id: id, ref } = data as Record<string, unknown>;
  if (typeof type !== "string") return null;
  return {
    type,
    loadId: typeof id === "string" && id !== "" ? id : null,
    ref: typeof ref === "string" ? ref : "",
  };
}

/**
 * The screen a push opens, over Home (docs/design.md, section 12); null for Home
 * itself, which says what became of a load that is no longer the driver's. The
 * reference goes with it, for a load the phone doesn't have yet.
 */
export function screenOf({ type, loadId, ref }: Push) {
  const params = loadId && { id: loadId, ref };
  if (type === "message") {
    return params ? { pathname: "/loads/[id]/messages" as const, params } : "/messages";
  }
  if (!params || type === "load_cancelled") return null;
  return { pathname: "/loads/[id]" as const, params };
}
