import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "./AppText";
import { size, useTheme } from "./theme";

type Props = {
  /** What they are for, read out before them. */
  label: string;
  words: readonly string[];
  onChoose(words: string): void;
};

/** Words that write themselves with a tap. */
export function Chips({ label, words, onChoose }: Props) {
  const colors = useTheme();
  if (words.length === 0) return null;
  return (
    <View accessibilityLabel={label} style={styles.chips}>
      {words.map((word) => (
        <Pressable
          key={word}
          accessibilityRole="button"
          onPress={() => onChoose(word)}
          style={[
            styles.chip,
            { borderColor: colors.edge, backgroundColor: colors.surface },
          ]}
        >
          <AppText>{word}</AppText>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: size.gap },
  chip: {
    minHeight: size.target,
    justifyContent: "center",
    paddingHorizontal: size.padding,
    paddingVertical: size.grid,
    borderWidth: 1.5,
    borderRadius: size.target / 2,
  },
});
