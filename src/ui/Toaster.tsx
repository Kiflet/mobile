import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useToasts } from "@/state/toast";

import { AppText } from "./AppText";
import { size, useTheme } from "./theme";

// The last thing said, over whatever screen is open, for a moment.
export function Toaster() {
  const colors = useTheme();
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const { toast, clear, foot } = useToasts();
  // The bar at the bottom covers the phone's own.
  const above = Math.max(bottom, foot?.height ?? 0);
  return (
    <View
      style={[styles.place, { bottom: above + size.padding }]}
      pointerEvents="box-none"
      accessibilityLiveRegion="polite"
    >
      {toast && (
        <View style={[styles.toast, { backgroundColor: colors.ink }]}>
          <AppText color="ground" style={styles.words}>
            {toast.words}
          </AppText>
          {toast.undo && (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                clear();
                toast.undo?.();
              }}
              style={[styles.undo, { borderColor: colors.ground }]}
            >
              <AppText color="ground" style={styles.bold}>
                {t("toast.undo")}
              </AppText>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  place: { position: "absolute", left: size.padding, right: size.padding },
  toast: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: size.padding,
    padding: size.gap,
    paddingLeft: size.padding,
    borderRadius: size.corner,
  },
  words: { flex: 1, fontWeight: "600" },
  undo: {
    minHeight: size.target,
    justifyContent: "center",
    paddingHorizontal: size.padding,
    borderWidth: 1.5,
    borderRadius: size.corner,
  },
  bold: { fontWeight: "600" },
});
