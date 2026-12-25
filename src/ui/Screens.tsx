import { useLocales } from "expo-localization";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect } from "react";
import { I18nextProvider } from "react-i18next";
import { StyleSheet, View } from "react-native";

import { getMeta } from "@/data/meta";
import { preferredLanguage, startI18n } from "@/i18n";
import { chosenLanguage } from "@/session/language";
import { signedInDriver } from "@/session/session";
import { useLive } from "@/state/phone";

import { useTheme } from "./theme";
import { Toaster } from "./Toaster";

const i18n = startI18n("en");

// Every screen, and which of them can be open: no load is shown to someone who
// isn't signed in, however they got to its screen.
export function Screens() {
  const colors = useTheme();
  const { driver, chosen, mustChangePin } = useLive((db) => {
    const id = signedInDriver(db);
    return {
      driver: id,
      chosen: chosenLanguage(db, id),
      mustChangePin: id !== null && getMeta(db, `profile:${id}`)?.must_change_pin,
    };
  });
  // The driver's choice, which follows them to another phone, else the phone's.
  const phones = preferredLanguage(useLocales());
  const language = chosen ?? phones;

  // Android keeps the app running when the phone's language changes.
  useEffect(() => {
    void i18n.changeLanguage(language);
  }, [language]);

  // Behind the screens: what shows while the keyboard opens or a screen turns.
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.ground);
  }, [colors.ground]);

  const start = driver
    ? mustChangePin
      ? "choose-pin"
      : "index"
    : chosen
      ? "sign-in"
      : "language";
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
            contentStyle: { backgroundColor: colors.ground },
          }}
        >
          <Stack.Protected {...only("index")}>
            <Stack.Screen name="index" />
            <Stack.Screen name="loads/[id]/index" />
            <Stack.Screen name="loads/[id]/report/[to]" />
            <Stack.Screen name="loads/[id]/messages" />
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
          <Stack.Screen name="debug" />
        </Stack>
        <Toaster />
      </View>
    </I18nextProvider>
  );
}

const styles = StyleSheet.create({ all: { flex: 1 } });
