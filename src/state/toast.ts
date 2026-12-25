import { create } from "zustand";

import { UNDO_MS } from "@/domain/outbox";

const TOAST_MS = 4000;
/** For what went wrong, which takes longer to read. */
export const LONG_TOAST_MS = 8000;

interface Toast {
  words: string;
  /** Takes back what the toast tells of. */
  undo?: () => void;
}

interface Toasts {
  toast: Toast | null;
  /** Says it at the bottom of whatever screen is open, in place of the last. */
  say(words: string, undo?: () => void, ms?: number): void;
  clear(): void;
  /**
   * How tall the bar at the bottom of the open screen is, and whose: a toast
   * is said above its button, never over it.
   */
  foot: { of: string; height: number } | null;
}

let over: ReturnType<typeof setTimeout> | undefined;

export const useToasts = create<Toasts>((set) => ({
  toast: null,
  foot: null,
  say(words, undo, ms = undo ? UNDO_MS : TOAST_MS) {
    clearTimeout(over);
    set({ toast: { words, undo } });
    over = setTimeout(() => set({ toast: null }), ms);
  },
  clear() {
    clearTimeout(over);
    set({ toast: null });
  },
}));
