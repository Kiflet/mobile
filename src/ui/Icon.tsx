import type { LucideIcon } from "lucide-react-native";
import { useWindowDimensions, View } from "react-native";

import { useTheme, type Colors } from "./theme";

type Props = { of: LucideIcon; size?: number; color?: keyof Colors };

// One of lucide's icons, growing with the words beside it. Always beside
// words, so it is never read out.
export function Icon({ of: Lucide, size = 20, color = "ink" }: Props) {
  const colors = useTheme();
  const { fontScale } = useWindowDimensions();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
    >
      <Lucide size={size * Math.max(1, fontScale)} color={colors[color]} />
    </View>
  );
}
