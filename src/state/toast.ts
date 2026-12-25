import { create } from "zustand";

import { UNDO_MS } from "@/domain/outbox";

const TOAST_MS = 4000;

interface Toast {
  words: string;
  /** Takes back what the toast tells of. */
  undo?: () => void;
}

interface Toasts {
  toast: Toast | null;
  /** Says it at the bottom of whatever screen is open, in place of the last. */
  say(words: string, undo?: () => void): void;
  clear(): void;
}

let over: ReturnType<typeof setTimeout> | undefined;

export const useToasts = create<Toasts>((set) => ({
  toast: null,
  say(words, undo) {
    clearTimeout(over);
    set({ toast: { words, undo } });
    over = setTimeout(() => set({ toast: null }), undo ? UNDO_MS : TOAST_MS);
  },
  clear() {
    clearTimeout(over);
    set({ toast: null });
  },
}));
