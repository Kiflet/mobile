import { useLocales } from "expo-localization";
import { Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { languageNames, preferredLanguage, type Language as Code } from "@/i18n";
import { chooseLanguage } from "@/session/language";
import { usePhone } from "@/state/phone";

import { AppText } from "./AppText";
import { Mark } from "./Mark";
import { size, useTheme } from "./theme";

const codes = Object.keys(languageNames) as Code[];

// The first screen of all, once on each phone (docs/design.md, section 10).
// Each language in its own words, the phone's own filled in.
export function Language() {
  const colors = useTheme();
  const { db } = usePhone();
  const phones = preferredLanguage(useLocales());
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors["plate-deep"] }]}>
      <View style={styles.name}>
        <Mark size={62} />
        <AppText variant="place" color="white" accessibilityRole="header">
          Kiflet
        </AppText>
      </View>
      <View style={styles.choices}>
        {codes.map((code) => {
          const filled = code === phones;
          return (
            <Pressable
              key={code}
              accessibilityRole="button"
              onPress={() => chooseLanguage(db, code)}
              style={({ pressed }) => [
                styles.choice,
                { borderColor: colors.white },
                filled && { backgroundColor: colors.white },
                pressed && styles.pressed,
              ]}
            >
              <AppText
                variant="title"
                color={filled ? "plate-deep" : "white"}
                accessibilityLanguage={code}
              >
                {languageNames[code]}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "space-between", padding: size.padding + size.grid },
  name: { flexDirection: "row", alignItems: "center", gap: size.padding, paddingTop: 40 },
  choices: { gap: size.padding, paddingBottom: size.padding },
  choice: {
    minHeight: 92,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2.5,
    borderRadius: size.corner,
  },
  pressed: { opacity: 0.7 },
});
