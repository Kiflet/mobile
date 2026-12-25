import Check from "lucide-react-native/icons/check";
import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "./AppText";
import { Icon } from "./Icon";
import { size, useTheme } from "./theme";

type Props<T extends string> = {
  /** What is chosen, as it is read out. */
  label: string;
  options: readonly { value: T; label: string; language?: string }[];
  chosen: T;
  onChoose(value: T): void;
};

/** One of a few, side by side, or under each other when their words are long. */
export function Choice<T extends string>(props: Props<T>) {
  const { label, options, chosen, onChoose } = props;
  const colors = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={styles.options}
    >
      {options.map(({ value, label: words, language }) => {
        const on = value === chosen;
        return (
          <Pressable
            key={value}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => onChoose(value)}
            style={[
              styles.option,
              { borderColor: colors[on ? "green" : "edge"] },
              on && { backgroundColor: colors.green },
            ]}
          >
            {/* The tick says it too, not the colour alone. */}
            {on && <Icon of={Check} color="on-green" />}
            <AppText
              color={on ? "on-green" : "ink"}
              accessibilityLanguage={language}
              style={styles.words}
            >
              {words}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  options: { flexDirection: "row", flexWrap: "wrap", gap: size.gap },
  option: {
    flexGrow: 1,
    minHeight: size.row,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: size.grid + 2,
    paddingHorizontal: 12,
    borderWidth: 1.5,
    borderRadius: size.corner,
  },
  words: { fontWeight: "600", flexShrink: 1 },
});
