import { render, screen } from "@testing-library/react-native";
import * as ReactNative from "react-native";
import { StyleSheet } from "react-native";
import { I18nextProvider } from "react-i18next";

import { resources, startI18n, type Language } from "@/i18n";

import { Home } from "./Home";
import { themes } from "./theme";

const i18n = startI18n("en");

async function show(language: Language, scheme: "light" | "dark") {
  jest.spyOn(ReactNative, "useColorScheme").mockReturnValue(scheme);
  await i18n.changeLanguage(language);
  await render(
    <I18nextProvider i18n={i18n}>
      <Home />
    </I18nextProvider>,
  );
}

afterEach(() => jest.restoreAllMocks());

test.each([
  ["en", "light", "desk"],
  ["en", "dark", "night"],
  ["am", "light", "desk"],
  ["am", "dark", "night"],
] as const)(
  "Home with no loads, in %s on a %s phone",
  async (language, scheme, theme) => {
    await show(language, scheme);
    const words = resources[language].translation.home;
    const heading = screen.getByRole("header", { name: words.empty });
    expect(StyleSheet.flatten(heading.props.style).color).toBe(themes[theme].text);
    expect(screen.getByText(words.emptyHelp)).toBeTruthy();
  },
);
