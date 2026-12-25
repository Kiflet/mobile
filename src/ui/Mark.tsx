import { StyleSheet, View } from "react-native";

import { AppText } from "./AppText";
import { useTheme } from "./theme";

// The letter ቅ on a small plate. A picture, beside the name.
export function Mark({ size }: { size: number }) {
  const colors = useTheme();
  return (
    <View
      style={[
        styles.mark,
        {
          width: size,
          height: size,
          borderRadius: size / 5,
          borderWidth: size / 19,
          borderColor: colors.plate,
          backgroundColor: colors.white,
        },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <AppText
        maxFontSizeMultiplier={1}
        style={{
          fontSize: size * 0.53,
          lineHeight: size * 0.74,
          fontWeight: "700",
          color: colors["plate-deep"],
        }}
      >
        ቅ
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { alignItems: "center", justifyContent: "center" },
});
