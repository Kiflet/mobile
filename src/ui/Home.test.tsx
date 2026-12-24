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
  ["en", "light", "day"],
  ["en", "dark", "night"],
  ["am", "light", "day"],
  ["am", "dark", "night"],
] as const)(
  "Home with no loads, in %s on a %s phone",
  async (language, scheme, theme) => {
    await show(language, scheme);
    const words = resources[language].translation.home;
    const heading = screen.getByRole("header", { name: words.empty });
    expect(StyleSheet.flatten(heading.props.style).color).toBe(themes[theme].ink);
    expect(screen.getByText(words.emptyHelp)).toBeTruthy();
    // The road is a picture, not something to read out.
    expect(screen.queryByTestId("truck")).toBeNull();
    expect(screen.getByTestId("truck", { includeHiddenElements: true })).toBeTruthy();
  },
);
