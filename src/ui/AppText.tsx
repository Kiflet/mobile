import { useTranslation } from "react-i18next";
import { Text, type TextProps } from "react-native";

import { asLanguage } from "@/i18n";

import { lineRoom, type, useTheme, type Colors, type TypeRole } from "./theme";

type Props = TextProps & {
  variant?: TypeRole;
  color?: keyof Colors;
};

// Every word on a screen: in one of the design's sizes, in the theme's
// colours, with room for the language's letters.
export function AppText({ variant = "body", color = "ink", style, ...rest }: Props) {
  const colors = useTheme();
  const { i18n } = useTranslation();
  const { leading, ...font } = type[variant];
  const room = leading + lineRoom[asLanguage(i18n.language)];
  return (
    <Text
      {...rest}
      style={[
        font,
        { lineHeight: Math.round(font.fontSize * room), color: colors[color] },
        style,
      ]}
    />
  );
}
