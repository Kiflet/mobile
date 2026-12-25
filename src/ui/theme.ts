import { useColorScheme } from "react-native";

// Kiflet's colours by day and by night: number plates, road signs and the
// road. They are @kiflet/tokens' (Kiflet/web, packages/tokens/tokens.json,
// which says what each is for), under the same names; until that package is
// published this copy is the app's. Change them there first.
const fixed = {
  white: "#ffffff",
  plate: "#00663a",
  "plate-deep": "#00482a",
  line: "#f2c012",
  late: "#ffcf33",
  "on-late": "#121a15",
  truck: "#ffffff",
};

const day = {
  ...fixed,
  ground: "#edf1ed",
  surface: "#ffffff",
  sunk: "#e3e9e4",
  rule: "#cfd8d1",
  edge: "#7b897f",
  ink: "#121a15",
  mute: "#526058",
  green: "#00663a",
  "green-deep": "#00482a",
  "green-soft": "#dcece2",
  "on-green": "#ffffff",
  "late-soft": "#fff2c7",
  "late-ink": "#6e4b00",
  bad: "#c3231a",
  "bad-soft": "#fce4e1",
  "bad-ink": "#a81a12",
  "on-bad": "#ffffff",
  bar: "#00482a",
  road: "#29322c",
};

export type Colors = typeof day;

const night: Colors = {
  ...fixed,
  ground: "#0d1210",
  surface: "#171e1a",
  sunk: "#222b26",
  rule: "#333f38",
  edge: "#78887e",
  ink: "#ebf1ec",
  mute: "#a3b2a8",
  green: "#4fc98a",
  "green-deep": "#8be0b3",
  "green-soft": "#17382a",
  "on-green": "#06170e",
  "late-soft": "#3a2f0a",
  "late-ink": "#ffda66",
  bad: "#ff7d6e",
  "bad-soft": "#41201c",
  "bad-ink": "#ff9c90",
  "on-bad": "#171e1a",
  bar: "#062a1a",
  road: "#050807",
};

export const themes = { day, night };

type Look = {
  text: keyof Colors;
  background?: keyof Colors;
  border?: keyof Colors;
  dashed?: boolean;
  struck?: boolean;
};

// @kiflet/tokens' `status`: how a load's status looks, always with its word and
// its icon. One this version doesn't know has its word alone.
export const statusLooks: Readonly<Record<string, Look>> = {
  pending: { text: "ink", border: "edge", dashed: true },
  assigned: { text: "ink", border: "edge" },
  in_transit: { background: "green", text: "on-green" },
  delayed: { background: "late", text: "on-late" },
  issue: { background: "bad", text: "on-bad" },
  arrived: { text: "green", border: "green" },
  delivered: { background: "green-soft", text: "green-deep" },
  cancelled: { background: "sunk", text: "mute", struck: true },
};

// docs/design.md, section 14. Sizes are in sp: they follow Android's font
// size setting. Barlow Condensed is narrow, so it can be larger than the words
// around it and still fit. The line height is a share of the size, larger for
// Ethiopic, whose letters are taller. Below 1.25, Android cuts the tails off
// g and y (theme.test.ts).
const sign = { fontFamily: "Barlow Condensed", fontWeight: "600" } as const;
const words = { fontFamily: "Barlow", fontWeight: "400" } as const;

export const type = {
  place: { ...sign, fontSize: 48, leading: 1.25 },
  title: { ...sign, fontSize: 36, leading: 1.25 },
  heading: { ...sign, fontSize: 24, leading: 1.25 },
  button: { ...sign, fontSize: 26, leading: 1.25 },
  body: { ...words, fontSize: 18, leading: 1.4 },
  secondary: { ...words, fontSize: 16, leading: 1.4 },
} as const;

export type TypeRole = keyof typeof type;

// How much more room a line of the language needs.
export const lineRoom = { en: 0, am: 0.15 } as const;

// In dp. A tap target is never smaller than `target`, nor nearer to another
// than `gap`.
export const size = {
  grid: 4,
  gap: 8,
  padding: 16,
  target: 48,
  row: 56,
  mainButton: 76,
  corner: 10,
} as const;

// The theme the phone is set to. The driver's own choice (docs/design.md,
// section 11) comes with the settings.
export function useTheme(): Colors {
  return useColorScheme() === "dark" ? themes.night : themes.day;
}
