import { StyleSheet, View, type ViewProps } from "react-native";

import { size, useTheme, type Colors } from "./theme";

export function Card({
  background = "surface",
  style,
  ...rest
}: ViewProps & { background?: keyof Colors }) {
  const colors = useTheme();
  return (
    <View
      {...rest}
      style={[styles.card, { backgroundColor: colors[background] }, style]}
    />
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, padding: size.padding, gap: 14 },
});
