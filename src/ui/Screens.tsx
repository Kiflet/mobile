import { useLocales } from "expo-localization";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { Appearance, StyleSheet, View } from "react-native";

import { getMeta } from "@/data/meta";
import { isTooOld } from "@/data/version";
import { preferredLanguage, startI18n } from "@/i18n";
import { chosenLanguage } from "@/session/language";
import { signedInDriver } from "@/session/session";
import { useLive, usePhone } from "@/state/phone";

import { useTheme } from "./theme";
import { Toaster } from "./Toaster";
import { useTaps } from "./useTaps";

const i18n = startI18n("en");
const schemes = { phone: "unspecified", day: "light", night: "dark" } as const;

// Every screen, and which of them can be open: no load is shown to someone who
// isn't signed in, however they got to its screen.
export function Screens() {
  const colors = useTheme();
  const { appVersion, nameNotices } = usePhone();
  const { tooOld, driver, chosen, look, mustChangePin } = useLive((db) => {
    const id = signedInDriver(db);
    return {
      tooOld: isTooOld(db, appVersion),
      driver: id,
      chosen: chosenLanguage(db, id),
      look: getMeta(db, "look") ?? "phone",
      mustChangePin: id !== null && getMeta(db, `profile:${id}`)?.must_change_pin,
    };
  });
  // The driver's choice, which follows them to another phone, else the phone's.
  const phones = preferredLanguage(useLocales());
  const language = chosen ?? phones;

  // Android keeps the app running when the phone's language changes.
  useEffect(() => {
    void i18n.changeLanguage(language);
    nameNotices(language);
  }, [language, nameNotices]);

  // Night on a phone that is set to day, or the other way round: useTheme reads
  // it back.
  useEffect(() => {
    Appearance.setColorScheme(schemes[look]);
  }, [look]);

  // Behind the screens: what shows while the keyboard opens or a screen turns.
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.ground);
  }, [colors.ground]);

  const signedOut = chosen ? "sign-in" : "language";
  const signedIn = mustChangePin ? "choose-pin" : "index";
  const start = tooOld ? "update" : driver ? signedIn : signedOut;
  useTaps(start === "index");
  const only = (screen: typeof start) => ({
    guard: start === screen,
    redirectTo: { name: start },
  });

  return (
    <I18nextProvider i18n={i18n}>
      {/* Light words on the green bar, day and night. */}
      <StatusBar style="light" />
      <View style={styles.all}>
        <Stack
          screenOptions={{
            headerShown: false,
            // Said for each: once one can be turned, those that say nothing can.
            orientation: "portrait_up",
            contentStyle: { backgroundColor: colors.ground },
          }}
        >
          <Stack.Protected {...only("index")}>
            <Stack.Screen name="index" />
            <Stack.Screen name="loads/[id]/index" />
            <Stack.Screen name="loads/[id]/report/[to]" />
            <Stack.Screen name="loads/[id]/messages" />
            <Stack.Screen name="loads/[id]/deliver" />
            <Stack.Screen name="loads/[id]/photo" />
            <Stack.Screen name="loads/[id]/signature" options={{ orientation: "all" }} />
            <Stack.Screen name="loads/[id]/saved" />
            <Stack.Screen name="menu" />
            <Stack.Screen name="messages" />
            <Stack.Screen name="sending" />
            <Stack.Screen name="recording" />
            <Stack.Screen name="sms-codes" />
            <Stack.Screen name="change-pin" />
            <Stack.Screen name="storage" />
            <Stack.Screen name="delete-all" />
            <Stack.Screen name="sign-out" />
          </Stack.Protected>
          <Stack.Protected {...only("language")}>
            <Stack.Screen name="language" />
          </Stack.Protected>
          <Stack.Protected {...only("sign-in")}>
            <Stack.Screen name="sign-in" />
            <Stack.Screen name="forgot-pin" />
          </Stack.Protected>
          <Stack.Protected {...only("choose-pin")}>
            <Stack.Screen name="choose-pin" />
          </Stack.Protected>
          <Stack.Protected {...only("update")}>
            <Stack.Screen name="update" />
          </Stack.Protected>
          <Stack.Screen name="debug" />
        </Stack>
        <Toaster />
      </View>
    </I18nextProvider>
  );
}

const styles = StyleSheet.create({ all: { flex: 1 } });
