import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import { AppText } from "./AppText";
import { useTheme } from "./theme";

// A region's letters in Amharic, as they are on the plate itself.
const regions: Readonly<Record<string, string>> = {
  AA: "አአ",
  AM: "አማ",
  DR: "ድሬ",
  ET: "ኢት",
  OR: "ኦሮ",
};

// The truck's number plate, as on the truck; one that isn't written
// code-region-number, as the office typed it.
export function Plate({ number }: { number: string }) {
  const colors = useTheme();
  const { t } = useTranslation();
  const [, code, region, digits] = /^(\d)-([A-Z]{2})-(\w+)$/.exec(number) ?? [];
  const ink = { color: colors.plate };
  return (
    <View
      accessible
      accessibilityLabel={t("home.plate", { number })}
      style={[styles.plate, { borderColor: colors.plate, backgroundColor: colors.white }]}
    >
      {code && region ? (
        <>
          <View style={[styles.code, { backgroundColor: colors.plate }]}>
            <AppText variant="heading" color="white" style={styles.codeWords}>
              {code}
            </AppText>
          </View>
          <View>
            <AppText style={[styles.region, ink]}>{regions[region] ?? " "}</AppText>
            <AppText style={[styles.region, ink]}>{region}</AppText>
          </View>
          <AppText variant="heading" style={[styles.number, ink]}>
            {digits}
          </AppText>
        </>
      ) : (
        <AppText variant="heading" style={[styles.number, styles.alone, ink]}>
          {number}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  plate: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 34,
    borderWidth: 1.5,
    borderRadius: 5,
    paddingRight: 8,
    overflow: "hidden",
  },
  code: { alignSelf: "stretch", justifyContent: "center", paddingHorizontal: 7 },
  codeWords: { fontSize: 19, lineHeight: 24 },
  region: { fontSize: 11, lineHeight: 14, fontWeight: "600", textAlign: "center" },
  number: { fontSize: 22, lineHeight: 28, letterSpacing: 0.8 },
  alone: { paddingLeft: 8 },
});
