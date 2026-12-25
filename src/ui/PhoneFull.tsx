import { StatusBar } from "expo-status-bar";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { languageNames, resources, type Language } from "@/i18n";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { size, useTheme } from "./theme";

const languages = Object.keys(languageNames) as Language[];
const wordsIn = (language: Language) => resources[language].translation;
const both = (words: (of: ReturnType<typeof wordsIn>) => string) =>
  languages.map((language) => words(wordsIn(language))).join(" · ");

type Props = { freeSpace(): void; onRetry(): void };

// In place of the app while the phone has no room even to open the database
// (docs/design.md, section 9). In both languages: which one the driver reads
// is in the database.
export function PhoneFull({ freeSpace, onRetry }: Props) {
  const colors = useTheme();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.ground }]}>
      <StatusBar style="auto" />
      <ScrollView contentContainerStyle={styles.page}>
        {languages.map((language) => {
          const { title, help } = wordsIn(language).phoneFull;
          return (
            <View key={language} style={styles.words}>
              <AppText
                variant="title"
                accessibilityRole="header"
                accessibilityLanguage={language}
              >
                {title}
              </AppText>
              <AppText accessibilityLanguage={language}>{help}</AppText>
            </View>
          );
        })}
        <Button
          look="main"
          label={both(({ home }) => home.freeSpace)}
          onPress={freeSpace}
        />
        <Button label={both(({ phoneFull }) => phoneFull.again)} onPress={onRetry} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  page: { padding: size.padding + size.grid, paddingTop: 40, gap: 20 },
  words: { gap: size.gap },
});
