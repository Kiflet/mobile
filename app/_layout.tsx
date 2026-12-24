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
    void SystemUI.setBackgroundColorAsync(colors.bg);
  }, [colors.bg]);

  return (
    <I18nextProvider i18n={i18n}>
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
        }}
      />
    </I18nextProvider>
  );
}
