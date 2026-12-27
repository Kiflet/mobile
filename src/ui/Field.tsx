import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { useTranslation } from "react-i18next";

import { AppText } from "./AppText";
import { size, type, useTheme } from "./theme";

type Props = Pick<
  TextInputProps,
  "autoComplete" | "keyboardType" | "maxLength" | "multiline"
> & {
  label: string;
  value: string;
  onChange(value: string): void;
  /** Dots, and a button that shows what they are. */
  secret?: boolean;
  /** What is wrong with it. The cursor goes there. */
  problem?: string;
  /** Unless the screen shows the driver the first of several itself. */
  staysPut?: boolean;
};

// What a driver types: large, its name above it, its problem below it.
export function Field(props: Props) {
  const { label, value, onChange, secret, problem, staysPut = false, ...input } = props;
  const colors = useTheme();
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    if (problem && !staysPut) field.current?.focus();
  }, [problem, staysPut]);
  const edge = { borderColor: colors[problem ? "bad" : "edge"] };
  return (
    <View style={styles.all}>
      <AppText style={styles.label}>{label}</AppText>
      <View style={[styles.box, edge, { backgroundColor: colors.surface }]}>
        <TextInput
          {...input}
          ref={field}
          accessibilityLabel={problem ? `${label}. ${problem}` : label}
          value={value}
          onChangeText={onChange}
          secureTextEntry={secret && !shown}
          style={[styles.input, input.multiline && styles.lines, { color: colors.ink }]}
        />
        {secret && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${t(shown ? "signIn.hide" : "signIn.show")}`}
            onPress={() => setShown(!shown)}
            style={styles.show}
          >
            <AppText variant="secondary" color="green" style={styles.label}>
              {t(shown ? "signIn.hide" : "signIn.show")}
            </AppText>
          </Pressable>
        )}
      </View>
      {problem && <Problem words={problem} />}
    </View>
  );
}

// What went wrong, said aloud as it appears.
export function Problem({ words }: { words: string }) {
  return (
    <AppText color="bad-ink" accessibilityRole="alert" accessibilityLiveRegion="polite">
      {words}
    </AppText>
  );
}

const styles = StyleSheet.create({
  all: { gap: size.grid + 2 },
  label: { fontWeight: "600" },
  box: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "stretch",
    borderWidth: 1.5,
    borderRadius: size.corner,
  },
  input: {
    flex: 1,
    paddingHorizontal: size.padding,
    fontFamily: type.body.fontFamily,
    fontSize: 24,
  },
  lines: { fontSize: 20, maxHeight: 160, paddingVertical: 12 },
  show: {
    minWidth: size.target,
    justifyContent: "center",
    paddingHorizontal: size.padding,
  },
});
