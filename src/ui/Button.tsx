import type { LucideIcon } from "lucide-react-native";
import { Pressable, StyleSheet } from "react-native";

import { AppText } from "./AppText";
import { Icon } from "./Icon";
import { size, useTheme, type Colors } from "./theme";

type Look = {
  background?: keyof Colors;
  border?: keyof Colors;
  words: keyof Colors;
};

// The main button is the one thing the screen is for: there is one at most.
// `sign` is that on a green page, `quiet` only words, and `danger` loses
// something for good.
const looks = {
  main: { background: "green", words: "on-green" },
  sign: { background: "white", words: "plate-deep" },
  plain: { background: "surface", border: "edge", words: "ink" },
  quiet: { words: "green" },
  danger: { background: "surface", border: "bad", words: "bad-ink" },
} as const satisfies Record<string, Look>;

type Props = {
  label: string;
  /** What is read out, where the words alone don't say enough. */
  spoken?: string;
  onPress(): void;
  look?: keyof typeof looks;
  icon?: LucideIcon;
  /** What it started isn't over: it can't be pressed again. */
  busy?: boolean;
  /** For one that unfolds something: whether it is open. */
  expanded?: boolean;
};

export function Button(props: Props) {
  const { label, spoken, onPress, look = "plain", icon, expanded } = props;
  const { busy = false } = props;
  const colors = useTheme();
  const isMain = look === "main" || look === "sign";
  const { background, border, words }: Look = looks[look];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityState={{ disabled: busy, busy, expanded }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        isMain && styles.main,
        background && { backgroundColor: colors[background] },
        border && { borderColor: colors[border], borderWidth: 1.5 },
        (pressed || busy) && styles.dim,
      ]}
    >
      {icon && <Icon of={icon} color={words} />}
      <AppText variant={isMain ? "button" : "body"} color={words} style={styles.words}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: size.row,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: size.gap,
    paddingHorizontal: size.padding,
    paddingVertical: size.gap,
    borderRadius: size.corner,
  },
  main: { minHeight: size.mainButton },
  dim: { opacity: 0.6 },
  words: { fontWeight: "600", textAlign: "center", flexShrink: 1 },
});
