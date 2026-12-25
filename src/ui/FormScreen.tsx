import { StatusBar } from "expo-status-bar";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppText } from "./AppText";
import { size, useTheme } from "./theme";

type Props = { title: string; help: string; children: ReactNode };

// A screen that asks for something: what for, then the fields and the button.
export function FormScreen({ title, help, children }: Props) {
  const colors = useTheme();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.ground }]}>
      {/* No green bar behind the phone's own icons here. */}
      <StatusBar style="auto" />
      <KeyboardAvoidingView behavior="padding" style={styles.screen}>
        <ScrollView
          contentContainerStyle={styles.page}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.words}>
            <AppText variant="place" accessibilityRole="header">
              {title}
            </AppText>
            <AppText style={styles.help}>{help}</AppText>
          </View>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  page: { padding: size.padding + size.grid, paddingTop: 40, gap: 20 },
  words: { gap: size.gap, marginBottom: size.gap },
  help: { fontSize: 20, lineHeight: 30 },
});
