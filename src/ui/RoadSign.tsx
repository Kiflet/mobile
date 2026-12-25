import { StyleSheet, View } from "react-native";

import { AppText } from "./AppText";
import { useTheme } from "./theme";

type Props = {
  town: string;
  /** When it is due there. Yellow, and in black, once that is past. */
  due: string | null;
  late: boolean;
  /** When it is picked up, until it has been. */
  pickup?: string | null;
  /** With nothing joined to it below. */
  alone?: boolean;
};

// Where to go, large enough to read from the driver's seat.
export function RoadSign({ town, due, late, pickup, alone }: Props) {
  const colors = useTheme();
  return (
    <View style={[styles.sign, alone && styles.alone, { backgroundColor: colors.plate }]}>
      <View style={[styles.line, { borderColor: colors.white }]}>
        <AppText variant="place" color="white">
          {town}
        </AppText>
        {pickup && (
          <AppText color="white" style={styles.dueWords}>
            {pickup}
          </AppText>
        )}
        {due && (
          <View
            style={[styles.due, late && [styles.late, { backgroundColor: colors.late }]]}
          >
            <AppText color={late ? "on-late" : "white"} style={styles.dueWords}>
              {due}
            </AppText>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sign: { padding: 4, borderTopLeftRadius: 14, borderTopRightRadius: 14 },
  alone: { borderRadius: 14 },
  // A road sign's white line, just inside its edge.
  line: {
    borderWidth: 2.5,
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 16,
    gap: 6,
  },
  due: { alignSelf: "flex-start" },
  late: { borderRadius: 6, paddingHorizontal: 10, paddingVertical: 2 },
  dueWords: { fontSize: 20, lineHeight: 30, fontWeight: "600" },
});
