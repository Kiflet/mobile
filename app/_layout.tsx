import { useLocales } from "expo-localization";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect } from "react";
import { I18nextProvider } from "react-i18next";

import { preferredLanguage, startI18n } from "@/i18n";
// Opened and migrated here, before any screen.
import "@/platform/database";
import { useTheme } from "@/ui/theme";

const i18n = startI18n("en");

export default function RootLayout() {
  const colors = useTheme();
  const language = preferredLanguage(useLocales());

  // Android keeps the app running when the phone's language changes.
  useEffect(() => {
    void i18n.changeLanguage(language);
  }, [language]);

  // Behind the screens: what shows while the keyboard opens or a screen turns.
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.ground);
  }, [colors.ground]);

  return (
    <I18nextProvider i18n={i18n}>
      {/* Light words on the green bar, day and night. */}
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.ground },
        }}
      />
    </I18nextProvider>
  );
}
