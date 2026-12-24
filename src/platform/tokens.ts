import * as SecureStore from "expo-secure-store";

import type { Token, TokenStore } from "@/session/session";

const KEY = "session";
// iOS: the sync may run with the phone locked.
const options = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

/** The driver's token, under Android's Keystore. */
export const tokens: TokenStore = {
  async get() {
    // A phone can lose its Keystore's keys (a changed screen lock, on some
    // makes): the token is then gone, and the driver signs in again.
    const kept = await SecureStore.getItemAsync(KEY, options).catch(() => null);
    return kept ? (JSON.parse(kept) as Token) : null;
  },
  set: (token) => SecureStore.setItemAsync(KEY, JSON.stringify(token), options),
  clear: () => SecureStore.deleteItemAsync(KEY, options),
};
