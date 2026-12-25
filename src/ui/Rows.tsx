import type { LucideIcon } from "lucide-react-native";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { Children, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "./AppText";
import { Card } from "./Card";
import { Icon } from "./Icon";
import { size, useTheme } from "./theme";

/** One card of rows, a line between them. */
export function Rows({ children }: { children: ReactNode }) {
  const colors = useTheme();
  return (
    <Card style={styles.rows}>
      {Children.toArray(children).map((row, i) => (
        <View key={i} style={i > 0 && [styles.ruled, { borderTopColor: colors.rule }]}>
          {row}
        </View>
      ))}
    </Card>
  );
}

type LinkProps = { icon: LucideIcon; label: string; onPress(): void };

/** A row that opens something. */
export function RowLink({ icon, label, onPress }: LinkProps) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.link}>
      <Icon of={icon} size={22} />
      <AppText style={styles.label}>{label}</AppText>
      <Icon of={ChevronRight} size={22} color="mute" />
    </Pressable>
  );
}

/** A row that says one thing about another: "Data used today", "1.2 MB". */
export function RowFact({ label, value }: { label: string; value: string }) {
  return (
    <View accessible style={styles.fact}>
      <AppText style={styles.name}>{label}</AppText>
      <AppText variant="heading">{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  rows: { padding: 0, gap: 0 },
  ruled: { borderTopWidth: 1 },
  link: {
    minHeight: size.row + size.grid,
    flexDirection: "row",
    alignItems: "center",
    gap: size.gap + size.grid,
    padding: size.padding,
  },
  label: { flex: 1, fontWeight: "500" },
  // The value goes under its name when both don't fit on a line.
  fact: {
    minHeight: size.row,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: size.padding,
    padding: size.padding,
  },
  name: { flexShrink: 1 },
});
